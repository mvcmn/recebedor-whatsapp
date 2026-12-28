// Junta tudo: busca o que foi escolhido, baixa os arquivos, le e monta a ficha.
import { LIMITE_BYTES } from '../armazenamento/armazem.js'
import { montarMotorista } from '../documentos/ficha.js'
import { agrupar, separar } from '../documentos/separar.js'
import { semDocumento } from '../documentos/tipos.js'
import { acharCampos } from '../portal/campos.js'
import { Fila } from './fila.js'
import { Historico } from './historico.js'

const prazo = (p, s) => {
  let t
  return Promise.race([
    p,
    new Promise((_, r) => {
      t = setTimeout(() => r(new Error('demorou demais')), s * 1000)
    })
  ]).finally(() => clearTimeout(t))
}
// Ficha refeita: conserva o que a pessoa digitou, e o que conferiu se o documento de onde veio continua nela.
function manter(antes, nova) {
  const comum = f => f.chaves.filter(k => nova.chaves.includes(k)).length,
    velha = antes.reduce((m, f) => (comum(f) > (m ? comum(m) : 0) ? f : m), null)
  if (!velha) return nova
  const fonte = (f, o) => o && f.documentos.find(d => o === d.origem || o.endsWith(` · ${d.origem}`))
  for (const s of nova.secoes)
    for (const c of s.campos) {
      const v = velha.secoes.find(x => x.titulo === s.titulo)?.campos.find(x => x.nome === c.nome)
      if (!v) continue
      const d = fonte(velha, v.origem)
      if (v.mexido || (v.conferido && (!d || nova.chaves.includes(d.chave))))
        Object.assign(c, {
          valor: v.valor,
          origem: v.origem,
          conferir: v.conferir,
          conferido: v.conferido,
          mexido: v.mexido,
          marcado: v.marcado
        })
      else if (v.origem === 'digitado pelo motorista' && (!c.valor || c.leve)) {
        delete c.leve
        Object.assign(c, { valor: v.valor, origem: v.origem })
      } else if (v.marcado && v.valor === c.valor) c.conferir = c.marcado = true // a pessoa pos em duvida
    }
  return nova
}
const VERSAO_LEITURA = 3 // aumentar quando o leitor mudar: as fotos sao lidas de novo
const limpo = ({ lido, ...i }) => i
// Foto do WhatsApp nao tem nome: numera, para a tela saber qual documento abrir em cada campo. O nome nao muda se outra foto for apagada.
function rotular(itens) {
  const base = i => i.nome || (i.tipo === 'imagem' ? 'imagem' : 'documento')
  for (const l of Map.groupBy(
    itens.filter(i => i.arquivo),
    i => i.contato
  ).values()) {
    const vezes = Map.groupBy(l, base),
      usados = new Set(l.map(i => i.rotulo).filter(Boolean))
    for (const i of l) {
      if (i.rotulo) continue
      const b = base(i)
      let n = 1,
        x = vezes.get(b).length > 1 ? `${b} (1)` : b
      while (usados.has(x)) x = `${b} (${++n})`
      usados.add(x)
      i.rotulo = x
    }
  }
}
export class Extracao {
  constructor({ conversas, armazem, baixar, lerDocumento, sinais, conta = '', fila = new Fila(), solta = false }) {
    Object.assign(this, {
      conversas,
      armazem,
      baixar,
      lerDocumento,
      sinais,
      conta,
      fila,
      solta,
      emLeitura: new Map(),
      erroLeitura: null,
      itens: [],
      total: 0,
      feitos: 0,
      rodando: false,
      leitura: null,
      atual: null
    })
    this.historico = new Historico(conversas.db)
    if (solta) return // a do atendimento automatico: nao mexe no que esta aberto na tela
    for (const id of this.historico.antigas(Date.now() - conversas.dias * 864e5)) this.apagar(id) // o mesmo prazo das conversas
    const ultima = Number(conversas.info('extracao'))
    if (ultima && this.historico.obter(ultima)) this.abrir(ultima)
  }

  #livre() {
    if (this.rodando || this.leitura) throw new Error('Espere a extração ou a leitura terminar.')
  }
  #marcarAtual(id) {
    this.atual = id
    if (!this.solta) this.conversas.gravarInfo('extracao', String(id ?? ''))
  }

  iniciar(pedido) {
    if (this.rodando) throw new Error('Já há uma extração em andamento.')
    this.#livre()
    const achadas = this.conversas.buscar(pedido)
    if (achadas.length > 2000) throw new Error('São mais de 2.000 itens. Escolha menos contatos ou menos dias.')
    Object.assign(this, { itens: [], total: achadas.length, feitos: 0, rodando: true })
    this.#marcarAtual(null)
    this.fim = this.#rodar(achadas)
      .then(() => {
        if (!this.itens.length) return
        rotular(this.itens)
        const nomes = new Map(this.conversas.contatos().map(c => [c.id, c.nome || c.numero]))
        this.#marcarAtual(
          this.historico.criar({
            quando: Date.now(),
            de: pedido.de,
            ate: pedido.ate,
            versao: 0,
            contatos: [...new Set(this.itens.map(i => i.contato))].map(id => ({
              id,
              nome: nomes.get(id) || 'Contato sem nome'
            })),
            itens: this.itens.map(limpo),
            marcados: null,
            fichas: null
          })
        )
        // Adianta a leitura: quando a pessoa clicar em preencher, boa parte ja esta pronta.
        for (const i of this.itens) if (i.arquivo) this.#lerItem(i, false).catch(() => {})
      })
      .finally(() => {
        this.rodando = false
      })
    return this.total
  }

  abrir(id) {
    this.#livre()
    const e = this.historico.obter(id)
    if (!e) throw new Error('Esta extração não está mais no histórico.')
    Object.assign(this, { itens: e.itens, total: e.itens.length, feitos: e.itens.length })
    this.#marcarAtual(Number(id))
    return { id: Number(id), ...e }
  }

  fechar() {
    this.#livre()
    this.limpar()
    this.#marcarAtual(null)
  }

  // Apaga tambem os arquivos e textos que nenhuma outra extracao usa.
  apagar(id) {
    this.#livre()
    const e = this.historico.obter(id)
    if (!e) return
    this.historico.apagar(id)
    if (this.atual === Number(id)) this.fechar()
    this.#largar(e.itens.map(i => i.arquivo))
  }

  #largar(arquivos) {
    const uso = this.historico.arquivosEmUso()
    for (const a of new Set(arquivos))
      if (a && !uso.has(a)) {
        const d = this.armazem.obter(a)
        if (d) {
          this.historico.esquecerLeitura(d.hash)
          this.armazem.apagar(a)
        }
      }
  }

  async #rodar(achadas) {
    for (const m of achadas) {
      const item = {
        id: `${m.contato}|${m.id}`,
        contato: m.contato,
        tipo: m.tipo,
        quando: m.quando,
        minha: !!m.minha,
        texto: m.texto,
        nome: m.nome
      }
      if (m.tipo !== 'mensagem') {
        try {
          if (m.tamanho > LIMITE_BYTES) throw new Error('maior que 10 MB')
          const conteudo = await prazo(
            Promise.resolve().then(() => this.baixar(this.conversas.original(m))),
            60
          ).catch(e => {
            this.sinais?.download(false, m.quando)
            throw e
          })
          this.sinais?.download(true, m.quando)
          const d = this.armazem.guardar(conteudo, { contato: m.contato, quando: m.quando })
          Object.assign(item, { arquivo: d.id, ext: d.ext })
        } catch (e) {
          item.erro = `Não foi possível baixar: ${e.message}`
        }
      }
      this.itens.push(item)
      this.feitos++
    }
  }

  // O mesmo arquivo nunca e lido duas vezes, nem depois de reiniciar o programa.
  async #lerItem(i, urgente = true) {
    if (i.lido) return i.lido
    const a = this.armazem.obter(i.arquivo)
    if (!a) throw new Error('arquivo apagado')
    const pronto = this.historico.leitura(a.hash, VERSAO_LEITURA)
    if (pronto) return (i.lido = pronto)
    let p = this.emLeitura.get(a.hash)
    if (p) p.tarefa.urgente ||= urgente
    else {
      p = this.fila.pedir(
        async () => {
          if (!this.armazem.obter(a.id)) throw new Error('arquivo apagado') // apagaram enquanto esperava a vez
          const r = await this.lerDocumento(await this.armazem.conteudo(a), i.ext)
          if (this.armazem.obter(a.id)) this.historico.guardarLeitura(a.hash, VERSAO_LEITURA, r)
          return r
        },
        { conta: this.conta, urgente }
      )
      this.emLeitura.set(a.hash, p)
      const fim = () => this.emLeitura.delete(a.hash)
      p.then(fim, fim)
    }
    return (i.lido = await p)
  }

  // Quantos dos documentos extraidos ja estao lidos.
  adiantados() {
    const a = [...new Set(this.itens.map(i => i.arquivo).filter(Boolean))]
    return this.emLeitura.size ? { prontos: Math.max(0, a.length - this.emLeitura.size), total: a.length } : null
  }

  async #documentos(itens) {
    const fontes = [],
      avisos = [],
      docs = []
    rotular(itens) // extracoes antigas ainda nao tem
    for (const i of itens) {
      if (i.texto) fontes.push({ texto: i.texto, origem: 'mensagem' })
      if (!i.arquivo || docs.some(d => d.arquivo === i.arquivo)) continue // a mesma foto mandada duas vezes
      const doc = {
        origem: i.rotulo,
        arquivo: i.arquivo,
        dica: `${i.nome} ${i.texto}`,
        quando: i.quando,
        ext: i.ext,
        paginas: []
      }
      docs.push(doc)
      try {
        doc.paginas = await this.#lerItem(i)
        if (doc.paginas.length) fontes.push({ texto: doc.paginas.map(p => p[0]).join('\n'), origem: doc.origem })
        else
          avisos.push({
            arquivo: i.arquivo,
            texto: `Nenhum texto legível em ${doc.origem}. Preencha à mão olhando o documento.`
          })
      } catch (e) {
        avisos.push({
          arquivo: i.arquivo,
          texto: `Não consegui ler ${doc.origem}: ${e.message}. Preencha à mão olhando o documento.`
        })
      }
    }
    return { fontes, avisos, docs }
  }

  // Fotos que nao sao documento ficam de fora das fichas, mas continuam na tela. Se nada foi reconhecido, pode ser foto ruim: nao tira nenhuma.
  #ignorar(docs) {
    const fora = docs.filter(d => /^(jpg|png)$/.test(d.ext) && semDocumento(d.paginas))
    return fora.length < docs.length ? fora : []
  }
  #fora(contato, docs) {
    return docs.map(({ origem, arquivo }) => ({ contato, origem, arquivo, chave: arquivo }))
  }

  // Uma ficha por pessoa.
  #montar(contato, itens, { fontes, avisos }, grupos) {
    const varias = grupos.length > 1,
      mensagens = itens.filter(i => i.tipo === 'mensagem').map(i => i.texto)
    return (grupos.length ? grupos : [[]]).map((docs, n) => {
      // Com varias pessoas, o telefone do contato e os textos soltos nao dizem de quem sao.
      const r = montarMotorista({
        docs,
        mensagens: varias ? [] : mensagens,
        numero: varias ? '' : this.conversas.numeroDe(contato)
      })
      const valor = (s, c) => r.secoes.find(x => x.titulo.startsWith(s))?.campos.find(x => x.nome === c)?.valor
      const meus = new Set(docs.map(d => d.arquivo)),
        duvidosos = docs.filter(d => d.incerto).map(d => d.origem)
      const extra = [
        ...(duvidosos.length
          ? [
              `Sem nome, CPF ou placa que confirme de quem é: ${duvidosos.join(', ')}. ${varias ? 'Separei pela ordem de envio.' : 'Pode haver documentos de mais de uma pessoa nesta ficha.'} Confira e, se estiver errado, mude a pessoa na lista acima.`
            ]
          : []),
        ...(varias && /\b(NFS?|NOTAS?)\b|SEM ?PARAR|VELOE|TAGGY/i.test(mensagens.join('\n'))
          ? ['Há notas ou TAG nas mensagens, mas os documentos são de mais de uma pessoa. Preencha esses dados à mão.']
          : [])
      ]
      return {
        contato,
        titulo: valor('3', 'Nome') || valor('2', 'Placa') || `Pessoa ${n + 1}`,
        chaves: docs.map(d => d.chave ?? d.arquivo),
        ...r,
        avisos: [...extra, ...r.avisos, ...avisos.filter(a => meus.has(a.arquivo)).map(a => a.texto)],
        textos: fontes.filter(
          f =>
            f.origem === 'mensagem' || docs.some(d => d.origem === f.origem || d.origem.startsWith(`${f.origem} (pág.`))
        )
      }
    })
  }

  // Le os itens marcados. modo: 'motorista' (terceiro) ou 'colaborador' (RH).
  async ler(ids, modo = 'motorista') {
    if (this.leitura) throw new Error('Já estou lendo os documentos.')
    const marcados = this.itens.filter(i => ids.includes(i.id)),
      id = this.atual
    if (!marcados.length) throw new Error('Marque pelo menos um item.')
    const arquivos = [...new Set(marcados.map(i => i.arquivo).filter(Boolean))],
      novos = arquivos.filter(a => {
        const d = this.armazem.obter(a)
        return d && !this.historico.leitura(d.hash, VERSAO_LEITURA)
      })
    const l = (this.leitura = { total: arquivos.length, feitos: 0, porLer: novos.length })
    // Todos entram na fila de uma vez, para usar as vagas livres.
    for (const a of arquivos) {
      const conta = () => {
        l.feitos++
        if (novos.includes(a)) l.porLer--
      }
      this.#lerItem(marcados.find(i => i.arquivo === a)).then(conta, conta)
    }
    try {
      const fichas = [],
        ignorados = []
      for (const [contato, itens] of Map.groupBy(marcados, i => i.contato)) {
        const lidos = await this.#documentos(itens)
        if (modo === 'motorista') {
          const fora = this.#ignorar(lidos.docs)
          ignorados.push(...this.#fora(contato, fora))
          fichas.push(...this.#montar(contato, itens, lidos, separar(lidos.docs.filter(d => !fora.includes(d)))))
          continue
        }
        const r = acharCampos(lidos.fontes)
        fichas.push({
          contato,
          documentos: lidos.docs.map(({ origem, arquivo }) => ({ origem, arquivo, tipo: '' })),
          campos: r.campos,
          avisos: [...r.avisos, ...lidos.avisos.map(a => a.texto)],
          textos: lidos.fontes
        })
      }
      const e = modo === 'motorista' && id && this.historico.obter(id)
      if (e)
        this.historico.gravar(id, { ...e, versao: e.versao + 1, marcados: marcados.map(i => i.id), fichas, ignorados })
      return fichas
    } finally {
      this.leitura = null
    }
  }

  // Atendimento automatico: junta o que chegou de um contato desde certa hora, na mesma extracao, e refaz a ficha.
  // O que a equipe digitou ou confirmou fica; documento que ela apagou nao volta (vistos).
  async juntar({ contato, desde, id, completar }) {
    const e = (id && this.historico.obter(id)) || null,
      vistos = new Set(e?.vistos ?? [])
    const achadas = this.conversas
      .sql("SELECT * FROM mensagens WHERE contato=? AND minha=0 AND tipo<>'audio' AND quando>=? ORDER BY quando, rowid")
      .all(contato, desde)
      .filter(m => !vistos.has(m.id))
    this.itens = (e?.itens ?? []).map(i => ({ ...i }))
    await this.#rodar(achadas)
    rotular(this.itens)
    const meus = this.itens.filter(i => i.contato === contato),
      lidos = await this.#documentos(meus),
      fora = this.#ignorar(lidos.docs)
    const montadas = this.#montar(contato, meus, lidos, separar(lidos.docs.filter(d => !fora.includes(d))))
    // Le de novo do banco: a equipe pode ter mexido enquanto as fotos eram lidas.
    const agora = e ? this.historico.obter(id) : null
    if (e && !agora) throw new Error('A extração foi apagada enquanto eu lia.')
    const antes = agora?.fichas ?? [],
      fichas = montadas.map(f => manter(antes, f))
    completar?.(
      fichas,
      meus.filter(i => i.tipo === 'mensagem').map(i => i.texto)
    )
    const nome = this.conversas.contatos().find(c => c.id === contato),
      dia = t => {
        const d = new Date(t)
        return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
      }
    const novo = {
      quando: Date.now(),
      de: dia(desde),
      ate: dia(Date.now()),
      versao: 0,
      contatos: [{ id: contato, nome: nome?.nome || nome?.numero || 'Contato sem nome' }],
      ...agora,
      automatica: true,
      itens: this.itens.map(limpo),
      marcados: meus.map(i => i.id),
      fichas,
      ignorados: this.#fora(contato, fora),
      vistos: [...vistos, ...achadas.map(m => m.id)]
    }
    novo.versao++
    novo.ate = dia(Date.now())
    if (agora) this.historico.gravar(id, novo)
    else id = this.historico.criar(novo)
    // O que ele digitou agora, para o assistente confirmar na conversa.
    const chave = (s, c) => `${s.titulo}|${c.nome}|${c.valor}`,
      tinha = new Set(antes.flatMap(f => f.secoes.flatMap(s => s.campos.map(c => chave(s, c)))))
    const anotados = [
      ...new Set(
        fichas.flatMap(f =>
          f.secoes.flatMap(s =>
            s.campos.filter(c => c.origem === 'digitado pelo motorista' && !tinha.has(chave(s, c))).map(c => c.nome)
          )
        )
      )
    ]
    return { id, fichas, itens: novo.itens, anotados }
  }

  // Responde na hora e le por tras: a pessoa pode fechar a pagina enquanto espera a vez.
  async comecarLeitura(ids) {
    if (this.leitura) throw new Error('Já estou lendo os documentos.')
    const p = this.ler(ids)
    if (!this.leitura) return void (await p)
    this.erroLeitura = null
    p.catch(e => {
      this.erroLeitura = e.message
    })
  }

  #entrada(versao) {
    const e = this.atual && this.historico.obter(this.atual)
    if (!e?.fichas || e.versao !== versao) throw new Error('As fichas mudaram em outra aba. Atualize a página.')
    return e
  }

  // A pessoa mudou um documento de lugar. Só as fichas que mudaram são montadas de novo.
  async separar({ contato, versao, grupos, ignorados = [] }) {
    this.#livre()
    const e = this.#entrada(versao),
      itens = this.itens.filter(i => i.contato === contato && e.marcados.includes(i.id))
    const lista = (grupos ?? []).map(g => g.map(String)).filter(g => g.length)
    if (!lista.length) throw new Error('Nenhum documento.')
    await this.#refazer(e, contato, itens, lista, ignorados)
    return { id: this.atual, ...e }
  }

  async #refazer(e, contato, itens, lista, ignorados) {
    const igual = (a, b) => a.length === b.length && a.every(k => b.includes(k)),
      antes = e.fichas.filter(f => f.contato === contato)
    for (const f of antes)
      if (f.enviada && !lista.some(g => igual(g, f.chaves)))
        throw new Error(`A ficha de ${f.titulo} já foi enviada ao Portal. Corrija por lá.`)
    const lidos = await this.#documentos(itens),
      novos = agrupar(lidos.docs, lista)
    // Documento que nao caiu em grupo nenhum sumiria da tela.
    const fora = lidos.docs.filter(d => ignorados.includes(d.arquivo)),
      postos = new Set([...novos.flat(), ...fora].map(d => d.arquivo))
    if (lidos.docs.some(d => !postos.has(d.arquivo)))
      throw new Error('Algum documento ficou sem pessoa. Atualize a página.')
    const montadas = this.#montar(contato, itens, lidos, novos)
    const fichas = montadas.map(f => antes.find(a => igual(a.chaves, f.chaves)) ?? manter(antes, f)),
      i = e.fichas.findIndex(f => f.contato === contato)
    e.fichas = e.fichas.filter(f => f.contato !== contato)
    e.fichas.splice(i, 0, ...fichas)
    e.versao++
    e.ignorados = [...(e.ignorados ?? []).filter(d => d.contato !== contato), ...this.#fora(contato, fora)]
    this.historico.gravar(this.atual, e)
  }

  // Apaga um documento desta extracao: sai da ficha, do computador e do S3. Nao mexe no WhatsApp.
  async apagarDocumento({ contato, versao, arquivo }) {
    this.#livre()
    const e = this.#entrada(versao),
      dele = k => k.split('#')[0] === arquivo,
      some = i => i.contato === contato && i.arquivo === arquivo
    if (!e.itens.some(some)) throw new Error('Este documento não está mais aqui.')
    const antes = e.fichas.filter(f => f.contato === contato),
      dono = antes.find(f => f.enviada && f.chaves.some(dele))
    if (dono) throw new Error(`A ficha de ${dono.titulo} já foi enviada ao Portal com este documento. Corrija por lá.`)
    const lista = antes.map(f => f.chaves.filter(k => !dele(k))).filter(g => g.length),
      sobra = new Set(e.itens.filter(i => !some(i)).map(i => i.id))
    e.itens = e.itens.filter(i => sobra.has(i.id))
    e.marcados = e.marcados.filter(id => sobra.has(id))
    const itens = this.itens.filter(i => i.contato === contato && e.marcados.includes(i.id)),
      ignorados = (e.ignorados ?? []).filter(d => d.contato === contato && d.arquivo !== arquivo).map(d => d.arquivo)
    if (lista.length) await this.#refazer(e, contato, itens, lista, ignorados)
    else {
      // era o ultimo documento das fichas deste contato
      e.fichas = e.fichas.filter(f => f.contato !== contato)
      if (!e.fichas.length) e.fichas = null
      e.ignorados = (e.ignorados ?? []).filter(d => d.contato !== contato)
      e.versao++
      this.historico.gravar(this.atual, e)
    }
    this.itens = this.itens.filter(i => sobra.has(i.id))
    this.total = this.feitos = this.itens.length
    this.#largar([arquivo])
    return { id: this.atual, ...e }
  }

  // Guarda o que foi digitado, para nao perder ao atualizar a pagina.
  salvar({ versao, indice, valores }) {
    const e = this.#entrada(versao),
      f = e.fichas[indice]
    if (!f) throw new Error('Ficha não encontrada.')
    f.secoes.forEach((s, i) =>
      s.campos.forEach((c, j) => {
        const v = valores?.[i]?.[j]
        if (!v) return
        if (String(v.valor) !== c.valor)
          Object.assign(c, { valor: String(v.valor).slice(0, 500), conferir: false, mexido: true })
        c.conferido = !!v.conferido && !!c.valor.trim() // a pessoa comparou com o documento
        c.marcado = !!v.marcado && !c.conferido && !!c.valor.trim()
        if (c.marcado) c.conferir = true
      })
    )
    this.historico.gravar(this.atual, e)
  }

  ficha(versao, indice) {
    const f = this.#entrada(versao).fichas[indice]
    if (!f) throw new Error('Ficha não encontrada.')
    return f
  }
  fichasDe(contato) {
    return this.historico.obter(this.atual)?.fichas?.filter(f => f.contato === contato).length ?? 0
  }
  enviada(versao, indice, r) {
    const e = this.#entrada(versao)
    e.fichas[indice].enviada = { quando: Date.now(), id: r.id, documentos: r.documentos }
    this.historico.gravar(this.atual, e)
  }

  limpar() {
    Object.assign(this, { itens: [], total: 0, feitos: 0 })
  }
  apagarTudo() {
    this.#livre()
    this.limpar()
    this.historico.apagarTudo()
    this.#marcarAtual(null)
  }
}
