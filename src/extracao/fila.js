// Fila das leituras de foto. No maximo `vagas` ao mesmo tempo, por mais gente que use.
// As contas se alternam: quem tem 1 foto nao espera quem tem 60. O que alguem esta esperando passa na frente do que e adiantado.
const PRESO = 10 * 60_000 // leitura travada nao segura a vaga para sempre
export class Fila {
  constructor(vagas = 1) {
    Object.assign(this, {
      vagas: Math.min(4, Math.max(1, Math.trunc(vagas) || 1)),
      ativas: 0,
      espera: [],
      media: 8,
      vez: new Map(),
      n: 0
    })
  }

  // limite em segundos: conta so o tempo lendo, nunca o de espera.
  // Devolve a promessa e a tarefa; marcar tarefa.urgente = true depois tambem vale.
  pedir(f, { limite = 180, conta = '', urgente = true } = {}) {
    const tarefa = { f, limite, conta, urgente }
    const p = new Promise((ok, erro) => {
      Object.assign(tarefa, { ok, erro })
    })
    this.espera.push(tarefa)
    this.#andar()
    return Object.assign(p, { tarefa })
  }

  #proxima() {
    const nota = t => [t.urgente ? 0 : 1, this.vez.get(t.conta) ?? 0]
    const t = this.espera.reduce((m, x) => {
      const [a, b] = nota(x),
        [c, d] = nota(m)
      return a < c || (a === c && b < d) ? x : m
    })
    this.espera.splice(this.espera.indexOf(t), 1)
    this.vez.set(t.conta, ++this.n)
    return t
  }

  #andar() {
    while (this.ativas < this.vagas && this.espera.length) this.#fazer(this.#proxima())
  }

  #fazer({ f, limite, ok, erro }) {
    this.ativas++
    const inicio = Date.now()
    let solta = false
    // Quem pediu desiste no limite, mas a vaga so abre quando o trabalho para mesmo.
    const soltar = () => {
      if (solta) return
      solta = true
      clearTimeout(aviso)
      clearTimeout(preso)
      this.ativas--
      this.#andar()
    }
    const aviso = setTimeout(() => erro(new Error('demorou demais')), limite * 1000),
      preso = setTimeout(soltar, PRESO)
    preso.unref()
    Promise.resolve()
      .then(f)
      .then(
        r => {
          this.media = this.media * 0.8 + ((Date.now() - inicio) / 1000) * 0.2
          soltar()
          ok(r)
        },
        e => {
          soltar()
          erro(e)
        }
      )
  }

  // Previsao para quem tem `meus` documentos por ler, sabendo quantos faltam para cada uma das outras contas.
  previsao(meus, outros) {
    return Math.ceil(
      (this.media * (meus + outros.reduce((t, n) => t + Math.min(n, meus), 0))) /
        Math.min(this.vagas, meus + outros.length)
    )
  }
}
