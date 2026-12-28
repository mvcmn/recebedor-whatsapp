// Unico lugar que manda mensagem: pelo clique de uma pessoa ou pelo atendimento automatico, quando ligado. So para quem ja escreveu para este numero, e com limites.
import { randomBytes } from 'node:crypto'

const DIA = 864e5
export const LIMITES = {
  intervalo: 20_000,
  porContato: 5,
  porContatoAuto: 60,
  porContatoChat: 200,
  porConta: 100,
  porContaAuto: 600
}
export class Envio {
  constructor({ conversas, whatsapp }) {
    Object.assign(this, { conversas, whatsapp })
    this.proprias = new Set() // ids do que este programa enviou: nao confundir com a equipe escrevendo no celular
  }
  #desde(t, contato) {
    return contato
      ? this.conversas
          .sql('SELECT COUNT(*) n, MAX(quando) ultimo FROM envios WHERE quando>? AND contato=?')
          .get(t, contato)
      : this.conversas.sql('SELECT COUNT(*) n FROM envios WHERE quando>?').get(t)
  }

  // O que ele escreveu nos ultimos dias, para a resposta combinar com a conversa.
  recentes(contato, agora = Date.now()) {
    return this.conversas
      .sql(
        "SELECT texto FROM mensagens WHERE contato=? AND minha=0 AND tipo='mensagem' AND quando>? ORDER BY quando DESC, rowid DESC LIMIT 3"
      )
      .all(contato, agora - 3 * DIA)
      .map(m => m.texto)
      .reverse()
  }

  situacao(contato, agora = Date.now()) {
    const { n, ultimo } = this.#desde(agora - 7 * DIA, contato)
    return { vezes: n, ultimo }
  }

  // "digitando..." enquanto a resposta e preparada. Se falhar, nao faz falta.
  digitando(contato) {
    try {
      Promise.resolve(this.whatsapp.digitando?.(this.conversas.jidDe(contato))).catch(() => {})
    } catch {}
  }

  async mandar(contato, texto, { auto = false, chat = false, agora = Date.now() } = {}) {
    const t = String(texto ?? '').trim(),
      c = this.conversas
    if (!t) throw new Error('Escreva a mensagem.')
    if (t.length > 3000) throw new Error('A mensagem está grande demais.')
    if (!c.ehMinha(contato) && !c.sql('SELECT 1 FROM mensagens WHERE contato=? AND minha=0 LIMIT 1').get(contato))
      throw new Error(
        'Este contato nunca escreveu para este número. Para não arriscar bloqueio, só respondo quem já escreveu.'
      )
    const dele = this.#desde(agora - DIA, contato)
    const limite = chat ? LIMITES.porContatoChat : auto ? LIMITES.porContatoAuto : LIMITES.porContato,
      parar = m => {
        throw Object.assign(new Error(m), { limite: true })
      }
    if (!auto && !chat && dele.ultimo && agora - dele.ultimo < LIMITES.intervalo)
      throw new Error('Acabei de enviar uma mensagem para este contato. Espere alguns segundos.')
    if (dele.n >= limite) parar(`Este contato já recebeu ${dele.n} mensagens hoje. Melhor falar com ele pelo celular.`)
    const teto = auto || chat ? LIMITES.porContaAuto : LIMITES.porConta
    if (this.#desde(agora - DIA).n >= teto)
      parar(`Este número já enviou ${teto} mensagens em 24 horas. Parei para não arriscar bloqueio.`)
    // Anota antes de enviar: dois cliques seguidos nao viram duas mensagens.
    const { lastInsertRowid: id } = c.sql('INSERT INTO envios(contato, quando) VALUES(?,?)').run(contato, agora)
    try {
      const mid = `3EB0${randomBytes(9).toString('hex').toUpperCase()}`
      this.proprias.add(mid)
      if (this.proprias.size > 500) this.proprias.delete(this.proprias.values().next().value)
      await this.whatsapp.enviar(c.jidDe(contato), t, mid)
    } catch (e) {
      if (!e.talvez) c.sql('DELETE FROM envios WHERE id=?').run(id)
      throw e
    }
    c.sql('DELETE FROM envios WHERE quando<?').run(agora - 30 * DIA)
    return this.situacao(contato)
  }
}
