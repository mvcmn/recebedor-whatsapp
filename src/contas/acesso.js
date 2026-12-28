// Entrada para testar em servidor, sem o Portal: contas definidas na variavel CONTAS_TESTE. O envio de fichas fica desligado.
import { createHash, timingSafeEqual } from 'node:crypto'

const sha = s => createHash('sha256').update(s).digest()
// "ana@empresa.com:senha;bia@empresa.com:outra"
export function lerContasTeste(texto) {
  const contas = new Map()
  for (const p of (texto ?? '')
    .split(/[;\n]/)
    .map(x => x.trim())
    .filter(Boolean)) {
    const i = p.indexOf(':'),
      email = p.slice(0, i).trim().toLowerCase(),
      senha = p.slice(i + 1).trim()
    if (i < 1 || !/^\S+@\S+$/.test(email))
      throw new Error('CONTAS_TESTE: use email:senha, separando as contas com ponto e vírgula.')
    if (senha.length < 12) throw new Error(`CONTAS_TESTE: a senha de ${email} precisa ter pelo menos 12 caracteres.`)
    contas.set(email, sha(senha))
  }
  return contas.size ? contas : null
}
// Mesma forma da classe Portal, para o resto do programa nao saber a diferenca.
export class EntradaTeste {
  constructor(contas) {
    Object.assign(this, { contas, token: null, usuario: null, id: null, admin: false, teste: true })
  }
  async entrar(email, senha) {
    const e = email.trim().toLowerCase(),
      certa = this.contas.get(e),
      ok = timingSafeEqual(sha(senha), certa ?? sha('')) && !!certa
    if (!ok) throw new Error('E-mail ou senha errados.')
    // O numero sai do e-mail: mudar a ordem da lista nao entrega a pasta de uma pessoa para outra.
    Object.assign(this, { token: 'teste', usuario: e, admin: true, id: 1_000_000_000 + sha(e).readUInt32BE(0) })
  }
  async aindaVale() {
    return true
  }
  async sair() {
    this.token = null
  }
  async enviarMotorista() {
    throw new Error('Este é um teste, sem ligação com o Portal. Use "Baixar planilha".')
  }
  async enviar() {
    return this.enviarMotorista()
  }
}
// Segura quem tenta adivinhar senha: por endereco e por e-mail.
export class Freio {
  constructor({ maximo = 6, janela = 15 * 60_000 } = {}) {
    Object.assign(this, { maximo, janela, erros: new Map() })
  }
  #lista(k, agora) {
    const l = (this.erros.get(k) ?? []).filter(t => agora - t < this.janela)
    if (l.length) this.erros.set(k, l)
    else this.erros.delete(k)
    return l
  }
  conferir(chaves, agora = Date.now()) {
    if (this.erros.size > 5000) for (const k of [...this.erros.keys()]) this.#lista(k, agora)
    if (chaves.some(k => this.#lista(k, agora).length >= this.maximo))
      throw Object.assign(new Error('Muitas tentativas. Espere 15 minutos.'), { codigo: 429 })
  }
  errou(chaves, agora = Date.now()) {
    for (const k of chaves) this.erros.set(k, [...this.#lista(k, agora), agora])
  }
  acertou(chaves) {
    for (const k of chaves) this.erros.delete(k)
  }
}
