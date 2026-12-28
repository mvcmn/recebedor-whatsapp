// Atendimento automatico: recebe, le, pede o que falta e chama uma pessoa quando nao e com ele. Vem desligado.
// A fila fica no banco: reiniciar o programa nao perde ninguem.
import { conferir, defeito, montar, podeSair as passa } from './conversador.js'
import { completar, DIGITADO } from './digitado.js'
import { problemaDaFoto } from './foto.js'
import { CHAVE, camposDaConversa, nomeNaConversa, oQueFalta, pendentes, textoFotos } from './pedido.js'
import { ajuda, DIGITAR, entender, perguntar, PULAR } from './pergunta.js'

const VOLTA = ['perguntou outra coisa', 'pediu para falar com uma pessoa', 'não é motorista ou não quer cadastro', 'não entendi se é motorista']
const HORA = 36e5, DIA = 24 * HORA
export const TEMPOS = { texto: 10_000, resposta: 3000, arquivo: 45_000, passo: 3000 }
const MAX_PEDIDOS = 3, MAX_JUNTOS = 4, MAX_PESSOAS = 3
const LEMBRAR = 2 * HORA, LISTA = '• CNH do motorista\n• CRLV do caminhão e, se tiver, da carreta\n• ANTT (RNTRC)\n• Comprovante de residência\n\nPode ser foto, mas o PDF é melhor.'
const INICIAIS = ['CNH do motorista', 'CRLV do cavalo', 'ANTT', 'Comprovante de residência']
export const FALAS = {
  lembrete: f => `Oi! Seu cadastro na JBG ficou pela metade${f ? `: ainda falta ${f}` : ''}. Quer terminar agora? Se tiver dúvida, é só perguntar.`,
  oi: 'Olá! Sou o assistente automático da JBG Logística.\n\nVocê é motorista ou transportador e quer fazer o cadastro para carregar com a gente?\n\nResponda *sim* ou *não*.',
  documentos: 'Ótimo! Para o cadastro, mande aqui a foto ou o PDF destes documentos:\n• CNH do motorista\n• CRLV do caminhão e, se tiver, da carreta\n• ANTT (RNTRC)\n• Comprovante de residência\n\n*O PDF é melhor que a foto.* O da CNH e o do CRLV dá para baixar no aplicativo Carteira Digital de Trânsito.\n\nSe for foto, tire com o documento inteiro, de perto e sem reflexo.',
  naoE: 'Sem problema! Este atendimento automático é só para cadastro de motorista. Já avisei a equipe da JBG: escreva aqui o que você precisa, que alguém responde.',
  audio: 'Ainda não consigo ouvir áudio. Pode escrever ou mandar a foto do documento, por favor?',
  pronto: 'Recebi os documentos, obrigado! Agora alguém da equipe da JBG vai conferir o seu cadastro. Se faltar mais alguma coisa, avisamos por aqui.',
  jaRecebi: 'Olá! Seus documentos já chegaram, e o cadastro está com a equipe da JBG para conferência.\n\nSe quiser cadastrar outro motorista ou veículo, é só mandar os documentos por aqui.',
  humano: 'Certo! Avisei a equipe da JBG. Alguém responde você por aqui.',
  desisto: 'Obrigado! Ainda ficou faltando documento, então vou passar para alguém da equipe, que fala com você por aqui.'
}
const RECADO = /^\W*(?:(?:ok(?:ay)?|blz|beleza|certo|t[aá]|bom|sim|j[oó]ia|valeu|vlw|obrigad[oa]|obg|bom dia|boa tarde|boa noite|oi+|ol[aá]|opa|perfeito|show|combinado|tudo bem|(?:s[oó] )?(?:um|1) (?:momento|minuto|minutinho)|(?:j[aá] )?(?:vou|to|t[oô]|estou) (?:te )?(?:mandar|enviar|mandando|enviando|ver|olhar|procurar|procurando|pegar|pegando|conferir|buscar)[^?]{0,40}|(?:per)?a[ií]|espera(?: a[ií])?|calma|(?:mando|envio|segue|aguarde?) ?[^?]{0,40}|j[aá])(?![\p{L}\d])[\s!.,👍🙏]*)+$/iu

const SIM = /^\W*(sim|s|1|isso( mesmo)?|sou|sou sim|quero|quero sim|claro|com certeza|positivo|exato|ok|blz|beleza|certo|pode ser|👍)(\W+(sim|sou|quero|motorista|quero sim|por favor|pfv|isso|obrigado|fazer( o)? cadastro))*\W*$/iu
const OI = /^\W*(oi+|ol[aá]|opa|bom dia|boa tarde|boa noite)(?![\p{L}\d])/iu
// Pergunta sobre o proprio cadastro: como fazer, quais documentos, como esta.
const DO_CADASTRO = /\b(como|onde|quais?|que|quero|queria|preciso|posso|fazer|falta|est[aá]|cad[eê])(?![\p{L}\d]).{0,40}\b(cadastro|cadastrar|documentos?|documenta[cç][aã]o)(?![\p{L}\d])/iu
const DUVIDA_DO_DADO = /\b(onde|que [eé]|qual|como assim|espelho|registro|fica|significa)(?![\p{L}])/iu
const NAO = /^\W*(n[aã]o|nao|n|2|negativo)(\W+(sou|quero|obrigad[oa]|motorista|n[aã]o|preciso))*\W*$/iu
// Ja disse na primeira mensagem: nao precisa perguntar.
const QUER_CADASTRO = /\b(fazer|quero|preciso|para|pra|enviar|mandar|sobre)\b.{0,25}\b(cadastro|cadastrar|documentos|check-?in)\b/i, NEGA = /\bn[aã]o\b|\?/i

// Avisos da ficha que so a pessoa resolve, sem nome nem numero.
const ALERTAS = [
  [/^CNH vencida/, 'a CNH que chegou está vencida: pergunte se já tem a nova'],
  [/^Há CNHs de pessoas diferentes/, 'chegaram CNHs de pessoas diferentes e não dá para saber quem vai dirigir: pergunte de quem é a CNH do motorista'],
  [/^Há mais de uma ANTT/, 'chegaram ANTTs diferentes: pergunte qual é a do caminhão'],
  [/^O recibo de VPO é da placa/, 'o recibo de vale-pedágio é de outro caminhão, não o do CRLV']
]
export function alertasDe(fichas) {
  const a = fichas.length > 1 ? [`chegaram documentos de ${fichas.length} motoristas diferentes: pergunte se são ${fichas.length} cadastros ou se algum veio trocado`] : []
  if (fichas.length === 1 && oQueFalta(fichas[0]).naoVieram.includes('CNH do proprietário')) a.push('a CNH é de uma pessoa e a ANTT é de outra: pergunte se o dono do transporte é outra pessoa mesmo ou se veio documento trocado')
  return [...new Set([...a, ...fichas.flatMap(f => f.avisos.flatMap(x => ALERTAS.filter(([r]) => r.test(x)).map(([, t]) => t)))])]
}

export class Robo {
  // criarExtracao: uma extracao separada da que esta aberta na tela.
  constructor({ conversas, armazem, envio, estado, assistente, extracao, criarExtracao, baixar, avisar = () => {}, tempos = TEMPOS }) {
    Object.assign(this, { conversas, armazem, envio, estado, assistente, extracao, criarExtracao, baixar, avisar, tempos, fazendo: new Set() })
    this.relogio = setInterval(() => { try { this.passo() } catch (e) { this.avisar(`Atendimento automático: ${e.message}`) } }, tempos.passo); this.relogio.unref()
  }
  parar() { clearInterval(this.relogio) }

  config() { try { return { ligado: false, modo: 'todos', audio: false, conversa: 'Groq', saber: '', ...JSON.parse(this.conversas.info('auto')) } } catch { return { ligado: false, modo: 'todos', audio: false, conversa: 'Groq', saber: '' } } }
  configurar({ ligado, modo, audio, conversa, saber }) {
    const c = this.config(); if (ligado != null) c.ligado = !!ligado; if (['todos', 'marcados'].includes(modo)) c.modo = modo; if (audio != null) c.audio = !!audio; if (['Groq', 'Claude'].includes(conversa)) c.conversa = conversa; if (typeof saber === 'string') c.saber = saber.replace(/[«»{}]/g, '').trim().slice(0, 2500)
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
  chegou({ contato, id, minha, tipo, texto = '', quando }, agora = Date.now()) {
    if (!contato || agora - quando > HORA || this.conversas.ehMinha(contato)) return
    let l = this.#linha(contato)
    if (minha) { // uma pessoa da equipe escreveu: o assistente sai da conversa
      if (!this.envio.proprias.has(id)) this.equipeEscreveu(contato, quando, id)
      return
    }
    if (!this.#pode(contato)) return
    const parado = l && agora - l.atualizado, arquivo = tipo === 'imagem' || tipo === 'documento'
    if (l?.estado === 'humano') {
      // Mandou documento ou perguntou do cadastro, e ninguem da equipe assumiu: volta a atender.
      if (parado < DIA && !(VOLTA.includes(l.motivo) && (arquivo || DO_CADASTRO.test(texto)))) return
      if (parado >= DIA) l = null; else this.#mudar(contato, { estado: 'esperando', tentativas: 0, faltava: 0, motivo: null })
    }
    if (!l || parado > 3 * DIA) this.#comecar(contato, quando, id)
    const vence = this.#linha(contato).vence
    this.#mudar(contato, { vence: Math.max(vence ?? 0, agora + (arquivo ? this.tempos.arquivo : (l?.estado === 'perguntando' && this.tempos.resposta) || this.tempos.texto)), lembrado: 0, ...(tipo === 'audio' && { audio: 1 }) })
  }

  // Pelo celular ou pela tela de conversas: o assistente sai.
  equipeEscreveu(contato, quando = Date.now(), id = '') {
    if (!this.config().ligado || this.conversas.ehMinha(contato)) return
    if (!this.#linha(contato)) this.#comecar(contato, quando, id)
    this.#mudar(contato, { estado: 'humano', motivo: 'a equipe assumiu', vence: null, chama: null })
  }
  de(contato) { const l = this.#linha(contato); return l && { estado: l.estado, motivo: l.motivo, chama: l.chama, extracao: l.extracao, temFicha: !!(l.extracao && this.extracao.historico.obter(l.extracao)?.fichas), responde: this.#pode(contato) } }

  passo(agora = Date.now()) {
    if (this.estado.fase !== 'CONECTADO' || !this.config().ligado) return Promise.resolve()
    // O codigo do contato virou telefone no meio do caminho: continua o mesmo atendimento.
    for (const { contato } of this.conversas.sql("SELECT contato FROM auto WHERE contato LIKE 'lid:%'").all()) { const n = this.conversas.sql('SELECT contato FROM lids WHERE lid=?').get(contato.slice(4))?.contato; if (n) { this.conversas.sql('UPDATE OR IGNORE auto SET contato=? WHERE contato=?').run(n, contato); this.conversas.sql('DELETE FROM auto WHERE contato=?').run(contato) } }
    this.#lembrar(agora)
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

  // Parou no meio: um lembrete so, de dia, entre 2 e 20 horas depois.
  #lembrar(agora) {
    const h = new Date(agora).getHours(); if (h < 8 || h >= 20) return
    for (const l of this.conversas.sql("SELECT * FROM auto WHERE estado IN ('esperando','perguntando') AND vence IS NULL AND lembrado=0 AND atualizado<? AND atualizado>?").all(agora - LEMBRAR, agora - 20 * HORA)) {
      if (this.fazendo.has(l.contato) || !this.#pode(l.contato)) continue
      this.conversas.sql('UPDATE auto SET lembrado=1 WHERE contato=?').run(l.contato)
      const e = l.extracao && this.extracao.historico.obter(l.extracao), [f, i, n] = (l.pergunta ?? '').split('|'), c = l.estado === 'perguntando' && e?.fichas?.[f] && camposDaConversa(e.fichas[f]).find(x => x.secao === +i && x.nome === n)
      this.#falar(l.contato, FALAS.lembrete(c ? c.rotulo : l.estado === 'esperando' ? 'mandar os documentos' : '')).catch(x => this.avisar(`Lembrete: ${x.message}`))
    }
  }

  // Audio em texto. Fica guardado na mensagem: aparece na tela de conversas e nao e ouvido duas vezes.
  async #ouvir(contato, l) {
    for (const m of this.conversas.sql("SELECT rowid r, * FROM mensagens WHERE contato=? AND minha=0 AND tipo='audio' AND rowid>? AND texto='' ORDER BY rowid LIMIT 5").all(contato, l.visto)) {
      if (m.tamanho > 5e6) continue
      const t = await Promise.resolve(this.baixar(this.conversas.original(m))).then(b => this.assistente.ouvir(b)).catch(() => null)
      if (t) this.conversas.sql('UPDATE mensagens SET texto=? WHERE contato=? AND id=?').run(t, contato, m.id)
    }
  }

  // A IA conversa. Devolve true se resolveu; false deixa para as regras e os textos prontos.
  async #comIa(contato, l, visto, { situacao, fichas = [], perguntas = [], docs = [], fotos = [], ilegiveis = 0, anotados = [], recebidos = [], agora = [], alertas = [], pulados = new Set(), arquivoNovo = false, encerrar, id }) {
    if (!this.assistente.temIa) return false
    const varias = fichas.length > 1, nomeDe = p => nomeNaConversa(p.rotulo, p.de) + p.quem
    const campos = fichas.flatMap((f, k) => camposDaConversa(f, varias ? ` (${f.titulo})` : '').map(c => ({ ...c, chave: `${k}|${c.secao}|${c.nome}` })))
    for (const p of perguntas) if (!campos.some(c => c.chave === p.chave)) campos.push({ ...p, rotulo: nomeDe(p), cheio: false })
    const rotulo = k => campos.find(c => c.chave === k)?.rotulo, abertas = () => perguntas.filter(p => !pulados.has(p.chave)), nomes = { imagem: '[mandou uma foto]', documento: '[mandou um arquivo]', audio: '[mandou um áudio]' }
    const conversa = this.conversas.ultimas(contato, l.desde).map(m => ({ minha: !!m.minha, nova: !m.minha && m.linha > l.visto, texto: [nomes[m.tipo], m.texto].filter(Boolean).join(' ') })), textos = conversa.filter(c => c.nova).map(c => c.texto)
    const { saber, conversa: quem } = this.config(), podeSair = t => passa(t, saber)
    this.envio.digitando(contato)
    const { m, conteudo } = montar({ situacao, conversa, campos, faltam: abertas().map(p => rotulo(p.chave)), documentos: docs, fotos: [...fotos.map(p => ({ documento: p.documento, motivo: p.motivo ?? 'não deu para ler' })), ...(ilegiveis ? [{ documento: `${ilegiveis} foto(s) que não deu para reconhecer`, motivo: 'não deu para ler' }] : [])], anotados, recebidos, agora, alertas, saber })
    let j = await this.assistente.conversar(conteudo, quem); if (!j) return false
    // Saiu com defeito: ela mesma corrige, uma vez, sabendo o motivo.
    const olhar = { campos, m, textos, docs, saber, ultima: conversa.findLast(c => c.minha)?.texto }, erro = !this.#linha(contato).vence && defeito(j, olhar)
    if (erro) { const k = await this.assistente.conversar(JSON.stringify({ ...JSON.parse(conteudo), corrija: { sua_resposta: m.texto(j.resposta ?? ''), problema: erro } }), quem); if (k && (k.acao === 'nada' || podeSair(k.resposta) || !podeSair(j.resposta))) j = k }
    if (this.#linha(contato).vence) return true // chegou mais: responde tudo junto; "visto" nao anda
    const fala = String(j.resposta ?? '').trim(), acao = ['seguir', 'nada', 'equipe', 'humano'].includes(j.acao) ? j.acao : 'seguir', fim = d => { this.#mudar(contato, { visto, erros: 0, ...d }); return true }
    const chama = acao === 'equipe' ? { chama: String(j.assunto || 'perguntou outra coisa').replace(/[«»]/g, '').slice(0, 120) } : {}
    if (acao === 'humano') { await this.#chamarPessoa(contato, 'pediu para falar com uma pessoa', podeSair(fala) ? fala : FALAS.humano); return fim() }
    // Antes de ter documentos: quem e a pessoa e o que ela quer.
    if (!fichas.length) {
      if (acao === 'nada' && l.estado !== 'novo') return fim()
      if (!podeSair(fala)) return false
      const primeira = l.estado === 'novo' && !/assistente/i.test(fala) ? 'Olá! Sou o assistente virtual da JBG Logística. ' : ''
      if (l.estado !== 'novo' && l.estado !== 'perguntou') { await this.#falar(contato, fala, { estado: 'esperando', ...chama }); return fim() }
      if (j.quer_cadastro === 'sim') await this.#falar(contato, `${primeira}${fala}\n\n${LISTA}`, { estado: 'esperando', tentativas: 0, ...chama })
      else if (j.quer_cadastro === 'nao') await this.#chamarPessoa(contato, 'não é motorista ou não quer cadastro', primeira + fala)
      else if (l.tentativas >= 3) await this.#chamarPessoa(contato, 'não entendi se é motorista')
      else await this.#falar(contato, primeira + fala, { estado: 'perguntou', tentativas: l.tentativas + 1, ...chama })
      return fim()
    }
    // O que ela entendeu, depois de conferido.
    const bons = conferir(j, { campos, m, textos }), mudou = this.#anotar(id, bons)
    for (const b of mudou) pulados.delete(b.campo.chave)
    const feitos = new Set(mudou.map(b => b.campo.chave)); perguntas = perguntas.filter(p => !feitos.has(p.chave))
    for (const n of Array.isArray(j.nao_sabe) ? j.nao_sabe : []) { const c = campos.find(x => x.rotulo === n && !x.cheio); if (c) pulados.add(c.chave) }
    // Numero escrito dispensa o documento; o que ela disse nao ter sai da lista, um por um.
    for (const b of mudou) docs = docs.filter(d => !(b.campo.nome === 'PIS' && d.startsWith('PIS')) && !(b.campo.nome === 'ANTT' && d.startsWith('ANTT')))
    for (const d of Array.isArray(j.nao_tem) ? j.nao_tem : []) if (docs.includes(d)) { pulados.add(`doc:${d}`); docs = docs.filter(x => x !== d) }
    const guardar = { pulados: JSON.stringify([...pulados]), ...chama }, l2 = abertas(), acabou = !l2.length && !docs.length && !ilegiveis && !fotos.length
    // Entendeu um dado que nao passou na conferencia, ou a resposta nao pode sair: as regras respondem.
    const recusou = (Array.isArray(j.dados) ? j.dados : []).length > bons.length, serve = podeSair(fala)
    this.#mudar(contato, guardar)
    if (acabou) {
      if (l.estado === 'pronto' && !mudou.length) { if (acao === 'nada') return fim(); if (!serve) return false; await this.#falar(contato, fala); return fim() }
      await encerrar(serve && !fala.includes('?') && !recusou ? { fala } : { inicio: mudou.length ? 'Anotado! ' : '' }, pulados); return true
    }
    if (acao === 'nada' && !mudou.length && !arquivoNovo) return fim()
    const alvo = campos.find(c => c.rotulo === j.proxima && l2.some(p => p.chave === c.chave)), mesma = alvo && alvo.chave === l.pergunta && !mudou.length && !anotados.length && acao === 'seguir', tentou = mesma ? (l.tentou ?? 0) + 1 : 0
    if (tentou >= 3) { pulados.add(alvo.chave); await encerrar({ inicio: 'Tudo bem, a equipe confere esse depois. ' }, pulados); return true }
    if (!serve || recusou) { if (!mudou.length) return false; await encerrar({ inicio: 'Anotado! ' }, pulados); return true }
    // Falou, mas nao perguntou nada, e ainda ha dado por pedir: a ferramenta completa a pergunta.
    const semPergunta = !alvo && !fala.includes('?') && !docs.length && !fotos.length && !ilegiveis && l2.length, p = semPergunta ? l2[0] : null
    const vez = arquivoNovo ? { tentativas: l.faltava && docs.length < l.faltava ? 1 : (l.tentativas ?? 0) + 1, faltava: docs.length } : {}
    // Chegou arquivo e ela nao citou nenhum dos documentos que faltam: a lista vai junto.
    const lista = arquivoNovo && docs.length && !docs.some(d => CHAVE(d).test(fala)) ? `\n\nAinda falta:\n${docs.map(d => `• ${d}`).join('\n')}` : ''
    await this.#falar(contato, p ? `${fala}\n\n${perguntar(p)}${p.quem}` : fala + lista, { estado: alvo || p ? 'perguntando' : 'esperando', pergunta: alvo?.chave ?? p?.chave ?? null, tentou, ...vez }); return fim()
  }

  // O que o sistema reconheceu, sem nome nem numero: nos arquivos de agora e em todos.
  #chegaram(fichas, r, deAgora) {
    const novos = new Set(r.itens.filter(i => i.arquivo && deAgora.has(i.id)).map(i => i.arquivo)), tipo = d => /^Nada|^Não rec/.test(d.tipo) ? 'não reconhecido' : d.tipo, todos = fichas.flatMap(f => f.documentos), fora = [...novos].filter(a => !todos.some(d => d.arquivo === a)).map(() => 'foto que não é documento')
    return { agora: [...todos.filter(d => novos.has(d.arquivo)).map(tipo), ...fora], recebidos: [...new Set(todos.map(tipo))] }
  }

  // Grava na ficha. O que a equipe mexeu ou confirmou, e o que foi lido com certeza, nao muda: vira aviso.
  #anotar(id, bons) {
    const h = this.extracao.historico, e = bons.length && h.obter(id); if (!e) return []
    const feitos = []
    for (const b of bons) {
      const [f, i, n] = b.campo.chave.split('|'), fi = e.fichas[f], c = fi?.secoes[i]?.campos.find(x => x.nome === n); if (!c) continue
      if (c.valor === b.valor) { feitos.push(b); continue }
      if (c.mexido || c.conferido || (c.valor.trim() && !c.leve && !c.conferir && c.origem !== DIGITADO)) { const a = `O motorista disse que ${n} é "${b.valor}", mas a ficha tem "${c.valor}". Confira.`; if (!fi.avisos.includes(a)) fi.avisos.unshift(a) }
      else { Object.assign(c, { valor: b.valor, origem: DIGITADO }); delete c.leve; delete c.conferir; completar(fi, []) }
      feitos.push(b)
    }
    if (feitos.length) { e.versao++; h.gravar(id, e); if (this.extracao.atual === id) try { this.extracao.abrir(id) } catch {} }
    return feitos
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
    if (l.estado !== 'novo') this.envio.digitando(contato)
    if (l.audio && this.config().audio && this.assistente.ouve) await this.#ouvir(contato, l)
    const cruas = this.conversas.sql('SELECT rowid r, id, tipo, texto FROM mensagens WHERE contato=? AND minha=0 AND quando>=? ORDER BY quando, rowid').all(contato, l.desde), todas = cruas.filter(m => m.tipo !== 'audio' || m.texto), ehArquivo = m => m.tipo === 'imagem' || m.tipo === 'documento'
    const novas = todas.filter(m => m.r > l.visto), temArquivo = todas.some(ehArquivo), textos = novas.filter(m => m.texto).map(m => m.texto), visto = Math.max(l.visto, ...cruas.map(m => m.r))
    if (l.audio) { this.#mudar(contato, { audio: 0 }); if (!novas.length) { this.#mudar(contato, { visto }); return void await this.#falar(contato, FALAS.audio) } }
    if (!novas.length && l.estado !== 'retomado') return
    if (!temArquivo) {
      if (await this.#comIa(contato, l, visto, { situacao: { novo: 'primeiro contato', perguntou: 'esperando dizer se quer se cadastrar', retomado: 'retomando a conversa' }[l.estado] ?? 'esperando os documentos', docs: l.estado === 'novo' || l.estado === 'perguntou' ? [] : INICIAIS })) return
      if (l.estado === 'novo') {
        const jaDisse = textos.some(t => QUER_CADASTRO.test(t) && !NEGA.test(t))
        await this.#falar(contato, jaDisse ? FALAS.documentos : FALAS.oi, { estado: jaDisse ? 'esperando' : 'perguntou' })
      } else if (l.estado === 'perguntou') await this.#resposta(contato, textos)
      else { if (l.estado === 'retomado') this.#mudar(contato, { estado: 'esperando' }); await this.#conversa(contato, textos, l, temArquivo) }
      return void this.#mudar(contato, { visto, erros: 0 })
    }
    const x = this.criarExtracao(), antes = l.extracao && this.extracao.historico.obter(l.extracao)
    // Ja foi para o Portal, ou a equipe apagou a extracao: o que chegar agora e um atendimento novo.
    if (l.extracao && (!antes || antes.fichas?.some(f => f.enviada))) { if (!novas.some(ehArquivo)) { if (await this.#comIa(contato, { ...l, estado: 'pronto' }, visto, { situacao: 'cadastro já enviado para conferência da equipe' })) return; await this.#conversa(contato, textos, l, temArquivo); return void this.#mudar(contato, { visto }) } this.#mudar(contato, { extracao: null, desde: this.conversas.sql('SELECT MIN(quando) q FROM mensagens WHERE contato=? AND rowid>?').get(contato, l.visto).q, tentativas: 0, faltava: 0, pergunta: null, pulados: null }); l.desde = this.#linha(contato).desde; l.extracao = null }
    const arquivoNovo = novas.some(ehArquivo), soResposta = l.estado === 'perguntando' && !!l.pergunta && !arquivoNovo, campoDe = (fichas, k) => { const [f, i, n] = k.split('|'); return fichas[f]?.secoes[i]?.campos.find(c => c.nome === n) }
    let respondeu = false
    const r = await x.juntar({ contato, desde: l.desde, id: l.extracao, completar: (fichas, todos) => {
      if (fichas.length === 1) completar(fichas[0], l.extracao ? textos : [...todos, ...todas.filter(m => m.tipo === 'audio').map(m => m.texto)], { solto: !soResposta })
      const c = soResposta && campoDe(fichas, l.pergunta); if (!c) return
      if (!c.valor.trim()) for (const t of textos) { const v = !PULAR.test(t) && !RECADO.test(t) && entender(c.nome, t); if (v) { Object.assign(c, { valor: v, origem: DIGITADO }); break } }
      respondeu = !!c.valor.trim(); if (respondeu) for (const f of fichas) completar(f, []) // mesma pessoa: copia
    } })
    this.#mudar(contato, { extracao: r.id })
    if (this.extracao.atual === r.id) try { this.extracao.abrir(r.id) } catch {} // esta aberta na tela
    if (this.#linha(contato).vence) return // chegou mais coisa enquanto lia: responde tudo junto depois
    const fichas = r.fichas, fim = d => void this.#mudar(contato, { visto, erros: 0, ...d }), n = this.#linha(contato).tentativas
    if (fichas.length > MAX_PESSOAS) { await this.#chamarPessoa(contato, `documentos de ${fichas.length} pessoas`, 'Recebi os documentos, obrigado! Como são de várias pessoas, alguém da equipe vai conferir e responde por aqui.'); return fim() }
    // Foto ruim de antes, que ele ja mandou de novo, nao conta mais.
    const deAgora = new Set(novas.map(m => `${contato}|${m.id}`)), velhos = new Set(n ? r.itens.filter(i => i.arquivo && !deAgora.has(i.id)).map(i => i.arquivo) : [])
    const motivos = new Map()
    for (const f of fichas) for (const d of f.documentos) { const a = this.armazem.obter(d.arquivo); if (a && /^(jpg|png)$/.test(a.ext) && !motivos.has(d.arquivo)) motivos.set(d.arquivo, await this.armazem.conteudo(a).then(problemaDaFoto).catch(() => null)) }
    const pulados = new Set(JSON.parse(l.pulados ?? '[]')), perguntas = [], docs = [], semDocs = [], fotos = []; let ilegiveis = 0
    for (const [k, f] of fichas.entries()) {
      const falta = oQueFalta(f, motivos, velhos), quem = fichas.length > 1 ? ` (${f.titulo})` : ''
      for (const d of falta.naoVieram) (pulados.has('docs') || pulados.has(`doc:${d}${quem}`) ? semDocs : docs).push(d + quem)
      for (const p of falta.pedidos) {
        if (!p.refs) { if (!pulados.has('docs')) ilegiveis += p.quantos; continue }
        if (p.foto && p.refs.length >= 3) fotos.push({ ...p, documento: p.documento + quem })
        for (const q of p.refs) perguntas.push({ ...q, chave: `${k}|${q.secao}|${q.nome}`, quem, de: / (da carreta|do cavalo)$/.exec(p.documento)?.[1] ?? '' })
      }
    }
    const abertas = () => perguntas.filter(p => !pulados.has(p.chave)), anotados = r.anotados.length > 0
    // Uma pergunta por vez.
    const proxima = async inicio => { const l = abertas(), p = l[0]; await this.#falar(contato, `${inicio}${l.length > 1 ? `Faltam ${l.length} dados.` : 'Falta só 1 dado.'}\n\n${perguntar(p)}${p.quem}`, { estado: 'perguntando', pergunta: p.chave, pulados: JSON.stringify([...pulados]), tentou: 0 }); return fim() }
    const pedirDocs = async (fotos, ilegiveis) => {
      const vez = l.faltava && docs.length < l.faltava ? 1 : n + 1 // esta mandando aos poucos: conta de novo
      if (vez > MAX_PEDIDOS) { await this.#chamarPessoa(contato, `não mandou: ${docs.join(', ') || 'foto legível'}`, FALAS.desisto); return fim() }
      await this.#falar(contato, textoFotos({ pedidos: fotos, docs, ilegiveis }), { estado: 'esperando', tentativas: vez, faltava: docs.length, pergunta: null }); return fim()
    }
    const encerrar = async (inicio, fala) => {
      if (abertas().length) return proxima(inicio)
      if (docs.length || ilegiveis) return pedirDocs([], ilegiveis)
      // O que sobrar fica escrito na lista para a equipe.
      const sobra = [...semDocs.map(d => `não tem ${d}`), ...new Set(fichas.flatMap(pendentes))], motivo = sobra.length ? `falta conferir: ${sobra.slice(0, 6).join(', ')}${sobra.length > 6 ? ` e mais ${sobra.length - 6}` : ''}` : null
      await this.#falar(contato, fala || inicio + FALAS.pronto, { estado: 'pronto', faltava: 0, motivo, pergunta: null, pulados: JSON.stringify([...pulados]) }); return fim()
    }
    const vez = l.faltava && docs.length < l.faltava ? 1 : n + 1, cansou = arquivoNovo && docs.length && vez > MAX_PEDIDOS
    if (!cansou && await this.#comIa(contato, { ...l, tentativas: n }, visto, {
      id: r.id, fichas, perguntas, docs, ilegiveis, pulados, arquivoNovo, ...this.#chegaram(fichas, r, deAgora), alertas: arquivoNovo ? alertasDe(fichas) : [], fotos: n === 0 ? fotos : [], anotados: r.anotados,
      situacao: arquivoNovo ? 'acabou de mandar documentos, e o sistema já leu' : l.estado === 'pronto' ? 'cadastro completo, com a equipe para conferir' : l.estado === 'retomado' ? 'retomando: diga o que ainda falta' : 'preenchendo os dados',
      // A IA anotou dados: refaz a conta do que falta antes de seguir.
      encerrar: async ({ inicio = '', fala }, p) => { const e = this.extracao.historico.obter(r.id); for (const x of p) pulados.add(x); if (e) { fichas.splice(0, fichas.length, ...e.fichas); for (let i = perguntas.length - 1; i >= 0; i--) if (campoDe(fichas, perguntas[i].chave)?.valor.trim()) perguntas.splice(i, 1) } for (let i = docs.length - 1; i >= 0; i--) if (pulados.has(`doc:${docs[i]}`)) semDocs.push(...docs.splice(i, 1)); const temPis = fichas.every(f => f.secoes[0].campos.find(c => c.nome === 'PIS')?.valor !== ''); for (let i = docs.length - 1; i >= 0; i--) if (docs[i].startsWith('PIS') && temPis) docs.splice(i, 1); return encerrar(inicio, fala) }
    })) return
    // Disse que nao tem o documento: segue sem ele, e a equipe decide.
    const semTer = l.estado === 'esperando' && !arquivoNovo && (textos.some(t => PULAR.test(t)) || (docs.length > 0 && pulados.has('docs'))); if (semTer) { pulados.add('docs'); semDocs.push(...docs.splice(0)); ilegiveis = 0 }
    if (soResposta) {
      if (respondeu || anotados) return encerrar('Anotado! ')
      const atual = perguntas.find(p => p.chave === l.pergunta), util = textos.filter(t => !RECADO.test(t) || PULAR.test(t)); if (!atual) return encerrar('')
      if (!util.length) return fim() // "ja vou ver": espera
      if (util.some(t => PULAR.test(t))) { pulados.add(atual.chave); return encerrar('Sem problema. ') }
      if (util.some(t => DIGITAR.test(t))) return proxima('')
      if (util.some(t => t.includes('?')) && await this.assistente.classificar(util) === 'outro' && !util.some(t => DUVIDA_DO_DADO.test(t))) { await this.#chamarPessoa(contato, 'perguntou outra coisa'); return fim() }
      if (l.tentou >= 1) { pulados.add(atual.chave); return encerrar('Tudo bem, a equipe confere esse depois. ') }
      await this.#falar(contato, `${util.some(t => t.includes('?')) ? '' : 'Não entendi. '}${ajuda(atual.nome)}\n\n${perguntar(atual).split('?')[0]}?\nSe não souber, responda *pular*.`, { tentou: 1 }); return fim()
    }
    const quer = semTer || textos.some(t => DIGITAR.test(t) || /^[\d\s./-]{3,}$/.test(t)), pedirFotos = n === 0 ? fotos : [] // foto nova so se pede uma vez; depois pergunta
    if (!arquivoNovo && l.estado !== 'retomado' && !quer && !anotados) { await this.#conversa(contato, textos, l, temArquivo); return fim() }
    if (!quer && !anotados && (docs.length || ilegiveis || pedirFotos.length)) return pedirDocs(pedirFotos, ilegiveis)
    return encerrar(anotados ? 'Anotado! ' : semTer && !abertas().length ? 'Sem problema. ' : abertas().length && l.estado !== 'retomado' ? 'Agora vou perguntar um dado de cada vez, é só responder. Se não souber algum, responda *pular*.\n\n' : '')
  }

  // Respondeu se e motorista. Cumprimento solto nao e resposta: espera.
  async #resposta(contato, textos) {
    const t = textos.filter(x => SIM.test(x) || NAO.test(x) || !RECADO.test(x)); if (!t.length) return
    const r = NAO.test(t.at(-1)) ? 'nao' : SIM.test(t.at(-1)) ? 'sim' : t.some(x => QUER_CADASTRO.test(x) && !NEGA.test(x)) ? 'sim' : await this.assistente.querCadastro(t)
    if (r === 'sim') return void await this.#falar(contato, FALAS.documentos, { estado: 'esperando' })
    await this.#chamarPessoa(contato, r === 'nao' ? 'não é motorista ou não quer cadastro' : 'não entendi se é motorista', r === 'nao' ? FALAS.naoE : FALAS.humano)
  }

  // Texto sem dado nenhum. Recado ("ok, ja mando"): quieto. Sobre o cadastro: responde. Outro assunto: uma pessoa.
  async #conversa(contato, textos, l, temArquivo) {
    const pronto = l.estado === 'pronto', serios = textos.filter(t => /\p{L}/u.test(t) && !RECADO.test(t))
    let sobre = pronto && textos.some(t => OI.test(t)) ? 'cadastro' : null
    if (serios.length) sobre = serios.every(t => DO_CADASTRO.test(t)) ? 'cadastro' : await this.assistente.classificar(serios)
    else if (!sobre) return
    if (sobre === 'documentos') return
    if (sobre !== 'cadastro') return void await this.#chamarPessoa(contato, 'perguntou outra coisa')
    if (pronto) return void await this.#falar(contato, FALAS.jaRecebi)
    if (!temArquivo) return void await this.#falar(contato, FALAS.documentos)
    this.#mudar(contato, { estado: 'retomado', vence: Date.now() }) // repete o que ainda falta
  }

  acao(contato, acao) {
    if (acao === 'ignorar' || acao === 'permitir') {
      this.conversas.sql('INSERT INTO auto_lista VALUES(?,?) ON CONFLICT(contato) DO UPDATE SET responder=excluded.responder').run(contato, acao === 'permitir' ? 1 : 0)
      if (acao === 'ignorar' && this.#linha(contato)) this.#mudar(contato, { vence: null })
      return
    }
    if (!this.#linha(contato)) throw new Error('Este atendimento não existe mais.')
    if (acao === 'assumir') return this.#mudar(contato, { estado: 'humano', motivo: 'a equipe assumiu', vence: null, chama: null })
    if (acao === 'zerar') return void this.conversas.sql('DELETE FROM auto WHERE contato=?').run(contato) // a ficha e os documentos ficam no Historico
    if (acao === 'retomar') return this.#mudar(contato, { estado: 'retomado', motivo: null, tentativas: 0, faltava: 0, pulados: null, chama: null, vence: Date.now() })
    throw new Error('Ação desconhecida.')
  }

  situacao() {
    const c = this.config(), lista = this.conversas.sql(`SELECT a.contato, a.estado, a.motivo, a.chama, a.extracao, a.tentativas, a.vence, a.atualizado, COALESCE(c.salvo,c.perfil,'') nome, COALESCE(c.numero,'') numero, l.responder
      FROM auto a LEFT JOIN contatos c ON c.id=a.contato LEFT JOIN auto_lista l ON l.contato=a.contato ORDER BY (a.estado='humano' OR a.chama IS NOT NULL) DESC, a.atualizado DESC LIMIT 100`).all()
    return { ...c, podeOuvir: this.assistente.ouve, ias: this.assistente.lista.map(x => x.nome), marcados: this.conversas.sql('SELECT COUNT(*) n FROM auto_lista WHERE responder=1').get().n, lista: lista.map(x => ({ ...x, lendo: this.fazendo.has(x.contato) || !!x.vence, temFicha: !!(x.extracao && this.extracao.historico.obter(x.extracao)?.fichas) })) }
  }
  resumo() { return { ligado: this.config().ligado, chamando: this.conversas.sql("SELECT COUNT(*) n FROM auto WHERE (estado='humano' AND motivo<>'a equipe assumiu') OR chama IS NOT NULL").get().n } }
}
