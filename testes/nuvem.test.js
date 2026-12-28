import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { Conversas } from '../src/whatsapp/conversas.js'
import { Copia } from '../src/armazenamento/copia.js'
import { Extracao } from '../src/extracao/extracao.js'
import { Armazem } from '../src/armazenamento/armazem.js'
import { Historico } from '../src/extracao/historico.js'
import { assinar, lerConfiguracao, Nuvem } from '../src/armazenamento/nuvem.js'

const pasta = () => mkdtempSync(join(tmpdir(), 'nuv-')),
  foto = n => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(600 * 1024, n)])
const cfg = { bucket: 'balde-teste', regiao: 'us-east-2', id: 'IDTESTE', segredo: 'segredo-teste' }
async function s3(t) {
  const x = { itens: new Map(), falha: null, pedidos: [] }
  const srv = createServer(async (q, r) => {
    const b = []
    for await (const p of q) b.push(p)
    const k = q.url.slice(1)
    x.pedidos.push(q.method)
    if (x.falha) {
      r.writeHead(403)
      return r.end(`<Error><Code>${x.falha}</Code></Error>`)
    }
    if (!/^AWS4-HMAC-SHA256 Credential=IDTESTE\/\d{8}\/us-east-2\/s3\/aws4_request,/.test(q.headers.authorization)) {
      r.writeHead(403)
      return r.end()
    }
    if (q.method === 'PUT') x.itens.set(k, Buffer.concat(b))
    if (q.method === 'DELETE') x.itens.delete(k)
    if (q.method === 'GET' && !x.itens.has(k)) {
      r.writeHead(404)
      return r.end('<Error><Code>NoSuchKey</Code></Error>')
    }
    r.end(q.method === 'GET' ? x.itens.get(k) : '')
  }).listen(0, '127.0.0.1')
  await new Promise(r => srv.once('listening', r))
  t.after(() => srv.close())
  x.nuvem = (o = {}) => new Nuvem({ ...cfg, endereco: `http://127.0.0.1:${srv.address().port}`, ...o })
  return x
}

test('assinatura igual à do exemplo publicado pela AWS', () => {
  const h = assinar({
    metodo: 'GET',
    url: 'https://examplebucket.s3.amazonaws.com/test.txt',
    cabecalhos: { range: 'bytes=0-9' },
    corpoHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    regiao: 'us-east-1',
    id: 'AKIAIOSFODNN7EXAMPLE',
    segredo: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    agora: new Date('2013-05-24T00:00:00Z')
  })
  assert.match(h.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/)
})
test('envia, tira do disco só o que o S3 confirmou, busca de volta e apaga nos dois', async t => {
  const x = await s3(t),
    p = pasta(),
    a = new Armazem(p, { nuvem: x.nuvem({ cacheMB: 1 }), conta: '7' })
  const d = [1, 2, 3].map(n => a.guardar(foto(n)))
  await a.sincronizar()
  await a.sincronizar()
  assert.equal(x.itens.size, 3)
  assert.ok([...x.itens.keys()].every(k => /^contas\/7\/[0-9a-f-]{36}\.jpg$/.test(k)))
  const fora = d.filter(y => !existsSync(a.caminho(y)))
  assert.equal(fora.length, 2)
  assert.ok((await a.conteudo(fora[0])).equals(foto(d.indexOf(fora[0]) + 1)))
  assert.ok(existsSync(a.caminho(fora[0])))
  assert.equal(a.situacao().nivel, 'ok')
  const b = new Armazem(p, { nuvem: x.nuvem(), conta: '7' })
  b.apagar(d[0].id)
  await b.sincronizar()
  assert.equal(x.itens.size, 2)
  b.apagarTudo()
  await b.sincronizar()
  assert.equal(x.itens.size, 0)
})
test('S3 fora do ar: nada se perde, e o que ficou para apagar é apagado depois', async t => {
  const x = await s3(t),
    a = new Armazem(pasta(), { nuvem: x.nuvem({ cacheMB: 0.001 }) }),
    d = a.guardar(foto(1))
  await a.sincronizar()
  x.falha = 'AccessDenied'
  const e = a.guardar(foto(2))
  await a.sincronizar()
  assert.ok(existsSync(a.caminho(e)))
  assert.match(a.situacao().texto, /permissão/)
  a.apagar(d.id)
  await a.sincronizar()
  assert.equal(x.itens.size, 1)
  assert.equal(a.aApagar.length, 1)
  x.falha = null
  await a.sincronizar()
  assert.deepEqual([...x.itens.keys()], [e.nuvem.chave])
  assert.equal(a.aApagar.length, 0)
  x.itens.set(e.nuvem.chave, Buffer.from('trocado'))
  assert.ok(!existsSync(a.caminho(e)))
  await assert.rejects(a.conteudo(e), /diferente/)
})
test('documentos de antes só sobem se a pessoa pediu', async t => {
  const x = await s3(t),
    p = pasta()
  new Armazem(p).guardar(foto(1))
  await new Promise(r => setTimeout(r, 5))
  const a = new Armazem(p, { nuvem: x.nuvem() })
  await a.sincronizar()
  assert.equal(x.itens.size, 0)
  assert.ok(existsSync(a.caminho(a.documentos[0])))
  const b = new Armazem(p, { nuvem: x.nuvem({ antigos: true }) })
  await b.sincronizar()
  assert.equal(x.itens.size, 1)
})
test('configuração: lê o arquivo, recusa incompleta e nunca mostra o segredo', async t => {
  const f = join(pasta(), 's3.env')
  assert.equal(lerConfiguracao(f), null)
  writeFileSync(f, 'S3_BUCKET=balde-teste\nS3_REGIAO=us-east-2\nS3_ACCESS_KEY_ID=ID\nS3_SECRET_ACCESS_KEY=abc+/=x\n')
  const n = lerConfiguracao(f)
  assert.equal(n.segredo, 'abc+/=x')
  assert.ok(!JSON.stringify(n).includes('abc'))
  writeFileSync(f, 'S3_BUCKET=balde-teste\n')
  assert.throws(() => lerConfiguracao(f), /incompleta/)
  const x = await s3(t)
  await x.nuvem().testar()
  assert.deepEqual(x.pedidos, ['PUT', 'GET', 'DELETE'])
})

const SEGREDO = 'mensagem particular',
  numero = '5512990000000@s.whatsapp.net'
function conta(x, p, id = '7') {
  const nuvem = x.nuvem(),
    c = new Conversas(p),
    a = new Armazem(p, { nuvem, conta: id }),
    e = new Extracao({
      conversas: c,
      armazem: a,
      baixar: () => foto((c.n = (c.n ?? 0) + 1)),
      lerDocumento: async () => [
        ['CARTEIRA NACIONAL DE HABILITACAO\nNOME\nCARLOS MODELO PEREIRA\nCPF\n529.982.247-25\nFILIACAO']
      ]
    })
  return { c, a, e, k: new Copia({ conta: id, conversas: c, historico: e.historico, armazem: a, nuvem }) }
}
async function extrair({ c, e }, n) {
  const hoje = new Date().toLocaleDateString('sv')
  c.receberMensagem({
    key: { id: 'f' + n, remoteJid: numero },
    messageTimestamp: (Date.now() / 1000) | 0,
    message: { imageMessage: { caption: SEGREDO, fileLength: 9, mediaKey: Buffer.alloc(32, 7), directPath: '/x' } }
  })
  c.receberMensagem({
    key: { id: 't' + n, remoteJid: numero },
    messageTimestamp: (Date.now() / 1000) | 0,
    message: { conversation: SEGREDO }
  })
  e.iniciar({ contatos: [c.contatos()[0].id], de: hoje, ate: hoje, tipos: ['mensagem', 'imagem'] })
  await e.fim
  await e.ler(e.itens.map(i => i.id))
  await new Promise(r => setTimeout(r, 3))
}
test('cópia do histórico: vai sem a conversa e volta em um computador novo, com as fotos', async t => {
  const x = await s3(t),
    k = conta(x, pasta())
  assert.equal(await k.k.fazer(), false)
  await extrair(k, 1)
  await k.a.sincronizar()
  assert.equal(await k.k.fazer(), true)
  const chaves = [...x.itens.keys()].filter(y => y.includes('historico'))
  assert.equal(chaves.length, 2)
  const texto = gunzipSync(x.itens.get('contas/7/historico/ultima.json.gz')).toString()
  assert.ok(texto.includes('CARLOS MODELO PEREIRA'))
  assert.ok(!texto.includes(SEGREDO))
  assert.equal(await k.k.fazer({ jaja: true }), false, 'nada mudou')
  const novo = conta(x, pasta())
  assert.equal((await novo.k.recuperar()).recuperadas, 1)
  assert.equal((await novo.k.recuperar()).recuperadas, 0)
  const [h] = novo.e.historico.listar(),
    y = novo.e.abrir(h.id)
  assert.equal(y.fichas[0].titulo, 'CARLOS MODELO PEREIRA')
  assert.ok((await novo.a.conteudo(novo.a.obter(y.itens.find(i => i.arquivo).arquivo))).equals(foto(1)))
  await assert.rejects(conta(x, pasta(), '8').k.recuperar(), /Não encontrei/)
  k.e.apagarTudo()
  k.k.apagarTudo()
  k.a.apagarTudo()
  await k.a.sincronizar()
  await k.a.sincronizar()
  assert.equal(x.itens.size, 0)
})
test('cópia: no máximo uma por hora, só extrações novas, e as de mais de 30 dias saem', async t => {
  const x = await s3(t),
    k = conta(x, pasta()),
    agora = Date.now()
  k.e.historico.criar({ quando: agora - 864e5, contatos: [], itens: [], fichas: null })
  assert.equal(await k.k.fazer(), false, 'antiga não vai')
  await extrair(k, 1)
  assert.equal(await k.k.fazer({ agora }), true)
  await extrair(k, 2)
  assert.equal(await k.k.fazer({ agora: agora + 60e3 }), false)
  assert.equal(await k.k.fazer({ agora: agora + 40 * 864e5 }), true)
  await k.a.sincronizar()
  await k.a.sincronizar()
  assert.equal([...x.itens.keys()].filter(y => y.includes('historico')).length, 2)
  assert.equal(k.k.situacao().extracoes, 2)
  x.falha = 'AccessDenied'
  await extrair(k, 3)
  assert.equal(await k.k.fazer({ agora: agora + 41 * 864e5 }), false)
  assert.match(k.k.situacao().erro, /permissão/)
})

test('cópia continua depois de apagar tudo, e quem ficou sem a data volta a copiar', async () => {
  const c = new Conversas(mkdtempSync(join(tmpdir(), 'copia-'))),
    h = new Historico(c.db),
    env = [],
    ligado = Date.now() - 1000
  const armazem = { desde: new Date(ligado).toISOString(), documentos: [], apagarNaNuvem() {} },
    nuvem = { bucket: 'b', regiao: 'r', enviar: async k => env.push(k) }
  const abrir = () => new Copia({ conta: '2', conversas: c, historico: h, armazem, nuvem }),
    nova = quando => h.criar({ quando, contatos: [{ nome: 'X' }], de: 'a', ate: 'b', itens: [], fichas: null })
  let k = abrir()
  h.apagarTudo()
  k.apagarTudo()
  c.apagarTudo()
  nova(Date.now())
  assert.equal(await k.fazer({ jaja: true }), true)
  assert.equal(env.length, 2)
  c.sql('DELETE FROM info').run()
  nova(ligado - 5)
  k = abrir() // estado deixado pela versao anterior
  assert.equal(await k.fazer({ jaja: true }), true)
  assert.equal(k.situacao().extracoes, 1, 'a de antes do S3 nao vai')
  c.fechar()
})
