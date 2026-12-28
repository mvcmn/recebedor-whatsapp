// Copia de seguranca do historico no S3. Leva extracoes, fichas e correcoes; nunca o texto das conversas nem a sessao do WhatsApp.
import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'

const HORA = 36e5,
  DIAS = 30
const diaDe = t => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
const semConversa = e => ({
  ...e,
  itens: e.itens.map(i => ({ ...i, texto: '' })),
  fichas: e.fichas?.map(f => ({ ...f, textos: (f.textos ?? []).filter(t => t.origem !== 'mensagem') })) ?? null
})
export class Copia {
  constructor({ conta, conversas, historico, armazem, nuvem, avisar = () => {} }) {
    Object.assign(this, { conta, conversas, historico, armazem, nuvem, avisar, erro: null, fazendo: null })
    // So as extracoes feitas depois que o S3 foi ligado nesta conta, a menos que a pessoa tenha pedido para enviar as antigas.
    if (nuvem && !conversas.info('copiaDesde'))
      conversas.gravarInfo('copiaDesde', String(Date.parse(armazem.desde) || Date.now()))
  }

  #estado() {
    try {
      return JSON.parse(this.conversas.info('copia')) ?? {}
    } catch {
      return {}
    }
  }
  #chave(nome) {
    return `contas/${this.conta}/historico/${nome}.json.gz`
  }
  #onde(chave) {
    return { bucket: this.nuvem.bucket, regiao: this.nuvem.regiao, chave }
  }

  #conteudo() {
    const desde = this.nuvem.antigos ? 0 : Number(this.conversas.info('copiaDesde')),
      extracoes = this.historico.todas(desde).map(semConversa)
    const usados = new Set(extracoes.flatMap(e => e.itens.map(i => i.arquivo).filter(Boolean)))
    return { extracoes, documentos: this.armazem.documentos.filter(d => usados.has(d.id) && d.nuvem) }
  }

  // Um arquivo por dia, refeito no maximo a cada hora e so se algo mudou. "ultima" e a que serve para recuperar.
  fazer({ agora = Date.now(), jaja = false } = {}) {
    if (!this.nuvem) return Promise.resolve(false)
    return (this.fazendo ??= (async () => {
      await null
      try {
        const e = this.#estado()
        if (!jaja && e.quando && agora - e.quando < HORA) return false
        const c = this.#conteudo(),
          hash = createHash('sha256').update(JSON.stringify(c)).digest('hex')
        if (hash === e.hash || (!c.extracoes.length && !e.quando)) {
          this.erro = null
          return false
        }
        const b = gzipSync(JSON.stringify({ formato: 1, conta: this.conta, criadaEm: agora, ...c })),
          hoje = diaDe(agora)
        await this.nuvem.enviar(this.#chave(hoje), b)
        await this.nuvem.enviar(this.#chave('ultima'), b)
        const dias = [...new Set([...(e.dias ?? []), hoje])].sort(),
          velhos = dias.filter(d => d < diaDe(agora - DIAS * 864e5))
        this.conversas.gravarInfo(
          'copia',
          JSON.stringify({
            quando: agora,
            hash,
            dias: dias.filter(d => !velhos.includes(d)),
            extracoes: c.extracoes.length
          })
        )
        this.armazem.apagarNaNuvem(velhos.map(d => this.#onde(this.#chave(d))))
        this.erro = null
        return true
      } catch (e) {
        if (this.erro !== e.message) this.avisar(`Cópia do histórico: ${e.message}. Tento de novo depois.`)
        this.erro = e.message
        if (jaja) throw e
        return false
      } finally {
        this.fazendo = null
      }
    })())
  }

  // Traz o que falta. Nada do que ja esta aqui e trocado ou apagado.
  async recuperar() {
    if (!this.nuvem) throw new Error('O S3 não está configurado.')
    let j
    try {
      j = JSON.parse(gunzipSync(await this.nuvem.buscar(this.#chave('ultima')), { maxOutputLength: 200 * 1024 * 1024 }))
    } catch (e) {
      // Sem permissao de listar, a AWS responde "sem permissao" tambem quando o arquivo nao existe.
      throw new Error(
        /permissão|não está mais/.test(e.message)
          ? 'Não encontrei cópia desta conta no S3.'
          : `Não consegui recuperar: ${e.message}.`
      )
    }
    if (j.formato !== 1 || !Array.isArray(j.extracoes) || j.conta !== this.conta)
      throw new Error('Esta cópia não é desta conta ou está em outro formato.')
    const aqui = new Set(this.historico.todas(0).map(e => e.quando)),
      novas = j.extracoes.filter(e => !aqui.has(e.quando)).sort((a, b) => a.quando - b.quando)
    this.armazem.readmitir(j.documentos ?? [])
    for (const { id, ...e } of novas) this.historico.criar(e)
    // As recuperadas continuam entrando nas proximas copias.
    const primeira = Math.min(...novas.map(e => e.quando), Number(this.conversas.info('copiaDesde')))
    this.conversas.gravarInfo('copiaDesde', String(primeira))
    return { recuperadas: novas.length, copiaDe: j.criadaEm }
  }

  // "Apagar tudo" apaga as copias tambem.
  apagarTudo() {
    if (!this.nuvem) return
    const { dias = [] } = this.#estado()
    this.armazem.apagarNaNuvem([...dias, 'ultima'].map(d => this.#onde(this.#chave(d))))
    this.conversas.gravarInfo('copia', '{}')
  }

  situacao() {
    if (!this.nuvem) return null
    const e = this.#estado()
    return { ligada: true, quando: e.quando ?? null, extracoes: e.extracoes ?? 0, erro: this.erro }
  }
}
