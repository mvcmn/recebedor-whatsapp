// Uma ligacao de WhatsApp por conta do Portal. Cada conta tem pasta, conversas, arquivos e extracao proprios.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Armazem } from '../armazenamento/armazem.js'
import { Copia } from '../armazenamento/copia.js'
import { Robo } from '../atendimento/robo.js'
import { Extracao } from '../extracao/extracao.js'
import { Fila } from '../extracao/fila.js'
import { Assistente } from '../ia/assistente.js'
import { Conversas } from '../whatsapp/conversas.js'
import { Envio } from '../whatsapp/envio.js'
import { Sinais } from '../whatsapp/saude.js'

const ANTIGOS = ['sessao', 'conversas.db', 'conversas.db-wal', 'conversas.db-shm', 'arquivos', 'indice.json']
const CONFERIR_A_CADA = 60_000 // pergunta ao Portal se a conta ainda e admin
const SEM_USO = 8 * 3600_000 // o mesmo prazo da sessao do Portal
export class Contas {
  constructor(
    pasta,
    {
      criarWhatsapp,
      lerDocumento,
      criarPortal,
      versoes = null,
      nuvem = null,
      assistente = new Assistente(),
      tempos = null,
      dias = 180,
      vagas = 1,
      avisar = () => {},
      ligar = true
    }
  ) {
    Object.assign(this, {
      pasta,
      criarWhatsapp,
      lerDocumento,
      criarPortal,
      versoes,
      nuvem,
      assistente,
      tempos,
      dias,
      avisar,
      ligar,
      abertas: new Map(),
      sessoes: new Map(),
      fila: new Fila(vagas)
    })
    this.raiz = join(pasta, 'contas')
    mkdirSync(this.raiz, { recursive: true, mode: 0o700 })
  }

  // O id vem do Portal e vira nome de pasta: so numero.
  #pastaDe(id) {
    if (!/^[1-9]\d{0,9}$/.test(String(id))) throw new Error('O Portal devolveu uma conta inválida.')
    return join(this.raiz, String(id))
  }

  abrir(id) {
    const chave = String(id),
      pasta = this.#pastaDe(id)
    if (this.abertas.has(chave)) return this.abertas.get(chave)
    const estado = { fase: 'INICIANDO', qr: null, erro: null, conta: null, historico: null, avisos: [] }
    const avisar = texto => {
      estado.avisos = [...estado.avisos, { quando: new Date().toISOString(), texto }].slice(-50)
      this.avisar(`[conta ${chave}] ${texto}`)
    }
    const conversas = new Conversas(pasta, { dias: this.dias }),
      armazem = new Armazem(pasta, { nuvem: this.nuvem, conta: chave, avisar })
    const sinais = new Sinais()
    const ctx = { sinais, id: chave, estado, conversas, armazem, vistoEm: Date.now() }
    ctx.whatsapp = this.criarWhatsapp({
      pastaSessao: join(pasta, 'sessao'),
      conversas,
      estado,
      avisar,
      sinais,
      versoes: this.versoes,
      aoChegar: m => ctx.robo.chegou(m),
      temAlguem: () => Date.now() - ctx.vistoEm < 60_000
    })
    ctx.envio = new Envio({ conversas, whatsapp: ctx.whatsapp })
    ctx.extracao = new Extracao({
      conversas,
      armazem,
      baixar: ctx.whatsapp.baixar,
      sinais,
      conta: chave,
      lerDocumento: this.lerDocumento,
      fila: this.fila
    })
    const extrair = {
      conversas,
      armazem,
      baixar: ctx.whatsapp.baixar,
      sinais,
      conta: chave,
      lerDocumento: this.lerDocumento,
      fila: this.fila
    }
    ctx.robo = new Robo({
      conversas,
      armazem,
      envio: ctx.envio,
      estado,
      assistente: this.assistente,
      extracao: ctx.extracao,
      baixar: ctx.whatsapp.baixar,
      criarExtracao: () => new Extracao({ ...extrair, solta: true }),
      avisar,
      ...(this.tempos && { tempos: this.tempos })
    })
    ctx.copia = new Copia({
      conta: chave,
      conversas,
      historico: ctx.extracao.historico,
      armazem,
      nuvem: this.nuvem,
      avisar
    })
    this.abertas.set(chave, ctx)
    ctx.copia.fazer()
    this.#conectar(ctx)
    return ctx
  }

  #conectar(ctx) {
    if (!this.ligar) return
    ctx.estado.fase = 'INICIANDO'
    Promise.resolve(ctx.whatsapp.conectar()).catch(e => {
      Object.assign(ctx.estado, { fase: 'PARADO', erro: e.message })
      this.avisar(e.message)
    })
  }

  // Alguem esta com a tela aberta: volta a pedir o QR se ele tinha parado por falta de gente.
  visto(ctx) {
    ctx.vistoEm = Date.now()
    if (ctx.estado.fase === 'ESPERANDO') this.#conectar(ctx)
  }

  sincronizar() {
    for (const c of this.abertas.values()) Promise.resolve(c.armazem.sincronizar()).then(() => c.copia.fazer())
  }

  // Ao ligar o programa, volta sozinho quem ja tinha lido o QR.
  retomar() {
    for (const id of readdirSync(this.raiz))
      if (/^[1-9]\d*$/.test(id) && registrada(join(this.raiz, id, 'sessao'))) this.abrir(id)
  }

  async entrar(email, senha) {
    const portal = this.criarPortal()
    await portal.entrar(email, senha)
    if (!portal.admin) {
      await portal.sair()
      throw new Error('Só contas de administrador do Portal podem usar esta tela.')
    }
    const ctx = this.abrir(portal.id),
      sid = randomBytes(32).toString('hex')
    for (const [k, s] of this.sessoes) if (Date.now() - s.usadaEm > SEM_USO) this.sessoes.delete(k)
    this.sessoes.set(sid, { portal, ctx, conferidaEm: Date.now(), usadaEm: Date.now() })
    return sid
  }

  // uso=false: a tela perguntando o estado sozinha nao renova o prazo.
  async sessao(sid, uso = true) {
    const s = this.sessoes.get(sid)
    if (!s) return null
    if (!s.portal.token || Date.now() - s.usadaEm > SEM_USO) {
      this.sessoes.delete(sid)
      return null
    }
    if (uso) s.usadaEm = Date.now()
    if (Date.now() - s.conferidaEm > CONFERIR_A_CADA) {
      if (!(await s.portal.aindaVale())) {
        this.sessoes.delete(sid)
        return null
      }
      s.conferidaEm = Date.now()
    }
    return s
  }

  async sair(sid) {
    const s = this.sessoes.get(sid)
    this.sessoes.delete(sid)
    await s?.portal.sair()
  }

  // O que mostrar para quem esta esperando a leitura.
  andamento(ctx) {
    const l = ctx.extracao.leitura
    if (!l) return null
    const outros = [...this.abertas.values()]
      .filter(c => c !== ctx && c.extracao.leitura?.porLer)
      .map(c => c.extracao.leitura.porLer)
    return {
      total: l.total,
      feitos: l.feitos,
      outros: l.porLer ? outros.length : 0,
      segundos: l.porLer ? this.fila.previsao(l.porLer, outros) : 0
    }
  }

  // Versao antiga (uma ligacao so): os dados ficavam soltos em dados/. So passam para uma conta se a pessoa disser que sao dela.
  temAntiga() {
    return existsSync(join(this.pasta, 'conversas.db'))
  }

  async assumirAntiga(ctx) {
    if (!this.temAntiga()) throw new Error('A conexão anterior já foi usada.')
    if (ctx.extracao.rodando) throw new Error('Espere a extração terminar.')
    if (ctx.estado.fase === 'CONECTADO' || ctx.conversas.resumo().contatos)
      throw new Error('Esta conta já tem um WhatsApp conectado.')
    await ctx.whatsapp.parar()
    await ctx.armazem.sincronizar()
    await ctx.copia.fazendo
    ctx.robo.parar()
    ctx.conversas.fechar()
    this.abertas.delete(ctx.id)
    const destino = this.#pastaDe(ctx.id)
    rmSync(destino, { recursive: true, force: true }) // so tinha um QR nunca lido
    mkdirSync(destino, { recursive: true, mode: 0o700 })
    for (const n of ANTIGOS) if (existsSync(join(this.pasta, n))) renameSync(join(this.pasta, n), join(destino, n))
    const novo = this.abrir(ctx.id)
    for (const s of this.sessoes.values()) if (s.ctx === ctx) s.ctx = novo
  }
}
function registrada(sessao) {
  try {
    return !!JSON.parse(readFileSync(join(sessao, 'creds.json'), 'utf8')).me
  } catch {
    return false
  }
}
