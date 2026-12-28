import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { Conversas } from '../src/whatsapp/conversas.js'
import { Envio } from '../src/whatsapp/envio.js'
import { problemaDaFoto } from '../src/documentos/foto.js'
import { Assistente } from '../src/ia/assistente.js'
import { montarMotorista } from '../src/documentos/ficha.js'
import { esconder, oQueFalta, pendentes, serve, textoPronto } from '../src/atendimento/pedido.js'
import { criarWhatsapp } from '../src/whatsapp/conexao.js'

const CPF = '529.982.247-25' // numero de exemplo
const CNH = `CARTEIRA NACIONAL DE HABILITACAO\nNOME\nCARLOS MODELO PEREIRA\nCPF DATA NASCIMENTO\n${CPF} 05/03/1980\nFILIACAO`
const ficha = () =>
  montarMotorista({
    docs: [
      { origem: 'imagem (1)', arquivo: 'a', dica: '', paginas: [[CNH]] },
      { origem: 'imagem (2)', arquivo: 'b', dica: '', paginas: [['xx yy']] }
    ],
    numero: '5512990000000'
  })
const letras = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="100%" height="100%" fill="#cfe0d2"/>${Array.from({ length: 14 }, (_, i) => `<text x="120" y="${140 + i * 70}" font-size="28" font-family="DejaVu Sans" fill="#222">DOCUMENTO FICTICIO LINHA ${i} NOME VALIDADE REGISTRO</text>`).join('')}</svg>`
)

test('foto: só culpa a imagem quando é bem claro', async () => {
  const boa = await sharp(letras).jpeg({ quality: 80 }).toBuffer()
  assert.equal(await problemaDaFoto(boa), null)
  assert.equal(await problemaDaFoto(await sharp(boa).blur(0.8).jpeg().toBuffer()), null, 'leve não conta')
  assert.equal(await problemaDaFoto(await sharp(boa).blur(4).jpeg().toBuffer()), 'borrada')
  assert.equal(await problemaDaFoto(await sharp(boa).linear(0.12, 0).jpeg().toBuffer()), 'escura')
  assert.equal(await problemaDaFoto(await sharp(boa).resize(500).jpeg().toBuffer()), 'pequena')
  assert.equal(
    await problemaDaFoto(
      await sharp({ create: { width: 1000, height: 800, channels: 3, background: '#fff' } })
        .png()
        .toBuffer()
    ),
    null,
    'folha em branco não é borrão'
  )
})

test('o que falta: campos vazios, foto não reconhecida, documentos que não vieram; nunca o valor', () => {
  const f = ficha(),
    r = oQueFalta(f, new Map([['a', 'borrada']])),
    cnh = r.pedidos.find(p => p.documento === 'CNH')
  assert.equal(cnh.motivo, 'borrada')
  assert.ok(cnh.campos.includes('validade'))
  assert.ok(cnh.campos.includes('número de registro'))
  assert.ok(!cnh.campos.includes('nome'))
  assert.equal(r.pedidos.find(p => !p.documento).quantos, 1)
  assert.ok(r.naoVieram.includes('ANTT'))
  assert.ok(!r.naoVieram.some(n => /carreta/.test(n)))
  const t = textoPronto(r)
  assert.match(t, /CNH: .*validade.*\(a foto saiu borrada\)/)
  assert.doesNotMatch(t + JSON.stringify(r), /529|CARLOS/)
  // Preenchido a mao deixa de ser pedido.
  for (const s of f.secoes) for (const c of s.campos) if (!c.valor) c.valor = 'X'
  const d = oQueFalta(f)
  assert.deepEqual(
    d.pedidos.filter(p => p.documento),
    []
  )
  assert.deepEqual(d.naoVieram, [])
  // Em duvida: pede, mesmo com a foto boa, ate uma pessoa confirmar.
  const nome = f.secoes.find(s => s.titulo.startsWith('3')).campos.find(c => c.nome === 'Nome')
  nome.conferir = true
  assert.deepEqual(oQueFalta(f).pedidos[0].campos, ['nome'])
  assert.ok(pendentes(f).includes('Nome'))
  f.documentos[0].incerto = true
  assert.equal(
    oQueFalta(f).pedidos.filter(p => p.documento).length,
    0,
    'dúvida de quem é o documento fica para a equipe'
  )
  f.documentos[0].incerto = false
  nome.conferido = true
  assert.equal(oQueFalta(f, new Map([['a', 'escura']])).pedidos.filter(p => p.documento).length, 0)
})

test('esconder tira número, placa, link e e-mail', () => {
  const t = esconder(`meu cpf e ${CPF} placa ABC1D23 ou abc-1234 tel 12 99000-0000 ana@x.com http://x.y/z mando amanha`)
  assert.doesNotMatch(t, /\d{2}|ABC1|abc-|ana@|http/)
  assert.match(t, /mando amanha/)
})

const falta = {
  pedidos: [{ documento: 'CNH', campos: ['validade', 'número de registro'], motivo: 'borrada' }],
  naoVieram: ['ANTT']
}
const BOA =
  'Olá! Não consegui ler a validade e o número de registro da CNH, a foto saiu borrada. Pode mandar outra? Falta também a ANTT.'
const resposta = (corpo, status = 200, cab = {}) => new Response(JSON.stringify(corpo), { status, headers: cab })
const groq = t => resposta({ choices: [{ message: { content: t } }] }),
  claude = t =>
    resposta({
      content: [
        { type: 'thinking', thinking: 'x' },
        { type: 'text', text: t }
      ]
    })

test('resposta da IA que esquece item, inventa ou promete é recusada', () => {
  assert.ok(serve(BOA, falta))
  for (const ruim of [
    BOA.replace('validade', 'data'),
    BOA.replace('ANTT', 'nota'),
    BOA + ' Veja http://x.co',
    BOA + ' Ligue 12990000000',
    BOA + ' Seu cadastro foi aprovado.',
    'ok',
    null
  ])
    assert.ok(!serve(ruim, falta), String(ruim))
})

test('assistente: Groq, depois Claude, depois texto pronto; pausa quem falhou e nada pessoal sai', async () => {
  const pedidos = []
  let g = () => groq(BOA),
    c = () => claude(BOA)
  const buscar = async (u, o) => {
    pedidos.push({ u, o })
    return u.includes('groq') ? g() : c()
  }
  const novo = extra => new Assistente({ GROQ_API_KEY: 'gsk_x', ANTHROPIC_API_KEY: 'sk-ant-x', ...extra }, { buscar })
  let a = novo()
  assert.equal((await a.escrever(falta, [`meu cpf ${CPF}`])).fonte, 'Groq')
  assert.equal(pedidos.length, 1)
  assert.doesNotMatch(pedidos[0].o.body, /529/)
  assert.match(pedidos[0].o.body, /validade/)
  assert.equal(pedidos[0].o.headers.Authorization, 'Bearer gsk_x')
  g = () => resposta({}, 429, { 'retry-after': '120' })
  assert.equal((await a.escrever(falta)).fonte, 'Claude')
  const p = pedidos.at(-1)
  assert.equal(p.u, 'https://api.anthropic.com/v1/messages')
  assert.equal(p.o.headers['x-api-key'], 'sk-ant-x')
  assert.equal(JSON.parse(p.o.body).model, 'claude-haiku-5-5')
  const antes = pedidos.length
  await a.escrever(falta)
  assert.equal(pedidos.length, antes + 1, 'Groq em pausa não é chamada')
  assert.match(a.situacao().texto, /Groq: limite de uso atingido/)
  c = () => {
    throw new TypeError('fetch failed')
  }
  assert.equal((await a.escrever(falta)).fonte, 'pronto')
  assert.equal(a.situacao().nivel, 'aviso')
  a = novo()
  g = () => groq('Seu cadastro foi aprovado!')
  c = () => claude(BOA)
  assert.equal((await a.escrever(falta)).fonte, 'Claude', 'resposta ruim passa a vez')
  a = novo()
  g = () => resposta({}, 401)
  c = () => resposta({ error: { message: 'Your credit balance is too low' } }, 400)
  assert.equal((await a.escrever(falta)).fonte, 'pronto')
  assert.match(a.situacao().texto, /chave recusada.*sem crédito/)
  a = novo({ CLAUDE_LIMITE_DIA: '1' })
  c = () => claude(BOA)
  await a.escrever(falta)
  assert.equal((await a.escrever(falta)).fonte, 'pronto', 'limite diário do pago')
  a = new Assistente({})
  assert.equal((await a.escrever(falta)).fonte, 'pronto')
  assert.equal(a.situacao(), null)
})

test('envio: só para quem já escreveu, com limites, sem repetir', async () => {
  const c = new Conversas(mkdtempSync(join(tmpdir(), 'envio-'))),
    foram = [],
    T = Date.now()
  let falha = null
  const e = new Envio({
    conversas: c,
    whatsapp: {
      enviar: async (j, t) => {
        if (falha) throw falha
        foram.push([j, t])
      }
    }
  })
  const m = (id, jid, fromMe, texto) =>
    c.receberMensagem({
      key: { id, remoteJid: jid, fromMe },
      messageTimestamp: Math.floor(T / 1000) - 60,
      message: { conversation: texto }
    })
  m('1', '5512990000000@s.whatsapp.net', false, 'segue minha cnh')
  m('2', '5511980000000@s.whatsapp.net', true, 'oi')
  m('3', '777@lid', false, 'oi')
  const [ana, frio] = ['5512990000000', '5511980000000'].map(n => c.idDe(`${n}@s.whatsapp.net`))
  await assert.rejects(e.mandar(frio, 'oi', { agora: T }), /nunca escreveu/)
  await assert.rejects(e.mandar(ana, '  ', { agora: T }), /Escreva/)
  const dois = await Promise.allSettled([e.mandar(ana, 'oi', { agora: T }), e.mandar(ana, 'oi', { agora: T })])
  assert.deepEqual(
    dois.map(x => x.status),
    ['fulfilled', 'rejected']
  )
  assert.deepEqual(foram, [['5512990000000@s.whatsapp.net', 'oi']], 'com o 9, como o WhatsApp mostrou')
  assert.deepEqual(e.recentes(ana), ['segue minha cnh'])
  await e.mandar('lid:777', 'oi', { agora: T })
  assert.equal(foram.at(-1)[0], '777@lid')
  falha = new Error('caiu')
  await assert.rejects(e.mandar(ana, 'x', { agora: T + 30_000 }), /caiu/)
  assert.equal(e.situacao(ana, T + 30_000).vezes, 1, 'falha certa não conta')
  falha = Object.assign(new Error('não confirmou'), { talvez: true })
  await assert.rejects(e.mandar(ana, 'x', { agora: T + 60_000 }))
  assert.equal(e.situacao(ana, T + 60_000).vezes, 2, 'pode ter ido: conta')
  falha = null
  for (let i = 3; i <= 5; i++) await e.mandar(ana, 'x', { agora: T + i * 30_000 })
  await assert.rejects(e.mandar(ana, 'x', { agora: T + 3e6 }), /já recebeu 5/)
  c.fechar()
})

test('whatsapp.enviar: avisa quando não há confirmação ou conexão', async () => {
  const p = mkdtempSync(join(tmpdir(), 'zap-')),
    estado = { fase: 'INICIANDO' },
    lig = {}
  let r = () => Promise.resolve({})
  const w = criarWhatsapp({
    pastaSessao: join(p, 's'),
    conversas: new Conversas(p),
    estado,
    avisar() {},
    esperas: { versao: 1e6, teste: 1e6, envio: 30 },
    criarSocket: () => ({
      ev: {
        on: (n, f) => {
          lig[n] = f
        }
      },
      sendMessage: (j, m) => r(j, m),
      end() {}
    })
  })
  await assert.rejects(w.enviar('1@s.whatsapp.net', 'x'), /não está conectado/)
  await w.conectar()
  estado.fase = 'CONECTADO'
  await w.enviar('1@s.whatsapp.net', 'x')
  r = () => Promise.reject(new Error('ruim'))
  await assert.rejects(w.enviar('1@s.whatsapp.net', 'x'), e => /ruim/.test(e.message) && !e.talvez)
  r = () => new Promise(() => {})
  await assert.rejects(w.enviar('1@s.whatsapp.net', 'x'), e => e.talvez === true)
  await w.parar()
})
