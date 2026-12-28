// Guarda os documentos num bucket S3 privado. Assinatura SigV4 feita aqui, sem biblioteca.
import { createHash, createHmac } from 'node:crypto'
import { chmodSync, existsSync, readFileSync } from 'node:fs'

const sha = b => createHash('sha256').update(b),
  hmac = (k, s) => createHmac('sha256', k).update(s).digest()
const VAZIO = sha('').digest('hex')
export function assinar({ metodo, url, cabecalhos, corpoHash, regiao, id, segredo, agora = new Date() }) {
  const u = new URL(url),
    data = agora.toISOString().replace(/[-:]|\.\d{3}/g, ''),
    dia = data.slice(0, 8)
  const h = Object.fromEntries(
    Object.entries({ ...cabecalhos, host: u.host, 'x-amz-content-sha256': corpoHash, 'x-amz-date': data }).map(
      ([k, v]) => [k.toLowerCase(), String(v).trim()]
    )
  )
  const nomes = Object.keys(h).sort(),
    escopo = `${dia}/${regiao}/s3/aws4_request`
  const pedido = [
    metodo,
    u.pathname,
    u.searchParams.toString(),
    ...nomes.map(n => `${n}:${h[n]}`),
    '',
    nomes.join(';'),
    corpoHash
  ].join('\n')
  const texto = ['AWS4-HMAC-SHA256', data, escopo, sha(pedido).digest('hex')].join('\n')
  const chave = [regiao, 's3', 'aws4_request'].reduce(hmac, hmac(`AWS4${segredo}`, dia))
  const { host, ...enviar } = h
  return {
    ...enviar,
    authorization: `AWS4-HMAC-SHA256 Credential=${id}/${escopo},SignedHeaders=${nomes.join(';')},Signature=${createHmac('sha256', chave).update(texto).digest('hex')}`
  }
}
const ERROS = {
  AccessDenied: 'a chave não tem permissão neste bucket',
  InvalidAccessKeyId: 'a Access Key não existe',
  SignatureDoesNotMatch: 'a Secret Key está errada',
  NoSuchBucket: 'o bucket não existe',
  PermanentRedirect: 'a região está errada',
  AuthorizationHeaderMalformed: 'a região está errada',
  RequestTimeTooSkewed: 'o relógio do computador está errado',
  NoSuchKey: 'o documento não está mais no bucket'
}
export class Nuvem {
  constructor({ bucket, regiao, id, segredo, endereco, antigos = false, cacheMB = 200 }) {
    if (
      !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket ?? '') ||
      !/^[a-z]{2}(-[a-z]+)+-\d$/.test(regiao ?? '') ||
      !id ||
      !segredo
    )
      throw new Error('A configuração do S3 está incompleta. Rode "bash configurar-s3.sh" de novo.')
    Object.assign(this, { bucket, regiao, endereco, antigos, cacheMB })
    Object.defineProperties(this, { id: { value: id }, segredo: { value: segredo } }) // fora de qualquer console.log ou JSON
  }

  async #pedir(metodo, chave, corpo, local = this) {
    const url = `${this.endereco ?? `https://${local.bucket}.s3.${local.regiao}.amazonaws.com`}/${chave}`,
      corpoHash = corpo ? sha(corpo).digest('hex') : VAZIO
    const cabecalhos = corpo ? { 'x-amz-checksum-sha256': sha(corpo).digest('base64') } : {} // o S3 recusa se chegar diferente
    let r
    try {
      r = await fetch(url, {
        method: metodo,
        body: corpo,
        redirect: 'error',
        signal: AbortSignal.timeout(60_000),
        headers: assinar({
          metodo,
          url,
          cabecalhos,
          corpoHash,
          regiao: local.regiao,
          id: this.id,
          segredo: this.segredo
        })
      })
    } catch {
      throw new Error('sem resposta do S3')
    }
    if (r.ok) return metodo === 'GET' ? Buffer.from(await r.arrayBuffer()) : void (await r.arrayBuffer())
    const codigo = /<Code>(\w+)<\/Code>/.exec(await r.text())?.[1]
    throw new Error(ERROS[codigo] ?? `o S3 respondeu ${codigo ?? r.status}`)
  }
  enviar(chave, corpo) {
    return this.#pedir('PUT', chave, corpo)
  }
  buscar(chave, local) {
    return this.#pedir('GET', chave, null, local)
  }
  apagar(chave, local) {
    return this.#pedir('DELETE', chave, null, local)
  }

  async testar() {
    const chave = `teste/${Date.now()}.txt`,
      corpo = Buffer.from('teste do recebedor')
    await this.enviar(chave, corpo)
    if (!(await this.buscar(chave)).equals(corpo)) throw new Error('o arquivo de teste voltou diferente')
    await this.apagar(chave)
  }
}
// O arquivo vale mais; sem ele, as variaveis de ambiente (servidor).
export function lerConfiguracao(arquivo, env = {}) {
  if (!existsSync(arquivo)) return env.S3_BUCKET ? montar(env) : null
  try {
    chmodSync(arquivo, 0o600)
  } catch {}
  const c = Object.fromEntries(
    readFileSync(arquivo, 'utf8')
      .split(/\r?\n/)
      .map(l => /^(S3_\w+)=(.*)$/.exec(l.trim())?.slice(1))
      .filter(Boolean)
  )
  return montar(c)
}
function montar(c) {
  return new Nuvem({
    bucket: c.S3_BUCKET,
    regiao: c.S3_REGIAO,
    id: c.S3_ACCESS_KEY_ID,
    segredo: c.S3_SECRET_ACCESS_KEY,
    antigos: c.S3_ANTIGOS === '1',
    cacheMB: Number(c.S3_CACHE_MB) || 200
  })
}
