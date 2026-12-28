// Contatos e mensagens no computador (SQLite). O WhatsApp so manda o historico uma vez, ao conectar; por isso ele fica guardado aqui.
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { normalizeMessageContent, proto } from 'baileys'

// So digitos. O WhatsApp as vezes usa o celular do Brasil sem o 9 extra: os dois viram um so.
export function normalizarNumero(n) {
  const d = String(n ?? '').replace(/\D/g, '')
  return /^55\d{2}9\d{8}$/.test(d) ? d.slice(0, 4) + d.slice(5) : d
}

const usuario = j => String(j ?? '').split('@')[0].split(':')[0]
const eLid = j => String(j).endsWith('@lid')
const ePn = j => String(j).endsWith('@s.whatsapp.net')

export function conteudoDe(mensagem) {
  const m = normalizeMessageContent(mensagem) // abre mensagem temporaria e documento com legenda
  if (!m) return null
  const a = m.documentMessage ?? m.imageMessage
  if (a) return { tipo: m.documentMessage ? 'documento' : 'imagem', texto: a.caption ?? '', nome: a.fileName ?? '', tamanho: Number(a.fileLength ?? 0) }
  const texto = m.conversation || m.extendedTextMessage?.text
  return texto ? { tipo: 'mensagem', texto, nome: '', tamanho: 0 } : null
}

export class Conversas {
  constructor(pasta, { dias = 180 } = {}) {
    mkdirSync(pasta, { recursive: true, mode: 0o700 })
    this.dias = dias
    this.db = new DatabaseSync(join(pasta, 'conversas.db'))
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS lids(lid TEXT PRIMARY KEY, contato TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS contatos(id TEXT PRIMARY KEY, numero TEXT, salvo TEXT, perfil TEXT);
      CREATE TABLE IF NOT EXISTS mensagens(contato TEXT NOT NULL, id TEXT NOT NULL, minha INT NOT NULL, quando INT NOT NULL,
        tipo TEXT NOT NULL, texto TEXT, nome TEXT, tamanho INT, bruto BLOB, PRIMARY KEY(contato, id));
      CREATE INDEX IF NOT EXISTS i_quando ON mensagens(contato, quando);
      CREATE TABLE IF NOT EXISTS envios(id INTEGER PRIMARY KEY AUTOINCREMENT, contato TEXT NOT NULL, quando INT NOT NULL);
      CREATE TABLE IF NOT EXISTS auto(contato TEXT PRIMARY KEY, desde INT, estado TEXT, tentativas INT, faltava INT, extracao INT, vence INT, motivo TEXT, audio INT, erros INT, visto INT, atualizado INT);
      CREATE TABLE IF NOT EXISTS auto_lista(contato TEXT PRIMARY KEY, responder INT NOT NULL);
      CREATE TABLE IF NOT EXISTS info(chave TEXT PRIMARY KEY, valor TEXT);`)
    this.q = {}
  }

  sql(t) { return this.q[t] ??= this.db.prepare(t) }
  info(k) { return this.sql('SELECT valor FROM info WHERE chave=?').get(k)?.valor }
  gravarInfo(k, v) { this.sql('INSERT INTO info VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor').run(k, String(v)) }

  emLote(f) {
    this.db.exec('BEGIN')
    try { f(); this.db.exec('COMMIT') } catch (e) { this.db.exec('ROLLBACK'); throw e }
  }

  // Uma pessoa pode aparecer por telefone ou por um codigo (@lid). Quando os dois sao ligados, tudo passa para o telefone.
  ligarLid(lid, pn) {
    if (!eLid(lid) || !ePn(pn)) return
    const de = 'lid:' + usuario(lid), para = normalizarNumero(usuario(pn))
    this.sql('INSERT OR REPLACE INTO lids VALUES(?,?)').run(usuario(lid), para)
    const velho = this.sql('SELECT * FROM contatos WHERE id=?').get(de)
    if (velho) {
      this.gravarContato(para, { numero: usuario(pn), salvo: velho.salvo, perfil: velho.perfil })
      this.sql('DELETE FROM contatos WHERE id=?').run(de)
    }
    this.sql('UPDATE OR IGNORE mensagens SET contato=? WHERE contato=?').run(para, de)
    this.sql('DELETE FROM mensagens WHERE contato=?').run(de)
  }

  // Identificador da pessoa; null para grupo, status e canal.
  idDe(jid, alternativo) {
    if (eLid(jid) && ePn(alternativo)) this.ligarLid(jid, alternativo)
    if (ePn(jid)) return usuario(jid) === '0' ? null : normalizarNumero(usuario(jid))
    if (!eLid(jid)) return null
    return this.sql('SELECT contato FROM lids WHERE lid=?').get(usuario(jid))?.contato ?? 'lid:' + usuario(jid)
  }

  gravarContato(id, { numero = null, salvo = null, perfil = null }) {
    this.sql(`INSERT INTO contatos VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET numero=COALESCE(excluded.numero,numero),
      salvo=COALESCE(excluded.salvo,salvo), perfil=COALESCE(excluded.perfil,perfil)`).run(id, numero, salvo || null, perfil || null)
  }

  receberContato(c) {
    const pn = ePn(c.id) ? c.id : c.phoneNumber
    const lid = eLid(c.id) ? c.id : c.lid
    if (pn && lid) this.ligarLid(lid, pn)
    const id = this.idDe(pn ?? c.id)
    if (id) this.gravarContato(id, { numero: pn ? usuario(pn) : null, salvo: c.name, perfil: c.notify ?? c.verifiedName })
  }

  receberMensagem(msg, agora = Date.now()) {
    const { key } = msg
    if (!key?.id || !msg.message) return false
    const id = this.idDe(key.remoteJid, key.remoteJidAlt)
    const c = id && conteudoDe(msg.message)
    const quando = Number(msg.messageTimestamp ?? 0) * 1000
    if (!c || !quando || quando < agora - this.dias * 864e5) return false
    const numero = [key.remoteJid, key.remoteJidAlt].find(ePn)
    this.gravarContato(id, { numero: numero ? usuario(numero) : null, perfil: key.fromMe ? null : msg.pushName })
    // O original so e guardado quando ha arquivo: e o que permite baixar depois.
    const bruto = c.tipo === 'mensagem' ? null : proto.WebMessageInfo.encode(proto.WebMessageInfo.fromObject({ key, message: msg.message, messageTimestamp: msg.messageTimestamp })).finish()
    this.sql('INSERT OR IGNORE INTO mensagens VALUES(?,?,?,?,?,?,?,?,?)').run(id, key.id, key.fromMe ? 1 : 0, quando, c.tipo, c.texto, c.nome, c.tamanho, bruto)
    return true
  }

  // Quem mandou apagou para todos: sai daqui tambem.
  apagarMensagem(key) {
    const id = this.idDe(key.remoteJid, key.remoteJidAlt)
    if (id) this.sql('DELETE FROM mensagens WHERE contato=? AND id=?').run(id, key.id)
  }

  contatos() {
    return this.sql(`SELECT c.id, COALESCE(c.salvo,c.perfil,'') nome, COALESCE(c.numero,'') numero, COUNT(m.id) total, MAX(m.quando) ultima
      FROM contatos c LEFT JOIN mensagens m ON m.contato=c.id GROUP BY c.id ORDER BY ultima IS NULL, ultima DESC, nome COLLATE NOCASE`).all()
  }

  // Conversa da pessoa com o proprio numero: o telefone nao e o do motorista.
  ehMinha(id) { return id === normalizarNumero(this.info('conta')) }
  numeroDe(id) { return this.ehMinha(id) ? '' : this.sql('SELECT numero FROM contatos WHERE id=?').get(id)?.numero ?? '' }

  jidDe(id) { const n = this.sql('SELECT numero FROM contatos WHERE id=?').get(id)?.numero; return n ? `${n}@s.whatsapp.net` : id.startsWith('lid:') ? `${id.slice(4)}@lid` : `${id}@s.whatsapp.net` }

  resumo() { return this.sql('SELECT (SELECT COUNT(*) FROM contatos) contatos, (SELECT COUNT(*) FROM mensagens) mensagens, (SELECT MIN(quando) FROM mensagens) desde').get() }

  buscar({ contatos, de, ate, tipos, minhas = false }) {
    const dia = (s, soma) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) throw new Error('Data inválida. Use dia/mês/ano, como 22/12/2026'); return new Date(+m[1], +m[2] - 1, +m[3] + soma).getTime() }
    const inicio = dia(de, 0), fim = dia(ate, 1)
    if (fim <= inicio) throw new Error('A data final vem antes da inicial')
    if (!contatos?.length) throw new Error('Escolha pelo menos um contato')
    const st = this.sql('SELECT * FROM mensagens WHERE contato=? AND quando>=? AND quando<? AND minha<=? ORDER BY quando, rowid')
    return contatos.flatMap(c => st.all(String(c), inicio, fim, minhas || this.ehMinha(c) ? 1 : 0)) // em 'mensagens para mim', tudo e enviado por mim
      .filter(m => tipos?.includes(m.tipo))
  }

  original(m) { return proto.WebMessageInfo.decode(m.bruto) }

  // O VACUUM pode renumerar as linhas: marca de novo ate onde o atendimento automatico ja viu.
  compactar() { this.db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE); UPDATE auto SET visto=COALESCE((SELECT MAX(rowid) FROM mensagens m WHERE m.contato=auto.contato),0);') } // tira do disco o que foi apagado
  fechar() { this.db.close() }
  apagarTudo() { this.db.exec(`DELETE FROM mensagens; DELETE FROM contatos; DELETE FROM lids; DELETE FROM envios; DELETE FROM auto; DELETE FROM auto_lista; DELETE FROM info WHERE chave NOT IN ('copiaDesde','copia'); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);`) }
}
