// Extracoes ja feitas e textos ja lidos. Fica no mesmo banco das conversas da conta.
export class Historico {
  constructor(db) {
    this.db = db
    db.exec(`CREATE TABLE IF NOT EXISTS historico (id INTEGER PRIMARY KEY AUTOINCREMENT, quando INTEGER NOT NULL, resumo TEXT NOT NULL, dados TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS leituras (hash TEXT PRIMARY KEY, versao INTEGER NOT NULL, paginas TEXT NOT NULL);`)
  }

  #resumo(e) {
    return JSON.stringify({
      contatos: e.contatos.map(c => c.nome),
      de: e.de,
      ate: e.ate,
      itens: e.itens.length,
      fichas: (e.fichas ?? []).map(f => ({ titulo: f.titulo, enviada: !!f.enviada }))
    })
  }
  criar(e) {
    return Number(
      this.db
        .prepare('INSERT INTO historico (quando, resumo, dados) VALUES (?, ?, ?)')
        .run(e.quando, this.#resumo(e), JSON.stringify(e)).lastInsertRowid
    )
  }
  gravar(id, e) {
    this.db
      .prepare('UPDATE historico SET resumo = ?, dados = ? WHERE id = ?')
      .run(this.#resumo(e), JSON.stringify(e), id)
  }
  listar() {
    return this.db
      .prepare('SELECT id, quando, resumo FROM historico ORDER BY id DESC LIMIT 300')
      .all()
      .map(({ id, quando, resumo }) => ({ id, quando, ...JSON.parse(resumo) }))
  }
  obter(id) {
    const r = this.db.prepare('SELECT dados FROM historico WHERE id = ?').get(Number(id))
    return r ? JSON.parse(r.dados) : null
  }
  todas(desde) {
    return this.db
      .prepare('SELECT id, dados FROM historico WHERE quando >= ? ORDER BY id')
      .all(desde)
      .map(r => ({ id: r.id, ...JSON.parse(r.dados) }))
  }
  apagar(id) {
    this.db.prepare('DELETE FROM historico WHERE id = ?').run(Number(id))
  }
  antigas(antesDe) {
    return this.db
      .prepare('SELECT id FROM historico WHERE quando < ?')
      .all(antesDe)
      .map(r => r.id)
  }
  arquivosEmUso() {
    return new Set(
      this.db
        .prepare('SELECT dados FROM historico')
        .all()
        .flatMap(r =>
          JSON.parse(r.dados)
            .itens.map(i => i.arquivo)
            .filter(Boolean)
        )
    )
  }

  leitura(hash, versao) {
    const r = this.db.prepare('SELECT paginas FROM leituras WHERE hash = ? AND versao = ?').get(hash, versao)
    return r ? JSON.parse(r.paginas) : null
  }
  guardarLeitura(hash, versao, paginas) {
    this.db.prepare('INSERT OR REPLACE INTO leituras VALUES (?, ?, ?)').run(hash, versao, JSON.stringify(paginas))
  }
  esquecerLeitura(hash) {
    this.db.prepare('DELETE FROM leituras WHERE hash = ?').run(hash)
  }
  apagarTudo() {
    this.db.exec('DELETE FROM historico; DELETE FROM leituras;')
  }
}
