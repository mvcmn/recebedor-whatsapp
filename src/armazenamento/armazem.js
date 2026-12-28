// Arquivos extraidos: no disco e, se configurado, no S3. Com S3, o disco vira so uma copia rapida dos mais recentes.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const LIMITE_BYTES = 10 * 1024 * 1024 // o mesmo limite do Portal
// Tipo pelo conteudo, nunca pelo nome que a pessoa mandou.
export function tipoDoConteudo(b) {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' }
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' }
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { ext: 'png', mime: 'image/png' }
  // Word: e um zip, e o nome do arquivo interno aparece no indice
  if (b.subarray(0, 4).toString('latin1') === 'PK\x03\x04' && b.includes('word/document.xml'))
    return { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
  return null
}
const hashDe = b => createHash('sha256').update(b).digest('hex')
export class Armazem {
  constructor(pasta, { nuvem = null, conta = '0', avisar = () => {} } = {}) {
    Object.assign(this, { nuvem, conta, avisar, erroNuvem: null, enviando: null })
    this.pasta = join(pasta, 'arquivos')
    this.indice = join(pasta, 'indice.json')
    mkdirSync(this.pasta, { recursive: true, mode: 0o700 })
    const j = existsSync(this.indice) ? JSON.parse(readFileSync(this.indice, 'utf8')) : {}
    this.documentos = j.documentos ?? []
    this.aApagar = j.aApagar ?? [] // sairam daqui, mas o S3 ainda nao confirmou
    // Quem ja estava no computador antes do S3 so vai para la se a pessoa pediu.
    if (nuvem) {
      this.desde = j.desde ?? new Date().toISOString()
      this.salvar()
      this.sincronizar()
    } else this.desde = j.desde
  }

  salvar() {
    const tmp = this.indice + '.tmp' // grava ao lado e troca: queda de energia nao corrompe o indice
    writeFileSync(
      tmp,
      JSON.stringify({ documentos: this.documentos, aApagar: this.aApagar, desde: this.desde }, null, 2),
      { mode: 0o600 }
    )
    renameSync(tmp, this.indice)
  }

  guardar(conteudo, origem = {}) {
    if (conteudo.length > LIMITE_BYTES) throw new Error('maior que 10 MB')
    const tipo = tipoDoConteudo(conteudo)
    if (!tipo) throw new Error('tipo não aceito (só PDF, Word .docx, JPG e PNG)')
    const hash = hashDe(conteudo)
    const igual = this.documentos.find(d => d.hash === hash)
    if (igual) return igual
    const d = {
      id: randomUUID(),
      ...tipo,
      hash,
      tamanho: conteudo.length,
      guardadoEm: new Date().toISOString(),
      ...origem
    }
    writeFileSync(this.caminho(d), conteudo, { mode: 0o600 })
    this.documentos.push(d)
    this.salvar()
    this.sincronizar()
    return d
  }

  caminho(d) {
    return join(this.pasta, `${d.id}.${d.ext}`)
  }
  deMensagem(contato, quando) {
    return this.documentos.find(d => d.contato === contato && d.quando === quando)
  }
  obter(id) {
    return this.documentos.find(d => d.id === id)
  }

  // Do disco; se nao estiver mais aqui, do S3 (e volta a ficar no disco por um tempo).
  async conteudo(d) {
    const c = this.caminho(d)
    if (existsSync(c)) {
      const agora = new Date()
      try {
        utimesSync(c, agora, agora)
      } catch {}
      return readFileSync(c)
    }
    if (!d.nuvem) throw new Error('o arquivo não está mais no computador')
    if (!this.nuvem) throw new Error('o arquivo está no S3, e o S3 não está configurado')
    const b = await this.nuvem.buscar(d.nuvem.chave, d.nuvem)
    if (hashDe(b) !== d.hash) throw new Error('o arquivo voltou diferente do S3')
    if (this.obter(d.id)) {
      writeFileSync(c, b, { mode: 0o600 })
      this.#enxugar(d)
    }
    return b
  }

  #pendentes() {
    return this.nuvem ? this.documentos.filter(d => !d.nuvem && (this.nuvem.antigos || d.guardadoEm >= this.desde)) : []
  }

  // Envia um por vez e termina de apagar o que ficou para tras. Sem internet, tenta de novo depois.
  sincronizar() {
    if (!this.nuvem || this.enviando) return this.enviando
    this.enviando = (async () => {
      await null // sem isto, uma volta sem trabalho terminaria antes de `enviando` ser marcado, e travaria
      try {
        for (let d; (d = this.#pendentes()[0]); ) {
          const chave = `contas/${this.conta}/${d.id}.${d.ext}`,
            local = { bucket: this.nuvem.bucket, regiao: this.nuvem.regiao, chave }
          await this.nuvem.enviar(chave, readFileSync(this.caminho(d)))
          if (this.obter(d.id)) d.nuvem = local
          else this.aApagar.push(local) // apagado enquanto subia
          this.salvar()
        }
        while (this.aApagar.length) {
          await this.nuvem.apagar(this.aApagar[0].chave, this.aApagar[0])
          this.aApagar.shift()
          this.salvar()
        }
        this.#enxugar()
        this.erroNuvem = null
      } catch (e) {
        if (this.erroNuvem !== e.message) this.avisar(`S3: ${e.message}. Os documentos continuam no computador.`)
        this.erroNuvem = e.message
      } finally {
        this.enviando = null
      }
    })()
    return this.enviando
  }

  // So sai do disco o que o S3 ja confirmou, comecando pelos menos usados.
  #enxugar(menos) {
    const l = this.documentos
      .filter(d => d.nuvem && existsSync(this.caminho(d)))
      .map(d => ({ d, usado: statSync(this.caminho(d)).mtimeMs }))
      .sort((a, b) => a.usado - b.usado)
    let total = l.reduce((t, x) => t + x.d.tamanho, 0)
    for (const { d } of l) {
      if (total <= this.nuvem.cacheMB * 1024 * 1024) break
      if (d === menos) continue
      rmSync(this.caminho(d), { force: true })
      total -= d.tamanho
    }
  }

  apagarNaNuvem(lista) {
    if (!lista.length) return
    this.aApagar.push(...lista)
    this.salvar()
    this.sincronizar()
  }

  // Volta a conhecer documentos que estao no S3 (depois de recuperar uma copia).
  readmitir(documentos) {
    const EXT = /^(pdf|jpg|png|docx)$/,
      ID = /^[0-9a-f-]{36}$/ // o id vira nome de arquivo no disco
    this.documentos.push(
      ...documentos.filter(d => ID.test(d.id) && EXT.test(d.ext) && d.nuvem?.chave && !this.obter(d.id))
    )
    this.salvar()
  }

  situacao() {
    if (!this.nuvem) return null
    const faltam = this.#pendentes().length,
      la = this.documentos.filter(d => d.nuvem).length
    if (this.erroNuvem)
      return {
        nome: 'Nuvem (S3)',
        nivel: 'atencao',
        texto: `Não consegui usar o S3: ${this.erroNuvem}. ${faltam} documento(s) só no computador. Tento de novo a cada 5 minutos.`
      }
    return {
      nome: 'Nuvem (S3)',
      nivel: 'ok',
      texto: faltam ? `Enviando: faltam ${faltam}.` : `${la} documento(s) guardado(s) no S3.`
    }
  }

  #tirar(d) {
    rmSync(this.caminho(d), { force: true })
    if (d.nuvem) this.aApagar.push(d.nuvem)
  }
  apagar(id) {
    const d = this.obter(id)
    if (!d) return
    this.#tirar(d)
    this.documentos = this.documentos.filter(x => x !== d)
    this.salvar()
    this.sincronizar()
  }

  apagarTudo() {
    this.documentos.forEach(d => this.#tirar(d))
    this.documentos = []
    this.salvar()
    this.sincronizar()
  }
}
