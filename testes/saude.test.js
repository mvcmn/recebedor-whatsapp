import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Conversas } from '../src/whatsapp/conversas.js'
import { Sinais, Versoes } from '../src/whatsapp/saude.js'
import { criarWhatsapp, escutar } from '../src/whatsapp/conexao.js'

const pasta = () => mkdtempSync(join(tmpdir(), 'sau-')),
  dormir = ms => new Promise(r => setTimeout(r, ms))
const nivel = (s, nome) => s.itens.find(i => i.nome === nome).nivel
function montar(respostas, { web = [2, 3000, 2000000000], teste = async () => [{}] } = {}) {
  const p = pasta(),
    estado = { fase: 'INICIANDO' },
    sinais = new Sinais(),
    usadas = [],
    socks = []
  const versoes = new Versoes(p, {
    buscarWeb: async () => ({ version: web, isLatest: !!web }),
    buscarNpm: async () => '99.0.0'
  })
  const criarSocket = cfg => {
    usadas.push(cfg.version?.join('.'))
    const s = {
      ev: new EventEmitter(),
      user: { id: '5512:1@s' },
      onWhatsApp: teste,
      end: e => {
        s.fim = e
        s.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: e } })
      }
    }
    socks.push(s)
    const r = respostas.shift()
    setImmediate(() =>
      s.ev.emit(
        'connection.update',
        r === 'abre'
          ? { connection: 'open' }
          : { connection: 'close', lastDisconnect: { error: { output: { statusCode: r } } } }
      )
    )
    return s
  }
  const w = criarWhatsapp({
    pastaSessao: join(p, 's'),
    conversas: new Conversas(p),
    estado,
    avisar() {},
    sinais,
    versoes,
    criarSocket,
    esperas: { versao: 60_000, teste: 60_000 }
  })
  return { w, estado, sinais, versoes, usadas, socks, p }
}

test('405: busca a versão atual, tenta de novo com ela e guarda para a próxima vez', async t => {
  const k = montar([405, 'abre'])
  t.after(() => k.w.parar())
  await k.w.conectar()
  await dormir(2300)
  assert.equal(k.estado.fase, 'CONECTADO')
  assert.deepEqual(k.usadas, [undefined, '2.3000.2000000000'])
  assert.equal(k.sinais.resumo(k.estado, k.versoes).nivel, 'ok')
  assert.deepEqual(new Versoes(k.p).web, [2, 3000, 2000000000])
})
test('405 que não resolve: para, explica e não fica insistindo', async t => {
  const k = montar([405, 405, 405, 405])
  t.after(() => k.w.parar())
  await k.w.conectar()
  await dormir(4600)
  assert.equal(k.estado.fase, 'PARADO')
  assert.match(k.estado.erro, /recusou a versão/)
  assert.equal(k.usadas.length, 2)
  assert.equal(k.sinais.resumo(k.estado).nivel, 'parado')
})
test('versão estranha ou mais velha não é aceita', async () => {
  for (const web of [null, [3, 1, 1], [2, 2412, 50]]) assert.equal(await montar([], { web }).versoes.renovar(), false)
  const { versoes } = montar([])
  assert.equal(await versoes.renovar(), true)
  assert.equal(await versoes.renovar(), false)
  await versoes.conferirBiblioteca()
  assert.equal(versoes.nova, '99.0.0')
  assert.equal(new Sinais().resumo({ fase: 'CONECTADO' }, versoes).nivel, 'aviso')
})
test('conectado só na aparência: avisa na primeira falha e reconecta na segunda', async t => {
  const k = montar(['abre', 'abre'], {
    teste: async () => {
      throw new Error('x')
    }
  })
  t.after(() => k.w.parar())
  await k.w.conectar()
  await dormir(30)
  assert.equal(await k.w.testar(), false)
  assert.equal(k.sinais.resumo(k.estado).nivel, 'atencao')
  assert.equal(k.socks[0].fim, undefined)
  await k.w.testar()
  assert.ok(k.socks[0].fim)
  await dormir(2300)
  assert.equal(k.estado.fase, 'CONECTADO')
})
test('mensagens que não abrem e arquivos recentes que não baixam geram aviso; os antigos, não', () => {
  const s = new Sinais(),
    on = { fase: 'CONECTADO' },
    ev = new EventEmitter(),
    c = new Conversas(pasta())
  escutar(ev, { conversas: c, estado: {}, avisar() {}, sinais: s })
  const chega = (id, m) =>
    ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        { key: { id, remoteJid: '5512990000000@s.whatsapp.net' }, messageTimestamp: (Date.now() / 1000) | 0, ...m }
      ]
    })
  for (const id of ['a', 'b', 'c']) chega(id, { messageStubType: 2 })
  assert.equal(nivel(s.resumo(on), 'Mensagens'), 'atencao')
  chega('a', { message: { conversation: 'agora abriu' } })
  assert.equal(nivel(s.resumo(on), 'Mensagens'), 'ok')
  for (let i = 0; i < 3; i++) s.download(false, Date.now() - 30 * 864e5)
  assert.equal(nivel(s.resumo(on), 'Arquivos'), 'ok')
  for (let i = 0; i < 3; i++) s.download(false, Date.now())
  assert.equal(nivel(s.resumo(on), 'Arquivos'), 'atencao')
  s.download(true, Date.now())
  assert.equal(nivel(s.resumo(on), 'Arquivos'), 'ok')
  s.mudouEm = Date.now() - 20 * 60000
  assert.equal(s.resumo({ fase: 'DESCONECTADO' }).nivel, 'parado')
})
