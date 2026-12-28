import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EntradaTeste, Freio, lerContasTeste } from '../src/contas/acesso.js'
import { Contas } from '../src/contas/contas.js'
import { criarPainel } from '../src/tela/servidor.js'

const LISTA = 'Ana@x.com:senha-bem-longa-1; bia@x.com:outra:senha-longa',
  DOM = 'whatsapp.exemplo.com'
async function servidor(t) {
  const contas = new Contas(mkdtempSync(join(tmpdir(), 'ac-')), {
    criarWhatsapp: () => ({ conectar: async () => {}, parar: async () => {} }),
    criarPortal: () => new EntradaTeste(lerContasTeste(LISTA))
  })
  const srv = criarPainel({ contas, porta: 0, endereco: DOM, teste: true })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  t.after(() => srv.close())
  return (path, { corpo, host = DOM, origem = `https://${DOM}`, ip = '1.1.1.1', cookie } = {}) =>
    new Promise(ok => {
      const r = request(
        {
          port: srv.address().port,
          host: '127.0.0.1',
          path,
          method: corpo ? 'POST' : 'GET',
          headers: {
            Host: host,
            'x-forwarded-for': `9.9.9.9, ${ip}`,
            ...(corpo && { 'Content-Type': 'application/json', Origin: origem }),
            ...(cookie && { Cookie: cookie })
          }
        },
        async y => {
          let b = ''
          for await (const p of y) b += p
          ok({ status: y.statusCode, h: y.headers, corpo: b })
        }
      )
      r.end(corpo && JSON.stringify(corpo))
    })
}
test('contas de teste: senha curta não passa, e a pasta depende do e-mail, não da ordem', async () => {
  assert.throws(() => lerContasTeste('a@b.c:curta'), /12 caracteres/)
  assert.throws(() => lerContasTeste('sem-senha'), /email:senha/)
  assert.equal(lerContasTeste(''), null)
  const id = async (lista, e, s) => {
    const x = new EntradaTeste(lerContasTeste(lista))
    await x.entrar(e, s)
    return x.id
  }
  const a = await id(LISTA, 'ana@x.com', 'senha-bem-longa-1')
  assert.equal(a, await id(LISTA.split('; ').reverse().join(';'), 'ANA@x.com', 'senha-bem-longa-1'))
  assert.notEqual(a, await id(LISTA, 'bia@x.com', 'outra:senha-longa'))
  assert.match(String(a), /^[1-9]\d{9}$/)
  const x = new EntradaTeste(lerContasTeste(LISTA))
  for (const [e, s] of [
    ['ana@x.com', 'errada'],
    ['nao@x.com', ''],
    ['', '']
  ])
    await assert.rejects(x.entrar(e, s), /errados/)
  assert.equal(x.token, null)
  await assert.rejects(x.enviarMotorista(), /sem ligação/)
})
test('no servidor: só o domínio certo, biscoito seguro e só origem https', async t => {
  const p = await servidor(t)
  assert.equal((await p('/vivo', { host: '127.0.0.1:3010' })).status, 200)
  assert.equal((await p('/', { host: '189.0.0.1' })).status, 403)
  assert.equal((await p('/', { host: 'localhost' })).status, 403)
  const fora = await p('/estado')
  assert.equal(fora.status, 401)
  assert.equal(JSON.parse(fora.corpo).teste, true)
  const certo = { email: 'ana@x.com', senha: 'senha-bem-longa-1' }
  assert.equal((await p('/entrar', { corpo: certo, origem: `http://${DOM}` })).status, 403)
  const r = await p('/entrar', { corpo: certo })
  assert.equal(r.status, 200)
  assert.match(r.h['set-cookie'][0], /HttpOnly; SameSite=Strict; Secure/)
  assert.ok(r.h['strict-transport-security'])
  assert.equal((await p('/contatos', { cookie: r.h['set-cookie'][0].split(';')[0] })).status, 200)
})
test('senha errada demais bloqueia por e-mail e por endereço, mesmo tudo ao mesmo tempo', async t => {
  const p = await servidor(t),
    tenta = (email, ip) => p('/entrar', { corpo: { email, senha: 'errada' }, ip })
  const l = await Promise.all(Array.from({ length: 10 }, (_, i) => tenta('ana@x.com', `2.2.2.${i}`)))
  assert.equal(l.filter(r => r.status === 400).length, 6)
  assert.equal(l.filter(r => r.status === 429).length, 4)
  assert.equal(
    (await p('/entrar', { corpo: { email: 'ana@x.com', senha: 'senha-bem-longa-1' }, ip: '3.3.3.3' })).status,
    429
  )
  for (let i = 0; i < 6; i++) await tenta(`x${i}@x.com`, '4.4.4.4')
  assert.equal((await tenta('novo@x.com', '4.4.4.4')).status, 429)
  assert.equal(
    (await p('/entrar', { corpo: { email: 'bia@x.com', senha: 'outra:senha-longa' }, ip: '5.5.5.5' })).status,
    200
  )
  const f = new Freio({ maximo: 1, janela: 100 })
  f.errou(['a'], 0)
  assert.throws(() => f.conferir(['a'], 50))
  f.conferir(['a'], 101)
})
test('com ENDERECO e sem contas, o programa não abre', () => {
  const r = spawnSync(process.execPath, ['--no-warnings', 'src/index.js'], {
    env: {
      ...process.env,
      ENDERECO: DOM,
      CONTAS_TESTE: '',
      SEM_WHATSAPP: '1',
      DADOS: mkdtempSync(join(tmpdir(), 'ac-'))
    },
    encoding: 'utf8',
    timeout: 20000
  })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /CONTAS_TESTE/)
})
