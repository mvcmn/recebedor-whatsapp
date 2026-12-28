import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Armazem } from '../src/armazem.js'
import { Conversas } from '../src/conversas.js'
import { completar, DIGITADO } from '../src/digitado.js'
import { Envio } from '../src/envio.js'
import { Extracao } from '../src/extracao.js'
import { Assistente } from '../src/ia.js'
import { montarMotorista } from '../src/motorista.js'
import { FALAS, Robo } from '../src/robo.js'
import { escutar } from '../src/whatsapp.js'

const CPF = '529.982.247-25', JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
const CNH = `CARTEIRA NACIONAL DE HABILITACAO\nNOME\nCARLOS MODELO PEREIRA\nCPF DATA NASCIMENTO\n${CPF} 05/03/1980\nFILIACAO`, LUZ = 'CONTA DE ENERGIA CONSUMO KWH\nCARLOS MODELO PEREIRA\nRUA DAS FLORES, 123\nJARDIM MODELO\n12345-678 JACAREI - SP'
const ANA = '5512990000000@s.whatsapp.net'

function mundo({ ia = {}, paginas = {} } = {}) {
  const p = mkdtempSync(join(tmpdir(), 'robo-')), conversas = new Conversas(p), armazem = new Armazem(p), foram = [], ev = new EventEmitter(), estado = { fase: 'CONECTADO' }, avisos = []
  let n = 0, robo; const envio = new Envio({ conversas, whatsapp: { enviar: async (j, t, id) => { foram.push(t); ev.emit('messages.upsert', { type: 'append', messages: [{ key: { id, remoteJid: j, fromMe: true }, messageTimestamp: Date.now() / 1000 | 0, message: { conversation: t } }] }) } } })
  const base = { conversas, armazem, baixar: m => Buffer.concat([JPG, Buffer.from(m.key.id)]), lerDocumento: async b => [[paginas[b.subarray(4).toString()] ?? 'x']] }
  const extracao = new Extracao(base), assistente = Object.assign(new Assistente({}), ia)
  robo = new Robo({ conversas, armazem, envio, estado, assistente, extracao, criarExtracao: () => new Extracao({ ...base, solta: true }), avisar: t => avisos.push(t), tempos: { texto: 0, arquivo: 0, passo: 1e8 } })
  escutar(ev, { conversas, estado, avisar: t => avisos.push(t), aoChegar: m => robo.chegou(m) })
  const chega = (m, { fromMe = false, jid = ANA, type = 'notify', atras = 0 } = {}) => { const id = m.id ?? `T${++n}`; ev.emit('messages.upsert', { type, messages: [{ key: { id, remoteJid: jid, fromMe }, messageTimestamp: (Date.now() / 1000 | 0) - atras, pushName: 'Ana', message: m.foto ? { imageMessage: { fileLength: 9, mediaKey: Buffer.alloc(32, 7), directPath: '/x' } } : m.audio ? { audioMessage: { seconds: 3 } } : { conversation: m.texto } }] }) }
  const diz = async (m, o) => { chega(typeof m === 'string' ? { texto: m } : m, o); const a = foram.length; await robo.passo(); return foram.slice(a) }
  const linha = () => robo.situacao().lista[0]
  return { conversas, envio, extracao, robo, estado, foram, avisos, chega, diz, linha, fim: () => { robo.parar(); conversas.fechar() } }
}

test('desligado não responde nada; ligado pergunta se é motorista', async () => {
  const m = mundo(); assert.deepEqual(await m.diz('oi'), []); m.robo.configurar({ ligado: true }); await m.robo.passo(); assert.deepEqual(m.foram, [], 'não responde o que chegou antes de ligar')
  assert.deepEqual(await m.diz('oi'), [FALAS.oi]); assert.deepEqual(await m.diz('bom dia'), [], 'cumprimento não é resposta')
  assert.deepEqual(await m.diz('sim'), [FALAS.documentos]); assert.deepEqual(await m.diz('blz já vou mandar'), []); assert.equal(m.linha().estado, 'esperando'); assert.deepEqual(m.avisos, []); m.fim()
})

test('não é motorista: responde outra coisa, chama a equipe e fica quieto', async () => {
  for (const [resposta, ia] of [['não', {}], ['Não, obrigado', {}], ['queria cotar um frete', { querCadastro: async () => 'nao' }]]) {
    const m = mundo({ ia }); m.robo.configurar({ ligado: true }); await m.diz('oi'); assert.deepEqual(await m.diz(resposta), [FALAS.naoE]); assert.equal(m.linha().estado, 'humano'); assert.equal(m.robo.resumo().chamando, 1); assert.deepEqual(await m.diz('alguém aí?'), []); m.fim()
  }
  let m = mundo(); m.robo.configurar({ ligado: true }); await m.diz('oi'); assert.deepEqual(await m.diz('é sobre aquele caminhão azul'), [FALAS.humano], 'sem IA e sem entender: uma pessoa'); m.fim()
  m = mundo({ ia: { querCadastro: async () => 'sim' } }); m.robo.configurar({ ligado: true }); await m.diz('oi'); assert.deepEqual(await m.diz('sou caminhoneiro sim, tenho uma carreta'), [FALAS.documentos]); m.fim()
  m = mundo(); m.robo.configurar({ ligado: true }); assert.deepEqual(await m.diz('Bom dia, quero fazer o cadastro'), [FALAS.documentos], 'já disse: não pergunta'); m.fim()
})

test('conversa inteira: foto, pedido, dado digitado, ficha pronta e nada repetido', async () => {
  const m = mundo({ paginas: { A: CNH, B: LUZ } }); m.robo.configurar({ ligado: true })
  const [r] = await m.diz({ foto: 1, id: 'A' }); assert.match(r, /CNH: .*validade/); assert.match(r, /Comprovante de residência/); assert.equal(m.foram.length, 1)
  const f = () => m.extracao.historico.obter(m.linha().extracao).fichas[0], campo = n => f().secoes.find(s => s.titulo.startsWith('3')).campos.find(c => c.nome === n)
  assert.equal(campo('CPF').valor, CPF); assert.deepEqual(await m.diz('ok'), []); assert.equal(m.extracao.atual, null, 'não mexe na tela')
  const [s] = await m.diz('validade 10/10/2031\ncategoria AE\nmãe: Maria Teste Pereira'); assert.doesNotMatch(s, /validade|categoria/); assert.match(s, /emissão/)
  assert.deepEqual([campo('Vencimento CNH').valor, campo('Categoria CNH').valor, campo('Nome da mãe').valor, campo('Vencimento CNH').conferir, campo('Vencimento CNH').origem], ['10/10/2031', 'AE', 'MARIA TESTE PEREIRA', true, DIGITADO])
  const [t] = await m.diz({ foto: 1, id: 'B' }); assert.doesNotMatch(t, /Comprovante/); assert.equal(campo('Cidade').valor, 'JACAREI'); assert.equal(m.extracao.historico.listar().length, 1, 'a mesma extração')
  // A equipe completa o resto na tela; a proxima mensagem encontra tudo certo.
  const id = m.linha().extracao, e = m.extracao.abrir(id), valores = e.fichas[0].secoes.map(x => x.campos.map(c => ({ valor: c.valor || 'X', conferido: true })))
  m.extracao.salvar({ versao: e.versao, indice: 0, valores }); m.robo.acao(m.linha().contato, 'retomar'); const a = m.foram.length; await m.robo.passo(); assert.deepEqual(m.foram.slice(a), [FALAS.pronto]); assert.equal(m.linha().estado, 'pronto')
  assert.deepEqual(await m.diz('obrigado'), []); assert.equal(campo('Endereço').valor, 'RUA DAS FLORES, 123'); assert.deepEqual(m.avisos, []); m.fim()
})

test('a equipe escreveu no celular: o assistente para; foto ruim três vezes: passa adiante', async () => {
  let m = mundo({ paginas: { A: CNH } }); m.robo.configurar({ ligado: true }); await m.diz('oi'); m.chega({ texto: 'Oi Ana, aqui é o Beto' }, { fromMe: true }); assert.equal(m.linha().motivo, 'a equipe assumiu')
  assert.deepEqual(await m.diz('sim'), []); assert.deepEqual(await m.diz({ foto: 1, id: 'A' }), []); assert.equal(m.robo.resumo().chamando, 0); m.fim()
  m = mundo(); m.robo.configurar({ ligado: true }); const r = []; for (const id of 'ABCDE') r.push(...await m.diz({ foto: 1, id })); assert.equal(r.length, 4); assert.equal(r[3], FALAS.desisto); assert.equal(m.linha().estado, 'humano'); m.fim()
  // Foto ilegivel e depois uma boa: nao cobra mais a primeira.
  m = mundo({ paginas: { B: CNH } }); m.robo.configurar({ ligado: true }); assert.match((await m.diz({ foto: 1, id: 'A' }))[0], /não deu para reconhecer/); assert.doesNotMatch((await m.diz({ foto: 1, id: 'B' }))[0], /não deu para reconhecer/); m.fim()
})

test('quem recebe: escolhidos, bloqueados, mensagem antiga, próprio número e áudio', async () => {
  const m = mundo(); m.robo.configurar({ ligado: true, modo: 'marcados' }); assert.deepEqual(await m.diz('oi'), [])
  const id = m.conversas.idDe(ANA); m.robo.acao(id, 'permitir'); assert.deepEqual(await m.diz({ audio: 1 }), [FALAS.audio]); m.robo.acao(id, 'ignorar'); assert.deepEqual(await m.diz('oi'), [])
  m.robo.configurar({ modo: 'todos' }); assert.deepEqual(await m.diz('oi'), []); assert.deepEqual(await m.diz('oi', { jid: '5511970000000@s.whatsapp.net', atras: 7200 }), [], 'de duas horas atrás'); assert.deepEqual(await m.diz('oi', { jid: '123@g.us' }), [])
  m.conversas.gravarInfo('conta', '5511960000000'); assert.deepEqual(await m.diz('oi', { jid: '5511960000000@s.whatsapp.net' }), []); assert.deepEqual(await m.diz('oi', { jid: '5511970000000@s.whatsapp.net' }), [FALAS.oi]); m.fim()
})

test('falha ao enviar tenta de novo e depois chama uma pessoa; apagar tudo desliga', async () => {
  const m = mundo(); m.robo.configurar({ ligado: true }); m.envio.whatsapp.enviar = async () => { throw new Error('caiu') }
  m.chega({ texto: 'oi' }); for (let i = 0; i < 3; i++) await m.robo.passo(Date.now() + 70_000 * (i + 1)); assert.equal(m.linha().estado, 'humano'); assert.match(m.linha().motivo, /caiu/)
  m.conversas.apagarTudo(); assert.equal(m.robo.config().ligado, false); assert.deepEqual(m.robo.situacao().lista, []); m.fim()
})

test('digitado: número só com conferência, sem adivinhar', () => {
  const ficha = () => montarMotorista({ docs: [{ origem: 'a', arquivo: 'a', dica: '', paginas: [['CERTIFICADO DE LICENCIAMENTO\nCODIGO RENAVAM\nPLACA EXERCICIO\nESPECIE\nCHASSI']] }] }), val = (t, s, n) => completar(ficha(), [t]).secoes.find(x => x.titulo.startsWith(s)).campos.find(c => c.nome === n)?.valor
  assert.equal(val(`meu cpf é ${CPF}`, '3', 'CPF'), CPF); assert.equal(val('cpf 529.982.247-26', '3', 'CPF'), ''); assert.equal(val('meu telefone 12990000000', '3', 'CPF'), '')
  assert.equal(val('placa abc1d23', '2', 'Placa'), 'ABC1D23'); assert.equal(val('nasci em 05/03/1980', '3', 'Data de nascimento'), '05/03/1980'); assert.equal(val('dia 05/03/1980', '3', 'Data de nascimento'), '', 'sem dizer de quê')
  assert.equal(val('cep 12345678', '3', 'CEP'), '12345-678'); assert.equal(val('bairro: centro', '3', 'Bairro'), 'CENTRO'); assert.equal(val('o bairro é perigoso', '3', 'Bairro'), '', 'frase solta não é dado')
})

test('campo em dúvida: pede; digitado ou outra foto igual resolve; o resto vai escrito para a equipe', async () => {
  const doc = (n, a, ...p) => ({ origem: n, arquivo: a, dica: '', paginas: [p] }), mot = f => f.secoes.find(s => s.titulo.startsWith('3')), nome = f => mot(f).campos.find(c => c.nome === 'Nome')
  const OUTRA = CNH.replace('CARLOS', 'CARLUS'), uma = montarMotorista({ docs: [doc('a', 'a', CNH, OUTRA)] }); assert.equal(nome(uma).conferir, true)
  const duas = montarMotorista({ docs: [doc('a', 'a', CNH, OUTRA), doc('b', 'b', CNH, CNH)] }); assert.deepEqual([nome(duas).valor, nome(duas).conferir], ['CARLOS MODELO PEREIRA', undefined], 'a segunda foto tirou a dúvida')
  completar(uma, ['Nome: Carlos Modelo Pereira']); assert.deepEqual([nome(uma).valor, nome(uma).origem], ['CARLOS MODELO PEREIRA', DIGITADO])
  const v = montarMotorista({ docs: [doc('c', 'c', 'CERTIFICADO DE LICENCIAMENTO\nCODIGO RENAVAM\nESPECIE\nCHASSI')] }); completar(v, ['cor: branca\n3 eixos\nano modelo: 2021\nmodelo: volvo/fh 540'])
  assert.deepEqual(['Cor predominante', 'Eixos', 'Ano modelo', 'Modelo'].map(n => v.secoes.find(s => s.titulo.startsWith('2')).campos.find(c => c.nome === n).valor), ['BRANCA', '3', '2021', 'VOLVO/FH 540'])
})
