// A ligacao nao e oficial: quando o WhatsApp muda, ela pode parar. Aqui o programa percebe, tenta se recuperar e avisa.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fetchLatestWaWebVersion } from 'baileys'

const DIA = 864e5,
  prazo = (p, s) => {
    let t
    return Promise.race([
      p,
      new Promise((_, r) => {
        t = setTimeout(() => r(new Error('sem resposta')), s * 1000)
      })
    ]).finally(() => clearTimeout(t))
  }
const maior = (a, b) => {
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  return false
}
const versaoDe = s =>
  /^(\d+)\.(\d+)\.(\d+)$/
    .exec(s ?? '')
    ?.slice(1)
    .map(Number)
const instalada = () =>
  JSON.parse(readFileSync(new URL('../../node_modules/baileys/package.json', import.meta.url), 'utf8')).version
// Uma so para o programa inteiro.
export class Versoes {
  constructor(
    pasta,
    {
      buscarWeb = fetchLatestWaWebVersion,
      buscarNpm = async () =>
        (
          await (
            await fetch('https://registry.npmjs.org/baileys/latest', { signal: AbortSignal.timeout(15000) })
          ).json()
        ).version,
      avisar = () => {}
    } = {}
  ) {
    Object.assign(this, {
      arquivo: join(pasta, 'versao-whatsapp.json'),
      buscarWeb,
      buscarNpm,
      avisar,
      web: null,
      nova: null,
      conferidaEm: null,
      instalada: instalada()
    })
    try {
      const j = JSON.parse(readFileSync(this.arquivo, 'utf8'))
      if (j.biblioteca === this.instalada) this.web = j.web
    } catch {}
  }

  // O WhatsApp recusou a versao (405): pergunta a ele qual e a atual. So aceita uma mais nova do mesmo ramo. True = vale tentar de novo.
  async renovar() {
    if (this.renovando) return this.renovando
    this.renovando = (async () => {
      const r = await prazo(this.buscarWeb({}), 20).catch(() => null),
        v = r?.isLatest && r.version
      if (!v || v[0] !== 2 || v[1] !== 3000 || (this.web && !maior(v, this.web))) return false
      this.web = v
      writeFileSync(this.arquivo, JSON.stringify({ biblioteca: this.instalada, web: v }), { mode: 0o600 })
      this.avisar(`O WhatsApp mudou de versão. Passei a usar a ${v.join('.')}.`)
      return true
    })().finally(() => {
      this.renovando = null
    })
    return this.renovando
  }

  // So avisa. Atualizar sozinho seria perigoso: existem copias maliciosas da biblioteca, e uma versao nova pode quebrar o programa.
  async conferirBiblioteca() {
    try {
      const v = versaoDe(await this.buscarNpm())
      this.conferidaEm = Date.now()
      this.nova = v && maior(v, versaoDe(this.instalada) ?? [0, 0, 0]) ? v.join('.') : null
      if (this.nova)
        this.avisar(`Há uma versão nova da biblioteca do WhatsApp: ${this.nova} (instalada: ${this.instalada}).`)
    } catch {
      /* sem internet: tenta amanha */
    }
  }

  vigiar() {
    this.conferirBiblioteca()
    setInterval(() => this.conferirBiblioteca(), DIA).unref()
  }
}
// Uma por conta: o que aconteceu com as mensagens e os arquivos.
export class Sinais {
  constructor() {
    Object.assign(this, {
      mudouEm: Date.now(),
      ultimaMensagem: null,
      ultimoTeste: null,
      testeOk: null,
      lidas: [],
      ilegiveis: new Map(),
      downloads: []
    })
  }
  #limpar(agora) {
    this.lidas = this.lidas.filter(t => agora - t < DIA)
    for (const [k, t] of this.ilegiveis) if (agora - t >= DIA) this.ilegiveis.delete(k)
  }
  fase() {
    this.mudouEm = Date.now()
  }
  mensagem(id, abriu, agora = Date.now()) {
    if (abriu) {
      this.ultimaMensagem = agora
      this.lidas.push(agora)
      this.ilegiveis.delete(id)
    } else this.ilegiveis.set(id, agora)
    this.#limpar(agora)
  }
  // Arquivo antigo some do servidor do WhatsApp: so os recentes dizem se o download funciona.
  download(ok, quando, agora = Date.now()) {
    if (ok || agora - quando < 7 * DIA) this.downloads = [...this.downloads, ok].slice(-5)
  }
  teste(ok) {
    this.ultimoTeste = Date.now()
    this.testeOk = ok
  }

  resumo(estado, versoes, agora = Date.now(), ...outros) {
    this.#limpar(agora)
    const min = Math.floor((agora - this.mudouEm) / 60000),
      itens = [],
      por = (nome, nivel, texto) => itens.push({ nome, nivel, texto })
    if (estado.fase === 'CONECTADO')
      this.testeOk === false
        ? por('Conexão', 'atencao', 'Conectado, mas o WhatsApp não respondeu ao último teste. Estou tentando de novo.')
        : por('Conexão', 'ok', 'Conectado e respondendo.')
    else if (estado.fase === 'PARADO') por('Conexão', 'parado', estado.erro ?? 'Parado.')
    else if (estado.fase === 'QR' || estado.fase === 'ESPERANDO')
      por('Conexão', 'atencao', 'Falta ler o QR code no celular.')
    else
      por(
        'Conexão',
        min >= 15 ? 'parado' : min >= 2 ? 'atencao' : 'ok',
        min >= 2 ? `Sem conexão há ${min} minutos. Continuo tentando sozinho.` : 'Conectando…'
      )
    const ruins = this.ilegiveis.size,
      total = ruins + this.lidas.length
    por(
      'Mensagens',
      ruins >= 3 && ruins / total > 0.2 ? 'atencao' : 'ok',
      ruins >= 3 && ruins / total > 0.2
        ? `${ruins} de ${total} mensagens das últimas 24 horas não abriram. Se continuar, conecte de novo.`
        : this.ultimaMensagem
          ? 'As mensagens estão abrindo normalmente.'
          : 'Nenhuma mensagem nova desde que o programa ligou.'
    )
    const falhas = this.downloads.slice(-3)
    por(
      'Arquivos',
      falhas.length === 3 && falhas.every(x => !x) ? 'atencao' : 'ok',
      falhas.length === 3 && falhas.every(x => !x)
        ? 'Os três últimos arquivos recentes não baixaram. O WhatsApp pode ter mudado.'
        : this.downloads.length
          ? 'Os arquivos estão baixando.'
          : 'Nenhum arquivo baixado ainda.'
    )
    if (versoes)
      por(
        'Versão',
        versoes.nova ? 'aviso' : 'ok',
        versoes.nova
          ? `Há versão nova da biblioteca (${versoes.nova}; em uso: ${versoes.instalada}). Peça para testar e atualizar.`
          : versoes.conferidaEm
            ? `Biblioteca em dia (${versoes.instalada}).`
            : `Em uso: ${versoes.instalada}. Ainda não consegui conferir se há outra.`
      )
    itens.push(...outros.filter(Boolean))
    const nivel = ['parado', 'atencao', 'aviso', 'ok'].find(n => itens.some(i => i.nivel === n))
    return { nivel, itens, ultimaMensagem: this.ultimaMensagem, ultimoTeste: this.ultimoTeste }
  }
}
