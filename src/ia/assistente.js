// Escreve a mensagem para o motorista. Tenta a Groq, depois o Claude; se nenhum servir, vale o texto pronto.
// Para fora vai so: nome do documento, nome do campo, motivo e o que o motorista escreveu, sem os numeros. Nunca foto nem valor de campo.
import { chmodSync, existsSync, readFileSync } from 'node:fs'
import { lerResposta } from '../atendimento/conversador.js'
import { esconder, serve, textoPronto } from '../atendimento/pedido.js'
import { CONVERSA, PERGUNTA, REGRAS, SEPARAR } from './instrucoes.js'
import { PROVEDORES, erro } from './provedores.js'

const hoje = () => new Date().toLocaleDateString('sv')
export class Assistente {
  // limite: pedidos por dia ao Claude, que e pago.
  constructor(config = {}, { buscar = fetch, avisar = () => {}, bases = {} } = {}) {
    this.buscar = buscar
    this.avisar = avisar
    this.limite = Number(config.CLAUDE_LIMITE_DIA) || 200
    this.limiteConversa = Math.max(this.limite, Number(config.CLAUDE_LIMITE_CONVERSA) || 1000)
    this.ouvidos = [
      {
        nome: 'Groq',
        chave: config.GROQ_API_KEY,
        url: 'https://api.groq.com/openai/v1/audio/transcriptions',
        campos: { model: 'whisper-large-v3-turbo', language: 'pt', response_format: 'json' },
        limite: Infinity
      },
      {
        nome: 'OpenAI',
        chave: config.OPENAI_API_KEY,
        url: 'https://api.openai.com/v1/audio/transcriptions',
        campos: { model: 'gpt-transcribe' },
        limite: Number(config.OPENAI_AUDIOS_DIA) || 300
      }
    ]
      .filter(x => x.chave)
      .map(x => ({ ...x, ate: 0, erro: null, dia: '', usos: 0 }))
    this.lista = Object.entries(PROVEDORES)
      .filter(([, p]) => config[p.chave])
      .map(([nome, p]) => ({
        nome,
        p,
        base: bases[nome] ?? p.base,
        chave: config[p.chave],
        modelo: config[p.modelo] || p.padrao,
        ate: 0,
        erro: null,
        dia: '',
        usos: 0
      }))
  }

  async escrever(falta, mensagens = []) {
    const conteudo = JSON.stringify({
      nao_consegui_ler: falta.pedidos.map(p => ({
        documento: p.documento || `${p.quantos} foto(s) que o sistema não reconheceu`,
        campos: p.campos,
        motivo: p.motivo
      })),
      ainda_nao_enviou: falta.naoVieram,
      mensagens_do_motorista: mensagens.map(esconder)
    })
    return (await this.#pedir(REGRAS, conteudo, t => serve(t, falta))) ?? { texto: textoPronto(falta), fonte: 'pronto' }
  }

  // 'documentos', 'cadastro', 'outro' ou null quando nenhuma IA respondeu.
  async classificar(mensagens) {
    const r = await this.#pedir(SEPARAR, JSON.stringify(mensagens.slice(-5).map(esconder)), t =>
      /^\W*(DOCUMENTOS|CADASTRO|OUTRO)\W*$/i.test(t ?? '')
    )
    return r && /documentos|cadastro|outro/i.exec(r.texto)[0].toLowerCase()
  }

  // Resposta a pergunta "e motorista e quer se cadastrar?": 'sim', 'nao' ou null.
  async querCadastro(mensagens) {
    const r = await this.#pedir(PERGUNTA, JSON.stringify(mensagens.slice(-5).map(esconder)), t =>
      /^\W*(SIM|N[AÃ]O|D[UÚ]VIDA)\W*$/i.test(t ?? '')
    )
    return !r || /vida/i.test(r.texto) ? null : /sim/i.test(r.texto) ? 'sim' : 'nao'
  }

  get temIa() {
    return this.lista.length > 0
  }
  // Uma vez da conversa: o que a IA entendeu e a resposta, ou null para usar as regras e os textos prontos.
  async conversar(conteudo, primeiro) {
    const r = await this.#pedir(CONVERSA, conteudo, t => !!lerResposta(t), {
      json: true,
      limite: this.limiteConversa,
      primeiro
    })
    return r && lerResposta(r.texto)
  }

  // Audio em texto: Whisper na Groq, depois OpenAI. So e chamado se a conta ligou. O whisper-1 da OpenAI acaba em 26/02/2027: usa o sucessor.
  get ouve() {
    return this.ouvidos.length > 0
  }
  async ouvir(audio) {
    for (const x of this.ouvidos) {
      if (x.dia !== hoje()) Object.assign(x, { dia: hoje(), usos: 0 })
      if (x.ate > Date.now() || x.usos >= x.limite) continue
      const f = new FormData()
      f.append('file', new Blob([audio], { type: 'audio/ogg' }), 'audio.ogg')
      for (const [k, v] of Object.entries(x.campos)) f.append(k, v)
      f.append(
        'prompt',
        'Conversa em português do Brasil. Cadastro de motorista: CNH, CRLV, ANTT, RENAVAM, placa, chassi, CPF, validade.'
      )
      x.usos++
      try {
        const r = await this.buscar(x.url, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(40_000),
          headers: { Authorization: `Bearer ${x.chave}` },
          body: f
        })
        if (!r.ok) throw await erro(r)
        const t = (await r.json()).text?.trim().slice(0, 2000)
        x.erro = null
        if (t) return t
      } catch (e) {
        const m = e.status ? e.message : 'sem resposta'
        x.ate =
          Date.now() +
          (e.status === 429 ? Math.min(Math.max(e.espera, 60), 3600) : m === 'chave recusada' ? 3600 : 60) * 1000
        if (x.erro !== m) this.avisar(`Áudio na ${x.nome}: ${m}.`)
        x.erro = m
      }
    }
    return null
  }

  async #pedir(sistema, conteudo, valida, { json = false, limite = this.limite, primeiro } = {}) {
    for (const x of [...this.lista].sort((a, b) => (b.nome === primeiro) - (a.nome === primeiro))) {
      if (x.dia !== hoje()) Object.assign(x, { dia: hoje(), usos: 0 })
      if (x.ate > Date.now() || (x.nome === 'Claude' && x.usos >= limite)) continue
      x.usos++
      try {
        const texto = (await x.p.pedir({ ...x, sistema, conteudo, json, buscar: this.buscar }))?.trim()
        x.erro = null
        if (valida(texto)) return { texto, fonte: x.nome }
      } catch (e) {
        const m = e.status ? e.message : 'sem resposta'
        // Chave ou credito nao se resolvem sozinhos: tenta de novo so daqui a uma hora.
        x.ate =
          Date.now() +
          (e.status === 429
            ? Math.min(Math.max(e.espera, 60), 3600)
            : ['chave recusada', 'sem crédito'].includes(m)
              ? 3600
              : 60) *
            1000
        if (x.erro !== m) this.avisar(`Assistente ${x.nome}: ${m}. Uso a próxima opção.`)
        x.erro = m
      }
    }
    return null
  }

  situacao() {
    if (!this.lista.length) return null
    const t = this.lista
      .map(
        x =>
          `${x.nome}: ${x.erro && x.ate > Date.now() ? x.erro : 'pronto'}${x.dia === hoje() && x.usos ? `, ${x.usos} uso(s) hoje` : ''}`
      )
      .join(' · ')
    return {
      nome: 'Assistente de mensagens',
      nivel: this.lista.every(x => x.erro && x.ate > Date.now()) ? 'aviso' : 'ok',
      texto: `${t}. Se falhar, vai a mensagem pronta.${this.ouve ? ` Áudio: ${this.ouvidos.map(x => `${x.nome}${x.erro && x.ate > Date.now() ? ` (${x.erro})` : ''}`).join(', depois ')}.` : ''}`
    }
  }
}
// dados/ia.env vale mais; sem ele, as variaveis de ambiente.
export function lerConfiguracaoIa(arquivo, env = {}) {
  if (!existsSync(arquivo)) return env
  try {
    chmodSync(arquivo, 0o600)
  } catch {}
  return Object.fromEntries(
    readFileSync(arquivo, 'utf8')
      .split(/\r?\n/)
      .map(l => /^([A-Z_]+)=(.*)$/.exec(l.trim())?.slice(1))
      .filter(Boolean)
  )
}
