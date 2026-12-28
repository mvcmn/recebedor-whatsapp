// Atendimento automatico: recebe, le, pede o que falta e chama uma pessoa quando nao e com ele. Vem desligado.
// A fila fica no banco: reiniciar o programa nao perde ninguem.
import { completar } from './digitado.js'
import { problemaDaFoto } from './foto.js'
import { oQueFalta, pendentes } from './pedido.js'

const VOLTA = ['perguntou outra coisa', 'não é motorista ou não quer cadastro', 'não entendi se é motorista']
const HORA = 36e5, DIA = 24 * HORA
export const TEMPOS = { texto: 10_000, arquivo: 45_000, passo: 3000 }
const MAX_PEDIDOS = 3, MAX_JUNTOS = 4, MAX_PESSOAS = 3
export const FALAS = {
  oi: 'Olá! Sou o assistente automático da JBG Logística.\n\nVocê é motorista ou transportador e quer fazer o cadastro para carregar com a gente?\n\nResponda *sim* ou *não*.',
  documentos: 'Ótimo! Para o cadastro, mande aqui a foto ou o PDF destes documentos:\n• CNH do motorista\n• CRLV do caminhão e, se tiver, da carreta\n• ANTT (RNTRC)\n• Comprovante de residência\n\nTire a foto com o documento inteiro, bem de perto e sem reflexo.',
  naoE: 'Sem problema! Este atendimento automático é só para cadastro de motorista. Já avisei a equipe da JBG: escreva aqui o que você precisa, que alguém responde.',
  audio: 'Ainda não consigo ouvir áudio. Pode escrever ou mandar a foto do documento, por favor?',
  pronto: 'Recebi os documentos, obrigado! Agora alguém da equipe da JBG vai conferir o seu cadastro. Se faltar mais alguma coisa, avisamos por aqui.',
  humano: 'Certo! Avisei a equipe da JBG. Alguém responde você por aqui.',
  desisto: 'Obrigado pelas fotos. Alguns dados eu ainda não consegui ler, então vou passar para alguém da equipe, que fala com você por aqui.'
}
const RECADO = /^\W*(?:(?:ok(?:ay)?|blz|beleza|certo|t[aá]|bom|sim|j[oó]ia|valeu|vlw|obrigad[oa]|obg|bom dia|boa tarde|boa noite|oi+|ol[aá]|opa|perfeito|show|combinado|tudo bem|(?:s[oó] )?(?:um|1) (?:momento|minuto|minutinho)|(?:j[aá] )?(?:vou|to|t[oô]|estou) (?:te )?(?:mandar|enviar|mandando|enviando)[^?]{0,40}|(?:mando|envio|segue|aguarde?) ?[^?]{0,40}|j[aá])(?![\p{L}\d])[\s!.,👍🙏]*)+$/iu

const SIM = /^\W*(sim|s|1|isso( mesmo)?|sou|sou sim|quero|quero sim|claro|com certeza|positivo|exato|ok|blz|beleza|certo|pode ser|👍)(\W+(sim|sou|quero|motorista|quero sim|por favor|pfv|isso|obrigado|fazer( o)? cadastro))*\W*$/iu
const NAO = /^\W*(n[aã]o|nao|n|2|negativo)(\W+(sou|quero|obrigad[oa]|motorista|n[aã]o|preciso))*\W*$/iu
// Ja disse na primeira mensagem: nao precisa perguntar.
const QUER_CADASTRO = /\b(fazer|quero|preciso|para|pra|enviar|mandar|sobre)\b.{0,25}\b(cadastro|cadastrar|documentos|check-?in)\b/i, NEGA = /\bn[aã]o\b|\?/i

export class Robo {
  // criarExtracao: uma extracao separada da que esta aberta na tela.
  constructor({ conversas, armazem, envio, estado, assistente, extracao, criarExtracao, avisar = () => {}, tempos = TEMPOS }) {
    Object.assign(this, { conversas, armazem, envio, estado, assistente, extracao, criarExtracao, avisar, tempos, fazendo: new Set() })
    this.relogio = setInterval(() => { try { this.passo() } catch (e) { this.avisar(`Atendimento automático: ${e.message}`) } }, tempos.passo); this.relogio.unref()
  }
  parar() { clearInterval(this.relogio) }

  config() { try { return { ligado: false, modo: 'todos', ...JSON.parse(this.conversas.info('auto')) } } catch { return { ligado: false, modo: 'todos' } } }
  configurar({ ligado, modo }) {
    const c = this.config(); if (ligado != null) c.ligado = !!ligado; if (['todos', 'marcados'].includes(modo)) c.modo = modo
    this.conversas.gravarInfo('auto', JSON.stringify(c))
    if (!c.ligado) this.conversas.sql('UPDATE auto SET vence=NULL').run() // religar nao responde mensagem velha
    return c
  }
  #linha(contato) { return this.conversas.sql('SELECT * FROM auto WHERE contato=?').get(contato) }
  #mudar(contato, d) { const k = Object.keys(d); this.conversas.sql(`UPDATE auto SET ${k.map(x => `${x}=?`).join(',')}, atualizado=? WHERE contato=?`).run(...k.map(x => d[x]), Date.now(), contato) }
  #comecar(contato, desde, id) { const visto = this.conversas.sql('SELECT MAX(rowid) r FROM mensagens WHERE contato=? AND id<>?').get(contato, id).r ?? 0; this.conversas.sql(`INSERT OR REPLACE INTO auto(contato, desde, estado, tentativas, faltava, extracao, vence, motivo, audio, erros, visto, atualizado) VALUES(?,?,'novo',0,0,NULL,NULL,NULL,0,0,?,?)`).run(contato, desde, visto, Date.now()) }
  #pode(contato, c = this.config()) {
    if (!c.ligado || this.conversas.ehMinha(contato)) return false
    const r = this.conversas.sql('SELECT responder FROM auto_lista WHERE contato=?').get(contato)?.responder
    return c.modo === 'todos' ? r !== 0 : r === 1
  }

  // Cada mensagem nova, dos dois lados. tipo: mensagem | imagem | documento | audio
  chegou({ contato, id, minha, tipo, quando }, agora = Date.now()) {
    if (!contato || agora - quando > HORA || this.conversas.ehMinha(contato)) return
    let l = this.#linha(contato)
    if (minha) { // uma pessoa da equipe escreveu: o assistente sai da conversa
      if (this.envio.proprias.has(id) || !this.config().ligado) return
      if (!l) this.#comecar(contato, quando, id)
      return this.#mudar(contato, { estado: 'humano', motivo: 'a equipe assumiu', vence: null })
    }
    if (!this.#pode(contato)) return
    const parado = l && agora - l.atualizado, arquivo = tipo === 'imagem' || tipo === 'documento'
    if (l?.estado === 'humano') {
      // Mandou documento depois de outro assunto: volta a atender. Se a equipe assumiu ou ele ja desistiu de ler, nao.
      if (parado < DIA && !(arquivo && VOLTA.includes(l.motivo))) return
      if (parado >= DIA) l = null; else this.#mudar(contato, { estado: 'esperando', tentativas: 0, faltava: 0, motivo: null })
    }
    if (!l || parado > 3 * DIA) this.#comecar(contato, quando, id)
    const vence = this.#linha(contato).vence
    this.#mudar(contato, { vence: Math.max(vence ?? 0, agora + this.tempos[arquivo ? 'arquivo' : 'texto']), ...(tipo === 'audio' && { audio: 1 }) })
  }

  passo(agora = Date.now()) {
    if (this.estado.fase !== 'CONECTADO' || !this.config().ligado) return Promise.resolve()
    // O codigo do contato virou telefone no meio do caminho: continua o mesmo atendimento.
    for (const { contato } of this.conversas.sql("SELECT contato FROM auto WHERE contato LIKE 'lid:%'").all()) { const n = this.conversas.sql('SELECT contato FROM lids WHERE lid=?').get(contato.slice(4))?.contato; if (n) { this.conversas.sql('UPDATE OR IGNORE auto SET contato=? WHERE contato=?').run(n, contato); this.conversas.sql('DELETE FROM auto WHERE contato=?').run(contato) } }
    const vez = this.conversas.sql('SELECT contato FROM auto WHERE vence IS NOT NULL AND vence<=? ORDER BY vence').all(agora).filter(x => !this.fazendo.has(x.contato)).slice(0, Math.max(0, MAX_JUNTOS - this.fazendo.size))
    return Promise.all(vez.map(async ({ contato }) => {
      this.fazendo.add(contato)
      try { await this.#atender(contato) } catch (e) {
        const l = this.#linha(contato), erros = (l?.erros ?? 0) + 1
        this.avisar(`Atendimento automático: ${e.message}`)
        if (l && l.estado !== 'humano') this.#mudar(contato, erros >= 3 || e.limite ? { estado: 'humano', motivo: `parei: ${e.message}`, vence: null, erros: 0 } : { erros, vence: Date.now() + 60_000 })
      } finally { this.fazendo.delete(contato) }
    }))
  }

  // Antes de cada envio confere de novo: podem ter desligado ou assumido a conversa enquanto ele lia.
  async #falar(contato, texto, depois) {
    const l = this.#linha(contato)
    if (!l || l.estado === 'humano' || !this.#pode(contato)) return false
    if (depois) this.#mudar(contato, depois)
    try { await this.envio.mandar(contato, texto, { auto: true }) } catch (e) { if (!e.talvez) { this.#mudar(contato, { estado: l.estado, tentativas: l.tentativas, motivo: l.motivo }); throw e } }
    return true
  }
  #chamarPessoa(contato, motivo, texto = FALAS.humano) { return this.#falar(contato, texto, { estado: 'humano', motivo, vence: null }) }

  async #atender(contato) {
    const l = this.#linha(contato); if (!l) return
    this.#mudar(contato, { vence: null })
    if (l.estado === 'humano' || !this.#pode(contato)) return
    const todas = this.conversas.sql('SELECT rowid r, id, tipo, texto FROM mensagens WHERE contato=? AND minha=0 AND quando>=? ORDER BY quando, rowid').all(contato, l.desde)
    const novas = todas.filter(m => m.r > l.visto), temArquivo = todas.some(m => m.tipo !== 'mensagem'), textos = novas.filter(m => m.texto).map(m => m.texto), visto = Math.max(l.visto, ...todas.map(m => m.r))
    if (l.audio) { this.#mudar(contato, { audio: 0 }); if (!novas.length) return void await this.#falar(contato, FALAS.audio, { estado: 'esperando' }) }
    if (!novas.length && l.estado !== 'retomado') return
    if (!temArquivo) {
      if (l.estado === 'novo') {
        const jaDisse = textos.some(t => QUER_CADASTRO.test(t) && !NEGA.test(t))
        await this.#falar(contato, jaDisse ? FALAS.documentos : FALAS.oi, { estado: jaDisse ? 'esperando' : 'perguntou' })
      } else if (l.estado === 'perguntou') await this.#resposta(contato, textos)
      else { if (l.estado === 'retomado') this.#mudar(contato, { estado: 'esperando' }); await this.#conversa(contato, textos) }
      return void this.#mudar(contato, { visto, erros: 0 })
    }
    const x = this.criarExtracao(), antes = l.extracao && this.extracao.historico.obter(l.extracao)
    // Ja foi para o Portal, ou a equipe apagou a extracao: o que chegar agora e um atendimento novo.
    if (l.extracao && (!antes || antes.fichas?.some(f => f.enviada))) { if (!novas.some(m => m.tipo !== 'mensagem')) { await this.#conversa(contato, textos); return void this.#mudar(contato, { visto }) } this.#mudar(contato, { extracao: null, desde: this.conversas.sql('SELECT MIN(quando) q FROM mensagens WHERE contato=? AND rowid>?').get(contato, l.visto).q, tentativas: 0, faltava: 0 }); l.desde = this.#linha(contato).desde; l.extracao = null }
    const r = await x.juntar({ contato, desde: l.desde, id: l.extracao, completar })
    this.#mudar(contato, { extracao: r.id })
    if (this.extracao.atual === r.id) try { this.extracao.abrir(r.id) } catch {} // esta aberta na tela
    if (this.#linha(contato).vence) return // chegou mais coisa enquanto lia: responde tudo junto depois
    const partes = [], fichas = r.fichas; let total = 0
    if (fichas.length > MAX_PESSOAS) { await this.#chamarPessoa(contato, `documentos de ${fichas.length} pessoas`, 'Recebi os documentos, obrigado! Como são de várias pessoas, alguém da equipe vai conferir e responde por aqui.'); return void this.#mudar(contato, { visto }) }
    // Foto ruim de antes, que ele ja mandou de novo, nao conta mais.
    const deAgora = new Set(novas.map(m => `${contato}|${m.id}`)), velhos = new Set(l.tentativas ? r.itens.filter(i => i.arquivo && !deAgora.has(i.id)).map(i => i.arquivo) : [])
    const motivos = new Map()
    for (const f of fichas) for (const d of f.documentos) { const a = this.armazem.obter(d.arquivo); if (a && /^(jpg|png)$/.test(a.ext) && !motivos.has(d.arquivo)) motivos.set(d.arquivo, await this.armazem.conteudo(a).then(problemaDaFoto).catch(() => null)) }
    for (const f of fichas) {
      const falta = oQueFalta(f, motivos, velhos); total += falta.pedidos.reduce((n, p) => n + (p.campos.length || p.quantos || 0), 0) + falta.naoVieram.length
      if (falta.pedidos.length || falta.naoVieram.length) partes.push([f, falta])
    }
    // O motorista ja mandou o que podia: a equipe ve na lista o que ainda precisa olhar.
    const sobra = [...new Set(fichas.flatMap(pendentes))], paraEquipe = sobra.length ? `falta conferir: ${sobra.slice(0, 6).join(', ')}${sobra.length > 6 ? ` e mais ${sobra.length - 6}` : ''}` : null
    if (!partes.length) { if (l.estado !== 'pronto') await this.#falar(contato, FALAS.pronto, { estado: 'pronto', faltava: 0, motivo: paraEquipe }); else await this.#conversa(contato, textos); return void this.#mudar(contato, { visto, erros: 0 }) }
    // So conversou, sem mandar foto nem dado novo: nao repete o pedido.
    if (l.faltava === total && l.estado === 'esperando' && !novas.some(m => m.tipo !== 'mensagem')) { await this.#conversa(contato, textos); return void this.#mudar(contato, { visto, erros: 0 }) }
    const tentativas = l.faltava && total < l.faltava ? 1 : l.tentativas + 1 // esta andando: conta de novo
    if (tentativas > MAX_PEDIDOS) { await this.#chamarPessoa(contato, 'não consegui ler depois de 3 pedidos', FALAS.desisto); return void this.#mudar(contato, { visto }) }
    const escritas = []; for (const [f, falta] of partes) { const m = await this.assistente.escrever(falta, textos.slice(-3)); escritas.push(fichas.length > 1 ? `Sobre os documentos de ${f.titulo}:\n${m.texto}` : m.texto) }
    if (this.#linha(contato).vence) return
    await this.#falar(contato, escritas.join('\n\n'), { estado: 'esperando', tentativas, faltava: total }); this.#mudar(contato, { visto, erros: 0 })
  }

  // Respondeu se e motorista. Cumprimento solto nao e resposta: espera.
  async #resposta(contato, textos) {
    const t = textos.filter(x => SIM.test(x) || NAO.test(x) || !RECADO.test(x)); if (!t.length) return
    const r = NAO.test(t.at(-1)) ? 'nao' : SIM.test(t.at(-1)) ? 'sim' : t.some(x => QUER_CADASTRO.test(x) && !NEGA.test(x)) ? 'sim' : await this.assistente.querCadastro(t)
    if (r === 'sim') return void await this.#falar(contato, FALAS.documentos, { estado: 'esperando' })
    await this.#chamarPessoa(contato, r === 'nao' ? 'não é motorista ou não quer cadastro' : 'não entendi se é motorista', r === 'nao' ? FALAS.naoE : FALAS.humano)
  }

  // Texto sem dado nenhum: "ok, ja mando" fica quieto; pergunta ou outro assunto vai para uma pessoa.
  async #conversa(contato, textos) {
    const serios = textos.filter(t => !RECADO.test(t)); if (!serios.length) return
    if (await this.assistente.classificar(serios) !== 'documentos') await this.#chamarPessoa(contato, 'perguntou outra coisa')
  }

  acao(contato, acao) {
    if (acao === 'ignorar' || acao === 'permitir') {
      this.conversas.sql('INSERT INTO auto_lista VALUES(?,?) ON CONFLICT(contato) DO UPDATE SET responder=excluded.responder').run(contato, acao === 'permitir' ? 1 : 0)
      if (acao === 'ignorar' && this.#linha(contato)) this.#mudar(contato, { vence: null })
      return
    }
    if (!this.#linha(contato)) throw new Error('Este atendimento não existe mais.')
    if (acao === 'assumir') return this.#mudar(contato, { estado: 'humano', motivo: 'a equipe assumiu', vence: null })
    if (acao === 'retomar') return this.#mudar(contato, { estado: 'retomado', motivo: null, tentativas: 0, faltava: 0, vence: Date.now() })
    throw new Error('Ação desconhecida.')
  }

  situacao() {
    const c = this.config(), lista = this.conversas.sql(`SELECT a.contato, a.estado, a.motivo, a.extracao, a.tentativas, a.vence, a.atualizado, COALESCE(c.salvo,c.perfil,'') nome, COALESCE(c.numero,'') numero, l.responder
      FROM auto a LEFT JOIN contatos c ON c.id=a.contato LEFT JOIN auto_lista l ON l.contato=a.contato ORDER BY a.estado='humano' DESC, a.atualizado DESC LIMIT 100`).all()
    return { ...c, marcados: this.conversas.sql('SELECT COUNT(*) n FROM auto_lista WHERE responder=1').get().n, lista: lista.map(x => ({ ...x, lendo: this.fazendo.has(x.contato) || !!x.vence, temFicha: !!(x.extracao && this.extracao.historico.obter(x.extracao)?.fichas) })) }
  }
  resumo() { return { ligado: this.config().ligado, chamando: this.conversas.sql("SELECT COUNT(*) n FROM auto WHERE estado='humano' AND motivo<>'a equipe assumiu'").get().n } }
}
