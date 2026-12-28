import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Armazem } from '../src/armazenamento/armazem.js'
import { Conversas } from '../src/whatsapp/conversas.js'
import { completar, DIGITADO } from '../src/atendimento/digitado.js'
import { Envio } from '../src/whatsapp/envio.js'
import { Extracao } from '../src/extracao/extracao.js'
import { Assistente } from '../src/ia/assistente.js'
import { montarMotorista } from '../src/documentos/ficha.js'
import { oQueFalta } from '../src/atendimento/pedido.js'
import { entender } from '../src/atendimento/pergunta.js'
import { podeSair } from '../src/atendimento/conversador.js'
import { alertasDe } from '../src/atendimento/alertas.js'
import { FALAS } from '../src/atendimento/falas.js'
import { Robo } from '../src/atendimento/robo.js'
import { escutar } from '../src/whatsapp/conexao.js'

const CPF = '529.982.247-25',
  JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
const CNH = `CARTEIRA NACIONAL DE HABILITACAO\nNOME\nCARLOS MODELO PEREIRA\nCPF DATA NASCIMENTO\n${CPF} 05/03/1980\nFILIACAO`,
  LUZ =
    'CONTA DE ENERGIA CONSUMO KWH\nCARLOS MODELO PEREIRA\nRUA DAS FLORES, 123\nJARDIM MODELO\n12345-678 JACAREI - SP'
const ANA = '5512990000000@s.whatsapp.net'

function mundo({ ia = {}, paginas = {}, conversa, ouvir } = {}) {
  const p = mkdtempSync(join(tmpdir(), 'robo-')),
    conversas = new Conversas(p),
    armazem = new Armazem(p),
    foram = [],
    ev = new EventEmitter(),
    estado = { fase: 'CONECTADO' },
    avisos = []
  let n = 0,
    robo
  const envio = new Envio({
    conversas,
    whatsapp: {
      enviar: async (j, t, id) => {
        foram.push(t)
        ev.emit('messages.upsert', {
          type: 'append',
          messages: [
            {
              key: { id, remoteJid: j, fromMe: true },
              messageTimestamp: (Date.now() / 1000) | 0,
              message: { conversation: t }
            }
          ]
        })
      }
    }
  })
  const base = {
    conversas,
    armazem,
    baixar: m => Buffer.concat([JPG, Buffer.from(m.key.id)]),
    lerDocumento: async b => [[paginas[b.subarray(4).toString()] ?? 'x']]
  }
  const extracao = new Extracao(base),
    vistos = [],
    assistente = conversa
      ? new Assistente(
          { GROQ_API_KEY: 'g' },
          {
            buscar: async (u, o) => {
              if (u.includes('transcriptions')) {
                const t = ouvir?.()
                return t ? new Response(JSON.stringify({ text: t })) : new Response('{}', { status: 500 })
              }
              const c = JSON.parse(JSON.parse(o.body).messages[1].content)
              vistos.push(c)
              const x = await conversa(c)
              return x
                ? new Response(
                    JSON.stringify({
                      choices: [{ message: { content: typeof x === 'string' ? x : JSON.stringify(x) } }]
                    })
                  )
                : new Response('{}', { status: 429 })
            }
          }
        )
      : Object.assign(new Assistente({}), ia)
  robo = new Robo({
    conversas,
    armazem,
    envio,
    estado,
    assistente,
    extracao,
    baixar: async () => Buffer.from('som'),
    criarExtracao: () => new Extracao({ ...base, solta: true }),
    avisar: t => avisos.push(t),
    tempos: { texto: 0, arquivo: 0, passo: 1e8 }
  })
  escutar(ev, { conversas, estado, avisar: t => avisos.push(t), aoChegar: m => robo.chegou(m) })
  const chega = (m, { fromMe = false, jid = ANA, type = 'notify', atras = 0 } = {}) => {
    const id = m.id ?? `T${++n}`
    ev.emit('messages.upsert', {
      type,
      messages: [
        {
          key: { id, remoteJid: jid, fromMe },
          messageTimestamp: ((Date.now() / 1000) | 0) - atras,
          pushName: 'Ana',
          message: m.foto
            ? { imageMessage: { fileLength: 9, mediaKey: Buffer.alloc(32, 7), directPath: '/x' } }
            : m.audio
              ? { audioMessage: { seconds: 3 } }
              : { conversation: m.texto }
        }
      ]
    })
  }
  const diz = async (m, o) => {
    chega(typeof m === 'string' ? { texto: m } : m, o)
    const a = foram.length
    await robo.passo()
    return foram.slice(a)
  }
  const linha = () => robo.situacao().lista[0]
  return {
    vistos,
    conversas,
    envio,
    extracao,
    robo,
    estado,
    foram,
    avisos,
    chega,
    diz,
    linha,
    fim: () => {
      robo.parar()
      conversas.fechar()
    }
  }
}

test('desligado não responde nada; ligado pergunta se é motorista', async () => {
  const m = mundo()
  assert.deepEqual(await m.diz('oi'), [])
  m.robo.configurar({ ligado: true })
  await m.robo.passo()
  assert.deepEqual(m.foram, [], 'não responde o que chegou antes de ligar')
  assert.deepEqual(await m.diz('oi'), [FALAS.oi])
  assert.deepEqual(await m.diz('bom dia'), [], 'cumprimento não é resposta')
  assert.deepEqual(await m.diz('sim'), [FALAS.documentos])
  assert.deepEqual(await m.diz('blz já vou mandar'), [])
  assert.equal(m.linha().estado, 'esperando')
  assert.deepEqual(m.avisos, [])
  m.fim()
})

test('não é motorista: responde outra coisa, chama a equipe e fica quieto', async () => {
  for (const [resposta, ia] of [
    ['não', {}],
    ['Não, obrigado', {}],
    ['queria cotar um frete', { querCadastro: async () => 'nao' }]
  ]) {
    const m = mundo({ ia })
    m.robo.configurar({ ligado: true })
    await m.diz('oi')
    assert.deepEqual(await m.diz(resposta), [FALAS.naoE])
    assert.equal(m.linha().estado, 'humano')
    assert.equal(m.robo.resumo().chamando, 1)
    assert.deepEqual(await m.diz('alguém aí?'), [])
    m.fim()
  }
  let m = mundo()
  m.robo.configurar({ ligado: true })
  await m.diz('oi')
  assert.deepEqual(await m.diz('é sobre aquele caminhão azul'), [FALAS.humano], 'sem IA e sem entender: uma pessoa')
  m.fim()
  m = mundo({ ia: { querCadastro: async () => 'sim' } })
  m.robo.configurar({ ligado: true })
  await m.diz('oi')
  assert.deepEqual(await m.diz('sou caminhoneiro sim, tenho uma carreta'), [FALAS.documentos])
  m.fim()
  m = mundo()
  m.robo.configurar({ ligado: true })
  assert.deepEqual(await m.diz('Bom dia, quero fazer o cadastro'), [FALAS.documentos], 'já disse: não pergunta')
  m.fim()
})

test('conversa inteira: pede documento, pergunta um dado por vez, aceita resposta curta e fecha', async () => {
  const m = mundo({ paginas: { A: CNH, B: LUZ } })
  m.robo.configurar({ ligado: true })
  const [r] = await m.diz({ foto: 1, id: 'A' })
  for (const x of [/Não consegui ler bem a \*CNH\*/, /PDF/, /digitar/, /• Comprovante de residência/])
    assert.match(r, x)
  assert.doesNotMatch(r, /registro/)
  const f = () => m.extracao.historico.obter(m.linha().extracao).fichas[0],
    campo = n =>
      f()
        .secoes.find(s => s.titulo.startsWith('3'))
        .campos.find(c => c.nome === n)
  assert.equal(campo('CPF').valor, CPF)
  assert.deepEqual(await m.diz('ok'), [])
  assert.equal(m.extracao.atual, null, 'não mexe na tela')
  const conversa = [
    ['digitar', /um dado de cada vez[^]*Faltam 12 dados[^]*número de registro/],
    ['123', /^Não entendi\. São 11 números[^]*pular/],
    ['02650306461', /^Anotado! Faltam 11[^]*espelho/],
    ['onde fica esse espelho?', /^São 10 números/],
    ['02650306461', /a equipe confere esse depois[^]*categoria/],
    ['ae', /1ª habilitação/],
    ['21/02/2005', /data de emissão\* da CNH/],
    ['20 02 2020', /foi emitida/],
    ['Sorocaba, SP', /validade/],
    ['2/1/30', /./]
  ]
  for (const [t, x] of conversa) {
    const q = await m.diz(t)
    assert.equal(q.length, 1, t)
    assert.match(q[0], x, t)
    assert.equal(q[0].match(/Qual é/g).length, 1)
  }
  // O resto na ordem que ela perguntar.
  const resto = [
    [/nome da mãe/, 'Maria Teste Pereira'],
    [/nome do pai/, 'José Modelo Pereira'],
    [/número do RG/, 'não sei'],
    [/órgão emissor/, 'SSP SP'],
    [/foi emitida/, 'Sorocaba, SP'],
    [/emissão do RG/, '17092010']
  ]
  let q
  for (let n = 0; n < 8 && /Qual é/.test((q = m.foram.at(-1))); n++) {
    const [, t] = resto.find(([x]) => x.test(q))
    await m.diz(t)
  }
  assert.match(q, /Ainda falta enviar:\n• Comprovante de residência/)
  assert.doesNotMatch(q, /foto/)
  assert.deepEqual(
    [
      'Nº registro CNH (Detran)',
      'Categoria CNH',
      'Data 1ª habilitação',
      'Data expedição CNH',
      'UF Detran',
      'Expedidor CNH',
      'Vencimento CNH',
      'Nº RG',
      'Nome do pai',
      'Data expedição RG',
      'Nº CNH (espelho)'
    ].map(n => campo(n).valor),
    [
      '02650306461',
      'AE',
      '21/02/2005',
      '20/02/2020',
      'SP',
      'DETRAN',
      '02/01/2030',
      '',
      'JOSE MODELO PEREIRA',
      '17/09/2010',
      ''
    ]
  )
  assert.equal(campo('Vencimento CNH').origem, DIGITADO)
  assert.equal(campo('Vencimento CNH').conferir, undefined)
  ;[q] = await m.diz({ foto: 1, id: 'B' })
  assert.doesNotMatch(q, /Comprovante|CNH/)
  assert.equal(campo('Cidade').valor, 'JACAREI')
  assert.equal(campo('Vencimento CNH').valor, '02/01/2030', 'o digitado fica')
  assert.equal(m.extracao.historico.listar().length, 1, 'a mesma extração')
  const id = m.linha().extracao,
    e = m.extracao.abrir(id),
    valores = e.fichas[0].secoes.map(x => x.campos.map(c => ({ valor: c.valor || 'X', conferido: true })))
  m.extracao.salvar({ versao: e.versao, indice: 0, valores })
  m.robo.acao(m.linha().contato, 'retomar')
  const a = m.foram.length
  await m.robo.passo()
  assert.deepEqual(m.foram.slice(a), [FALAS.pronto])
  assert.equal(m.linha().estado, 'pronto')
  assert.deepEqual(await m.diz('obrigado'), [])
  assert.deepEqual(await m.diz('ola'), [FALAS.jaRecebi])
  assert.deepEqual(await m.diz('ola\ncomo faço meu cadastro'), [FALAS.jaRecebi])
  assert.equal(campo('Endereço').valor, 'RUA DAS FLORES, 123')
  assert.deepEqual(m.avisos, [])
  m.fim()
})

test('dados com nome, todos de uma vez, também valem; no meio das perguntas, frete chama a equipe', async () => {
  const m = mundo({ paginas: { A: CNH }, ia: { classificar: async () => 'outro' } })
  m.robo.configurar({ ligado: true })
  await m.diz({ foto: 1, id: 'A' })
  const [q] = await m.diz(
    'Número de registro: 02650306461\nValidade: 02/01/2030\nEstado de emissão da CNH: São Paulo\nData de emissão do RG:'
  )
  assert.match(q, /^Anotado! Faltam 9/)
  assert.match(q, /espelho/)
  assert.deepEqual(await m.diz('já vou ver'), [])
  assert.deepEqual(await m.diz('quanto paga o frete?'), [FALAS.humano])
  m.fim()
})

test('a equipe escreveu no celular: o assistente para; foto ruim três vezes: passa adiante', async () => {
  let m = mundo({ paginas: { A: CNH } })
  m.robo.configurar({ ligado: true })
  await m.diz('oi')
  m.chega({ texto: 'Oi Ana, aqui é o Beto' }, { fromMe: true })
  assert.equal(m.linha().motivo, 'a equipe assumiu')
  assert.deepEqual(await m.diz('sim'), [])
  assert.deepEqual(await m.diz({ foto: 1, id: 'A' }), [])
  assert.equal(m.robo.resumo().chamando, 0)
  m.fim()
  m = mundo()
  m.robo.configurar({ ligado: true })
  const r = []
  for (const id of 'ABCDE') r.push(...(await m.diz({ foto: 1, id })))
  assert.equal(r.length, 4)
  assert.equal(r[3], FALAS.desisto)
  assert.equal(m.linha().estado, 'humano')
  m.fim()
  // Foto ilegivel e depois uma boa: nao cobra mais a primeira.
  m = mundo({ paginas: { B: CNH } })
  m.robo.configurar({ ligado: true })
  assert.match((await m.diz({ foto: 1, id: 'A' }))[0], /Não reconheci uma/)
  assert.doesNotMatch((await m.diz({ foto: 1, id: 'B' }))[0], /Não reconheci/)
  m.fim()
})

test('quem recebe: escolhidos, bloqueados, mensagem antiga, próprio número e áudio', async () => {
  const m = mundo()
  m.robo.configurar({ ligado: true, modo: 'marcados' })
  assert.deepEqual(await m.diz('oi'), [])
  const id = m.conversas.idDe(ANA)
  m.robo.acao(id, 'permitir')
  assert.deepEqual(await m.diz({ audio: 1 }), [FALAS.audio])
  m.robo.acao(id, 'ignorar')
  assert.deepEqual(await m.diz('oi'), [])
  m.robo.configurar({ modo: 'todos' })
  assert.deepEqual(await m.diz('oi'), [])
  assert.deepEqual(await m.diz('oi', { jid: '5511970000000@s.whatsapp.net', atras: 7200 }), [], 'de duas horas atrás')
  assert.deepEqual(await m.diz('oi', { jid: '123@g.us' }), [])
  m.conversas.gravarInfo('conta', '5511960000000')
  assert.deepEqual(await m.diz('oi', { jid: '5511960000000@s.whatsapp.net' }), [])
  assert.deepEqual(await m.diz('oi', { jid: '5511970000000@s.whatsapp.net' }), [FALAS.oi])
  m.fim()
})

test('falha ao enviar tenta de novo e depois chama uma pessoa; apagar tudo desliga', async () => {
  const m = mundo()
  m.robo.configurar({ ligado: true })
  m.envio.whatsapp.enviar = async () => {
    throw new Error('caiu')
  }
  m.chega({ texto: 'oi' })
  for (let i = 0; i < 3; i++) await m.robo.passo(Date.now() + 70_000 * (i + 1))
  assert.equal(m.linha().estado, 'humano')
  assert.match(m.linha().motivo, /caiu/)
  m.conversas.apagarTudo()
  assert.equal(m.robo.config().ligado, false)
  assert.deepEqual(m.robo.situacao().lista, [])
  m.fim()
})

test('digitado: número só com conferência, sem adivinhar', () => {
  const ficha = () =>
      montarMotorista({
        docs: [
          {
            origem: 'a',
            arquivo: 'a',
            dica: '',
            paginas: [['CERTIFICADO DE LICENCIAMENTO\nCODIGO RENAVAM\nPLACA EXERCICIO\nESPECIE\nCHASSI']]
          }
        ]
      }),
    val = (t, s, n) =>
      completar(ficha(), [t])
        .secoes.find(x => x.titulo.startsWith(s))
        .campos.find(c => c.nome === n)?.valor
  assert.equal(val(`meu cpf é ${CPF}`, '3', 'CPF'), CPF)
  assert.equal(val('cpf 529.982.247-26', '3', 'CPF'), '')
  assert.equal(val('meu telefone 12990000000', '3', 'CPF'), '')
  assert.equal(val('placa abc1d23', '2', 'Placa'), 'ABC1D23')
  assert.equal(val('nasci em 05/03/1980', '3', 'Data de nascimento'), '05/03/1980')
  assert.equal(val('dia 05/03/1980', '3', 'Data de nascimento'), '', 'sem dizer de quê')
  assert.equal(val('cep 12345678', '3', 'CEP'), '12345-678')
  assert.equal(val('bairro: centro', '3', 'Bairro'), 'CENTRO')
  assert.equal(val('o bairro é perigoso', '3', 'Bairro'), '', 'frase solta não é dado')
})

test('campo em dúvida: pede; digitado ou outra foto igual resolve; o resto vai escrito para a equipe', async () => {
  const doc = (n, a, ...p) => ({ origem: n, arquivo: a, dica: '', paginas: [p] }),
    mot = f => f.secoes.find(s => s.titulo.startsWith('3')),
    nome = f => mot(f).campos.find(c => c.nome === 'Nome')
  const OUTRA = CNH.replace('CARLOS', 'CARLUS'),
    uma = montarMotorista({ docs: [doc('a', 'a', CNH, OUTRA)] })
  assert.deepEqual([nome(uma).leve, nome(uma).conferir], [true, undefined], 'dúvida só de leitura vale como confirmada')
  const duas = montarMotorista({ docs: [doc('a', 'a', CNH, OUTRA), doc('b', 'b', CNH, CNH)] })
  assert.deepEqual(
    [nome(duas).valor, nome(duas).leve],
    ['CARLOS MODELO PEREIRA', undefined],
    'a segunda foto tirou a dúvida'
  )
  completar(uma, ['Nome: Carlos Modelo Pereira'])
  assert.deepEqual([nome(uma).valor, nome(uma).origem], ['CARLOS MODELO PEREIRA', DIGITADO])
  const v = montarMotorista({ docs: [doc('c', 'c', 'CERTIFICADO DE LICENCIAMENTO\nCODIGO RENAVAM\nESPECIE\nCHASSI')] })
  completar(v, ['cor: branca\n3 eixos\nano modelo: 2021\nmodelo: volvo/fh 540'])
  assert.deepEqual(
    ['Cor predominante', 'Eixos', 'Ano modelo', 'Modelo'].map(
      n => v.secoes.find(s => s.titulo.startsWith('2')).campos.find(c => c.nome === n).valor
    ),
    ['BRANCA', '3', '2021', 'VOLVO/FH 540']
  )
})

test('entende resposta curta de cada campo e recusa a que não serve', () => {
  const bons = {
    CPF: ['52998224725', CPF],
    'Nº CNH (espelho)': ['1234567890', '1234567890'],
    'Vencimento CNH': ['é 02-01-2030', '02/01/2030'],
    'UF Detran': ['São Paulo', 'SP'],
    Estado: ['mato grosso do sul', 'MS'],
    CEP: ['12345 678', '12345-678'],
    Placa: ['abc-1d23', 'ABC1D23'],
    'Categoria CNH': ['A e E', 'AE'],
    'Nome do pai': ['meu pai é José Modelo', 'JOSE MODELO'],
    Eixos: ['três eixos', '3'],
    'Ano modelo': ['2021', '2021'],
    WhatsApp: ['(12) 99000-0000', '12990000000'],
    Bairro: ['jd satelite', 'JD SATELITE'],
    'Cor predominante': ['cor: branca', 'BRANCA'],
    'Nº RG': ['12.345.678-9', '12.345.678-9'],
    Nome: ['Carlos Modelo', 'CARLOS MODELO']
  }
  for (const [c, [r, v]] of Object.entries(bons)) assert.equal(entender(c, r), v, c)
  for (const [c, r] of [
    ['CPF', '123'],
    ['Nº CNH (espelho)', '2131'],
    ['Nº CNH (espelho)', '02650306461'],
    ['Vencimento CNH', '31/02/2030'],
    ['Vencimento CNH', 'mês que vem'],
    ['UF Detran', 'Sorocaba'],
    ['Placa', 'não lembro'],
    ['Bairro', 'qual bairro?'],
    ['Nome da mãe', 'Maria']
  ])
    assert.equal(entender(c, r), null, `${c}: ${r}`)
})

test('pergunta sobre o cadastro ela mesma responde; outra pergunta vai para a equipe', async () => {
  let m = mundo({ paginas: { A: CNH } })
  m.robo.configurar({ ligado: true })
  assert.deepEqual(await m.diz('como faço meu cadastro?'), [FALAS.oi])
  await m.diz('sim')
  assert.deepEqual(await m.diz('quais documentos preciso mandar?'), [FALAS.documentos])
  await m.diz({ foto: 1, id: 'A' })
  assert.deepEqual(await m.diz('o que falta de documento?'), [])
  const a = m.foram.length
  await m.robo.passo()
  assert.match(m.foram.slice(a)[0], /enviar/, 'repete o que falta')
  assert.deepEqual(await m.diz('quanto paga o frete?'), [FALAS.humano])
  assert.equal(m.linha().motivo, 'perguntou outra coisa')
  m.fim()
  m = mundo({ ia: { classificar: async () => 'cadastro' } })
  m.robo.configurar({ ligado: true })
  await m.diz('oi')
  await m.diz('sim')
  assert.deepEqual(await m.diz('num entendi o que é pra eu mandar'), [FALAS.documentos])
  m.fim()
})

test('com a equipe avisada, mas ninguém assumiu: volta se ele perguntar do cadastro; e dá para começar do zero', async () => {
  const m = mundo({ paginas: { A: CNH } })
  m.robo.configurar({ ligado: true })
  await m.diz('oi')
  await m.diz('sim')
  await m.diz({ foto: 1, id: 'A' })
  assert.deepEqual(await m.diz('quanto paga o frete?'), [FALAS.humano])
  assert.deepEqual(await m.diz('?'), [])
  await m.diz('como faço meu cadastro?')
  await m.robo.passo()
  assert.match(m.foram.at(-1), /enviar/)
  m.robo.acao(m.linha().contato, 'assumir')
  assert.deepEqual(await m.diz('como faço meu cadastro?'), [], 'a equipe assumiu: quieto')
  m.robo.acao(m.linha().contato, 'zerar')
  await new Promise(r => setTimeout(r, 1100))
  assert.deepEqual(await m.diz('oi'), [FALAS.oi])
  assert.deepEqual(await m.diz('sim'), [FALAS.documentos])
  assert.equal(m.extracao.historico.listar().length, 1)
  m.fim()
})

test('campos do proprietário e emissão do RG: pede, entende e copia quando é a mesma pessoa', () => {
  const doc = (n, t) => ({ origem: n, arquivo: n, dica: '', paginas: [[t]] }),
    dono = '111.444.777-35',
    antt = c =>
      doc(
        'b',
        `RNTRC 012345678\nTRANSPORTES TERRESTRES\nREGISTRO NACIONAL DE TRANSPORTADOR\nJOSE MODELO SILVA\nCPF ${c}`
      ),
    sec = (f, s, n) => f.secoes.find(x => x.titulo.startsWith(s)).campos.find(c => c.nome === n).valor
  const outra = montarMotorista({ docs: [doc('a', CNH), antt(dono)] })
  let r = oQueFalta(outra)
  assert.ok(r.naoVieram.includes('CNH do proprietário'))
  const o = r.pedidos.find(p => p.documento === 'Outros dados').campos
  assert.ok(o.includes('endereço do proprietário') && o.includes('data de emissão do RG'))
  completar(outra, [
    'Endereço do proprietário: Rua Modelo, 10\nCidade do proprietário: Joinville\nEndereço: Rua Outra, 5'
  ])
  assert.deepEqual(
    [
      sec(outra, '1.', 'Endereço'),
      sec(outra, '1.', 'Cidade'),
      sec(outra, '3.', 'Endereço'),
      sec(outra, '3.', 'Cidade')
    ],
    ['RUA MODELO, 10', 'JOINVILLE', 'RUA OUTRA, 5', '']
  )
  const mesma = montarMotorista({ docs: [doc('a', CNH), antt(CPF)] })
  r = oQueFalta(mesma)
  assert.ok(!r.naoVieram.includes('CNH do proprietário'))
  assert.deepEqual(r.pedidos.find(p => p.documento === 'Outros dados').campos, ['data de emissão do RG'])
  completar(mesma, ['Data de emissão do RG: 01/02/2010\nBairro: Centro\nAE'])
  assert.deepEqual(
    [
      sec(mesma, '1.', 'Data expedição RG'),
      sec(mesma, '1.', 'Bairro'),
      sec(mesma, '3.', 'Categoria CNH'),
      sec(mesma, '3.', 'Data expedição CNH')
    ],
    ['01/02/2010', 'CENTRO', 'AE', '']
  )
})

test('não tem o documento: pergunta o que dá, não cobra de novo e avisa a equipe na lista', async () => {
  const m = mundo({ paginas: { A: CNH } })
  m.robo.configurar({ ligado: true })
  await m.diz({ foto: 1, id: 'A' })
  const [q] = await m.diz('não tenho')
  assert.match(q, /Agora vou perguntar/)
  for (let n = 0; n < 15 && m.linha().estado === 'perguntando'; n++) await m.diz('pular')
  assert.match(m.foram.at(-1), /Recebi os documentos/)
  assert.equal(m.linha().estado, 'pronto')
  assert.match(m.linha().motivo, /não tem Comprovante de residência/)
  m.fim()
})

test('tela de conversas: lista, não lidas, áudio fora da ficha, e escrever por ali cala o assistente', async () => {
  const m = mundo({ paginas: { A: CNH } }),
    c = m.conversas
  m.chega({ texto: 'antiga' })
  assert.equal(c.abertas()[0].novas, 0, 'o que já existia não conta')
  m.chega({ texto: 'nova' })
  m.chega({ audio: 1 })
  const [x] = c.abertas()
  assert.deepEqual([x.novas, x.tipo], [2, 'audio'])
  c.marcarLida(x.id)
  assert.equal(c.abertas()[0].novas, 0)
  const l = c.conversa(x.id)
  assert.deepEqual(
    l.map(y => y.tipo),
    ['mensagem', 'mensagem', 'audio']
  )
  assert.deepEqual(c.conversa(x.id, { depois: l[0].linha }).length, 2)
  assert.deepEqual(
    c.conversa(x.id, { antes: l[2].linha }).map(y => y.texto),
    ['antiga', 'nova']
  )
  m.robo.configurar({ ligado: true })
  await m.diz({ foto: 1, id: 'A' })
  assert.equal(
    m.extracao.historico.obter(m.linha().extracao).itens.some(i => i.tipo === 'audio'),
    false
  )
  m.robo.equipeEscreveu(x.id)
  await m.envio.mandar(x.id, 'Oi, aqui é da equipe', { chat: true })
  await m.envio.mandar(x.id, 'Tudo bem?', { chat: true })
  assert.equal(c.abertas()[0].minha, 1)
  assert.equal(m.robo.de(x.id).motivo, 'a equipe assumiu')
  assert.deepEqual(await m.diz('digitar'), [])
  c.compactar()
  m.chega({ texto: 'mais uma' })
  assert.equal(c.abertas()[0].texto, 'mais uma')
  assert.deepEqual(m.avisos, [])
  m.fim()
})

const dela = (resposta, x = {}) => ({
  quer_cadastro: 'nao_sei',
  dados: [],
  nao_sabe: [],
  nao_tem: [],
  acao: 'seguir',
  assunto: '',
  proxima: '',
  resposta,
  ...x
})
test('IA conversando: do oi ao dado em frase solta, com correção, sem nenhum número sair', async () => {
  const roteiro = [
    c => {
      assert.equal(c.situacao, 'primeiro contato')
      return dela('Oi! Tudo bem? Aqui é o assistente virtual da JBG. Você é motorista e quer fazer o cadastro?')
    },
    () => dela('Que bom! Vou precisar destes documentos:', { quer_cadastro: 'sim' }),
    c => {
      assert.match(c.situacao, /mandar documentos/)
      assert.ok(c.faltam_documentos.some(d => d.nome === 'ANTT'))
      assert.deepEqual(c.acabou_de_mandar, ['CNH'])
      assert.equal(c.fotos_ruins[0].documento, 'CNH')
      return dela(
        'Chegou a CNH, mas ficou ruim de ler. Consegue o PDF dela? Faltam também o CRLV do cavalo, a ANTT e o comprovante de residência.'
      )
    },
    c => {
      assert.deepEqual(
        Object.values(c.etiquetas).map(e => [
          e.tipo,
          e.serve_para.includes('validade'),
          e.serve_para.includes('número de registro')
        ]),
        [
          ['data', true, false],
          ['11 números', false, true]
        ]
      )
      return dela('Anotei a validade e o registro, obrigado! Sua mãe se chama como?', {
        nao_tem: ['Comprovante de residência', 'CRLV do cavalo', 'ANTT'],
        dados: [
          { campo: 'validade', valor: '«1»' },
          { campo: 'número de registro', valor: '«2»' }
        ],
        proxima: 'nome da mãe'
      })
    },
    c => {
      assert.ok(c.ja_tenho.includes('validade'))
      return dela('Corrigi a validade. E qual é o nome da sua mãe?', {
        dados: [{ campo: 'validade', valor: Object.keys(c.etiquetas)[0] }],
        proxima: 'nome da mãe'
      })
    },
    () =>
      dela('Obrigado! E qual a categoria da sua CNH?', {
        dados: [{ campo: 'nome da mãe', valor: 'Maria Teste Pereira' }],
        nao_sabe: ['nome do pai'],
        proxima: 'categoria'
      })
  ]
  const m = mundo({ paginas: { A: CNH }, conversa: c => roteiro.shift()(c) })
  m.robo.configurar({ ligado: true })
  const campo = n =>
    m.extracao.historico
      .obter(m.linha().extracao)
      .fichas[0].secoes.find(s => s.titulo.startsWith('3'))
      .campos.find(c => c.nome === n)
  assert.match((await m.diz('oii'))[0], /assistente virtual/)
  assert.match((await m.diz('sou sim, quero carregar com vcs'))[0], /destes documentos:\n\n• CNH/)
  assert.match((await m.diz({ foto: 1, id: 'A' }))[0], /ANTT/)
  assert.match(
    (await m.diz('nao tenho os outros nao, mas a carteira vence 02/01/2030 e o registro é 02650306461'))[0],
    /mãe/
  )
  assert.deepEqual(
    [campo('Vencimento CNH').valor, campo('Nº registro CNH (Detran)').valor],
    ['02/01/2030', '02650306461']
  )
  assert.equal(m.linha().estado, 'perguntando')
  await m.diz('opa errei a validade é 02/01/2031')
  assert.equal(campo('Vencimento CNH').valor, '02/01/2031')
  await m.diz('é maria teste pereira, meu pai nem consta')
  assert.equal(campo('Nome da mãe').valor, 'MARIA TESTE PEREIRA')
  assert.doesNotMatch(JSON.stringify(m.vistos), /02650306461|529|2031|02\/01|CARLOS/)
  assert.ok(!m.vistos.at(-1).faltam_dados.includes('validade'))
  assert.deepEqual(m.avisos, [])
  m.fim()
})

test('IA que inventa, promete, vaza etiqueta ou cai: a ferramenta segura', async () => {
  let fala
  const m = mundo({ paginas: { A: CNH }, conversa: () => fala })
  m.robo.configurar({ ligado: true })
  const campo = n =>
    m.extracao.historico
      .obter(m.linha().extracao)
      .fichas[0].secoes.find(s => s.titulo.startsWith('3'))
      .campos.find(c => c.nome === n)
  fala = dela('Seu cadastro está aprovado!')
  assert.deepEqual(await m.diz('oi'), [FALAS.oi])
  fala = 'texto solto'
  assert.deepEqual(await m.diz('sim'), [FALAS.documentos])
  fala = dela('Recebi, obrigado!')
  assert.match(
    (await m.diz({ foto: 1, id: 'A' }))[0],
    /Ainda falta|Também falta/,
    'não citou os documentos: texto pronto'
  )
  fala = dela('Anotei! E a categoria?', {
    nao_tem: ['Comprovante de residência', 'CRLV do cavalo', 'ANTT'],
    dados: [
      { campo: 'validade', valor: '10/10/2032' },
      { campo: 'nome da mãe', valor: 'Joana Inventada Silva' }
    ],
    proxima: 'categoria'
  })
  const q = await m.diz('nao tenho os documentos')
  assert.doesNotMatch(q[0], /Anotei! E a/)
  assert.equal(campo('Vencimento CNH').valor, '')
  assert.equal(campo('Nome da mãe').valor, '')
  fala = null
  assert.equal((await m.diz('digitar')).length, 1)
  assert.equal((await m.diz('02650306461'))[0].startsWith('Anotado!'), true, 'sem IA, as regras seguem')
  m.fim()
})

test('IA: pergunta de frete avisa a equipe e a conversa continua; pedir pessoa cala; dado lido com certeza não muda', async () => {
  let fala
  const m = mundo({ paginas: { A: CNH }, conversa: () => fala })
  m.robo.configurar({ ligado: true })
  fala = dela('Recebi a CNH! Faltam CRLV do cavalo, ANTT e comprovante de residência.')
  await m.diz({ foto: 1, id: 'A' })
  fala = dela('Isso é com a equipe, já avisei. Enquanto isso, consegue mandar a ANTT?', {
    acao: 'equipe',
    assunto: 'valor do frete para Santos'
  })
  assert.equal((await m.diz('quanto paga pra santos')).length, 1)
  assert.equal(m.linha().chama, 'valor do frete para Santos')
  assert.equal(m.linha().estado, 'esperando')
  assert.equal(m.robo.resumo().chamando, 1)
  fala = dela('', { acao: 'nada' })
  assert.deepEqual(await m.diz('blz'), [])
  fala = dela('Certo, anotei. Consegue mandar a ANTT?', { dados: [{ campo: 'CPF', valor: '«1»' }] })
  await m.diz('meu cpf é 111.444.777-35')
  const f = m.extracao.historico.obter(m.linha().extracao).fichas[0]
  assert.equal(f.secoes.find(s => s.titulo.startsWith('3')).campos.find(c => c.nome === 'CPF').valor, CPF)
  assert.match(f.avisos[0], /motorista disse que CPF é/)
  fala = dela('Claro! Já chamei alguém da equipe para falar com você.', { acao: 'humano' })
  await m.diz('quero falar com gente')
  assert.equal(m.linha().estado, 'humano')
  assert.deepEqual(await m.diz('alo'), [])
  m.fim()
})

test('áudio: só vai para fora se a conta ligou; vira texto na conversa', async () => {
  let idas = 0
  const m = mundo({
    conversa: c => {
      assert.match(JSON.stringify(c), /quero fazer o cadastro/)
      return dela('Oi! Sou o assistente virtual. Vamos lá, preciso destes documentos:', { quer_cadastro: 'sim' })
    },
    ouvir: () => {
      idas++
      return 'Bom dia, quero fazer o cadastro'
    }
  })
  m.robo.configurar({ ligado: true })
  assert.deepEqual(await m.diz({ audio: 1 }), [FALAS.audio])
  assert.equal(idas, 0)
  m.robo.configurar({ audio: true })
  assert.match((await m.diz({ audio: 1 }))[0], /• CNH/)
  assert.equal(idas, 1)
  assert.equal(m.conversas.ouvidos(m.conversas.idDe(ANA)).length, 1)
  m.fim()
})

test('lembrete: um só, de dia, para quem parou no meio', async () => {
  const m = mundo({ paginas: { A: CNH } }),
    dia = h => {
      const d = new Date()
      d.setDate(d.getDate() + 1)
      d.setHours(h, 0, 0, 0)
      return +d
    }
  m.robo.configurar({ ligado: true })
  await m.diz({ foto: 1, id: 'A' })
  await m.diz('digitar')
  const n = m.foram.length,
    quando = t => m.conversas.sql('UPDATE auto SET atualizado=?').run(t)
  quando(dia(10) - 36e5)
  await m.robo.passo(dia(10))
  assert.equal(m.foram.length, n, 'uma hora ainda não')
  quando(dia(23) - 3 * 36e5)
  await m.robo.passo(dia(23))
  assert.equal(m.foram.length, n, 'de noite não')
  quando(dia(10) - 3 * 36e5)
  await m.robo.passo(dia(10))
  await new Promise(r => setTimeout(r, 20))
  assert.equal(m.foram.length, n + 1)
  assert.match(m.foram.at(-1), /falta número de registro/)
  quando(dia(10) - 3 * 36e5)
  await m.robo.passo(dia(10))
  assert.equal(m.foram.length, n + 1)
  m.fim()
})

test('áudio: Groq primeiro, OpenAI de reserva, e pausa quem falhou', async () => {
  const idas = []
  let groq = 200
  const a = new Assistente(
    { GROQ_API_KEY: 'gsk_x', OPENAI_API_KEY: 'sk-x' },
    {
      buscar: async (u, o) => {
        idas.push([new URL(u).host, o.body.get('model'), o.headers.Authorization])
        return u.includes('groq') && groq !== 200 ? new Response('{}', { status: groq }) : new Response('{"text":"oi"}')
      }
    }
  )
  assert.equal(await a.ouvir(Buffer.from('x')), 'oi')
  groq = 429
  assert.equal(await a.ouvir(Buffer.from('x')), 'oi')
  await a.ouvir(Buffer.from('x'))
  assert.deepEqual(
    idas.map(i => i[0]),
    ['api.groq.com', 'api.groq.com', 'api.openai.com', 'api.openai.com']
  )
  assert.deepEqual(idas.at(-1), ['api.openai.com', 'gpt-transcribe', 'Bearer sk-x'])
  assert.match(a.situacao().texto, /Áudio: Groq \(limite de uso atingido\), depois OpenAI/)
  assert.equal(new Assistente({ OPENAI_API_KEY: 'sk-x' }).ouve, true)
  assert.equal(new Assistente({}).ouve, false)
})

test('proprietário: a IA sabe o que chegou e o porquê, "não tenho" vale para um só, e o PIS pode ser escrito', async () => {
  const ANTT =
    'RNTRC 012345678\nTRANSPORTES TERRESTRES\nREGISTRO NACIONAL DE TRANSPORTADOR\nJOSE MODELO SILVA\nCPF 111.444.777-35'
  let fala, c
  const m = mundo({
    paginas: { A: CNH, B: ANTT },
    conversa: x => {
      c = x
      return fala
    }
  })
  m.robo.configurar({ ligado: true })
  fala = dela('Chegou a CNH. Agora me manda a ANTT?')
  await m.diz({ foto: 1, id: 'A' })
  fala = dela('Essa é a ANTT, certinho. Ela está no nome de outra pessoa: você consegue o PIS do dono?')
  assert.deepEqual(await m.diz({ foto: 1, id: 'B' }), [fala.resposta], 'pedir um por vez vale')
  assert.deepEqual(c.acabou_de_mandar, ['ANTT'])
  assert.deepEqual(c.ja_recebidos, ['CNH', 'ANTT'])
  assert.match(c.faltam_documentos.find(d => d.nome === 'CNH do proprietário').porque, /outra pessoa/)
  assert.ok(c.tambem_aceita.includes('número do PIS'))
  assert.doesNotMatch(JSON.stringify(c), /JOSE|111/)
  fala = dela('Sem problema. E a CNH dele, você consegue?', { nao_tem: ['Comprovante de residência'] })
  assert.deepEqual(await m.diz('nao tenho'), [fala.resposta])
  await m.diz('e agora?')
  assert.ok(!c.faltam_documentos.some(d => d.nome.startsWith('Comprovante')))
  assert.ok(c.faltam_documentos.some(d => d.nome === 'CNH do proprietário'))
  fala = dela('Anotei o PIS! E a CNH dele?', { dados: [{ campo: 'número do PIS', valor: '«1»' }] })
  assert.deepEqual(await m.diz('o pis é 12056412502'), [fala.resposta])
  assert.equal(
    m.extracao.historico.obter(m.linha().extracao).fichas[0].secoes[0].campos.find(x => x.nome === 'PIS').valor,
    '12056412502'
  )
  await m.diz('ta')
  assert.ok(!c.faltam_documentos.some(d => d.nome.startsWith('PIS')))
  assert.deepEqual(m.avisos, [])
  m.fim()
})

test('dá para escolher quem conversa primeiro', async () => {
  const idas = [],
    a = new Assistente(
      { GROQ_API_KEY: 'g', ANTHROPIC_API_KEY: 'c' },
      {
        buscar: async u => {
          idas.push(new URL(u).host)
          return u.includes('groq')
            ? new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }))
            : new Response(JSON.stringify({ content: [{ type: 'text', text: '{"resposta":"oi"}' }] }))
        }
      }
    )
  await a.conversar('{}')
  await a.conversar('{}', 'Claude')
  assert.deepEqual(idas, ['api.groq.com', 'api.anthropic.com'])
})

test('resposta com defeito: a IA corrige sabendo o motivo, em vez de sair o texto pronto', async () => {
  let falas = [],
    cs = []
  const m = mundo({
    paginas: { A: CNH },
    conversa: x => {
      cs.push(x)
      return falas.shift()
    }
  })
  m.robo.configurar({ ligado: true })
  falas = [dela('Seu cadastro já está aprovado!'), dela('Chegou a CNH. Tem a ANTT aí?')]
  assert.deepEqual(await m.diz({ foto: 1, id: 'A' }), ['Chegou a CNH. Tem a ANTT aí?'])
  assert.match(cs[1].corrija.problema, /prometer/)
  falas = [dela('Chegou a CNH. Tem a ANTT aí?'), dela('A ANTT é aquele registro de transportador. Você tem ele?')]
  assert.deepEqual(await m.diz('não entendi'), ['A ANTT é aquele registro de transportador. Você tem ele?'])
  assert.match(cs.at(-1).corrija.problema, /mesma mensagem/)
  cs = []
  falas = [
    dela('Anotei!', { dados: [{ campo: 'número de registro', valor: '«1»' }] }),
    dela('Esse número ficou curto, são 11. Dá uma olhada de novo?')
  ]
  assert.deepEqual(await m.diz('é 12345'), ['Esse número ficou curto, são 11. Dá uma olhada de novo?'])
  assert.match(cs[1].corrija.problema, /número de registro/)
  assert.doesNotMatch(JSON.stringify(cs), /12345/)
  assert.deepEqual(m.avisos, [])
  m.fim()
})

test('documento trocado ou vencido vira alerta, sem nome nem número', async () => {
  const ANTT =
    'RNTRC 012345678\nTRANSPORTES TERRESTRES\nREGISTRO NACIONAL DE TRANSPORTADOR\nJOSE MODELO SILVA\nCPF 111.444.777-35'
  let c
  const m = mundo({
    paginas: { A: CNH, B: ANTT },
    conversa: x => {
      c = x
      return dela('A CNH é de uma pessoa e a ANTT é de outra. É isso mesmo?')
    }
  })
  m.robo.configurar({ ligado: true })
  m.chega({ foto: 1, id: 'A' })
  await m.diz({ foto: 1, id: 'B' })
  assert.equal(c.alertas.length, 1)
  assert.match(c.alertas[0], /a ANTT é de outra/)
  assert.doesNotMatch(JSON.stringify(c), /JOSE|CARLOS|111\.444/)
  m.fim()
  assert.deepEqual(
    alertasDe([
      { titulo: 'x', avisos: ['CNH vencida em 01/01/2020.'], secoes: [], documentos: [] },
      { titulo: 'y', avisos: [], secoes: [], documentos: [] }
    ]).map(x => /vencida|2 motoristas/.exec(x)[0]),
    ['2 motoristas', 'vencida']
  )
})

test('o que a equipe ensinou: a IA recebe, e só o que está lá pode sair', async () => {
  const saber = 'Telefone: (12) 99999-0000. Pátio na Rua Modelo, 10. Site https://exemplo.test/jbg. Descarga R$ 50,00.'
  let c, f
  const m = mundo({
    conversa: x => {
      c = x
      return f
    }
  })
  m.robo.configurar({ ligado: true, saber })
  assert.equal(m.robo.situacao().saber, saber)
  f = dela('O telefone é (12) 99999-0000. Você quer se cadastrar?')
  assert.match((await m.diz('qual o telefone de vocês?'))[0], /99999-0000/)
  assert.equal(c.sobre_a_empresa, saber)
  for (const [t, ok] of [
    ['Fica em https://exemplo.test/jbg.', true],
    ['São R$ 50,00.', true],
    ['São R$ 500,00.', false],
    ['Liga no 98888-1111.', false],
    ['Veja https://exemplo.test/outro', false],
    ['Já está liberado!', false]
  ])
    assert.equal(podeSair(t, saber), ok, t)
  assert.equal(podeSair('Liga no (12) 99999-0000'), false)
  m.fim()
})
