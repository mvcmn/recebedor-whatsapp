import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, existsSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, request } from 'node:http'
import { EventEmitter } from 'node:events'
import { Conversas } from '../src/whatsapp/conversas.js'
import { Armazem } from '../src/armazenamento/armazem.js'
import { Extracao } from '../src/extracao/extracao.js'
import { Portal, paraTransportes } from '../src/portal/portal.js'
import { Contas } from '../src/contas/contas.js'
import { criarPainel } from '../src/tela/servidor.js'
import { escutar } from '../src/whatsapp/conexao.js'
import { acharCampos } from '../src/portal/campos.js'
import { cpfValido, dataValida } from '../src/documentos/validadores.js'

const CPF = '529.982.247-25' // numero de exemplo, so com digitos conferidos
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('foto')])
const NUM = '5512991234567',
  JID = `${NUM}@s.whatsapp.net`,
  ID = '551291234567'
const seg = (dia, h = 12) => Math.floor(new Date(2026, 11, dia, h).getTime() / 1000)
const AGORA = new Date(2026, 11, 22, 13).getTime()
const m = (id, dia, message, key = {}, h) => ({
  key: { id, remoteJid: JID, fromMe: false, ...key },
  messageTimestamp: seg(dia, h),
  pushName: 'Perfil',
  message
})
const texto = t => ({ conversation: t }),
  foto = { imageMessage: { caption: 'CNH', fileLength: 8, mediaKey: Buffer.alloc(32, 7), directPath: '/x' } }
const pasta = () => mkdtempSync(join(tmpdir(), 'rec-'))
const TODOS = ['mensagem', 'imagem', 'documento']

test('contatos: nome salvo vale mais que o do perfil; grupo e status ficam de fora', () => {
  const c = new Conversas(pasta())
  c.receberMensagem(m('1', 21, texto('oi')), AGORA)
  assert.equal(c.contatos()[0].nome, 'Perfil')
  c.receberContato({ id: JID, name: 'Motorista José' })
  c.receberContato({ id: JID, notify: 'Zé' })
  c.receberContato({ id: '1203@g.us', name: 'Grupo' })
  c.receberContato({ id: 'status@broadcast' })
  assert.deepEqual(
    c.contatos().map(x => x.nome),
    ['Motorista José']
  )
  assert.equal(c.contatos()[0].numero, NUM)
})
test('código oculto (@lid) e telefone viram uma pessoa só, sem perder mensagem', () => {
  const c = new Conversas(pasta())
  c.receberContato({ id: '99@lid', name: 'José' })
  c.receberMensagem(m('1', 20, texto('a'), { remoteJid: '99@lid' }), AGORA)
  c.receberMensagem(m('2', 21, texto('b')), AGORA)
  assert.equal(c.contatos().length, 2)
  c.ligarLid('99@lid', JID)
  c.receberMensagem(m('3', 21, texto('c'), { remoteJid: '99@lid' }), AGORA)
  assert.equal(c.contatos().length, 1)
  assert.equal(c.contatos()[0].total, 3)
  assert.equal(c.contatos()[0].nome, 'José')
})
test('período inclui o dia inteiro e respeita tipo, contato e quem enviou', () => {
  const c = new Conversas(pasta())
  c.receberMensagem(m('a', 19, texto('antes'), {}, 23), AGORA)
  c.receberMensagem(m('b', 20, texto('cedo'), {}, 0), AGORA)
  c.receberMensagem(m('c', 21, foto, {}, 23), AGORA)
  c.receberMensagem(m('d', 22, texto('depois'), {}, 0), AGORA)
  c.receberMensagem(m('e', 20, texto('minha'), { fromMe: true }), AGORA)
  const b = o => c.buscar({ contatos: [ID], de: '2026-12-20', ate: '2026-12-21', tipos: TODOS, ...o }).map(x => x.id)
  assert.deepEqual(b(), ['b', 'c'])
  assert.deepEqual(b({ minhas: true }), ['b', 'e', 'c'])
  assert.deepEqual(b({ tipos: ['imagem'] }), ['c'])
  assert.deepEqual(b({ contatos: ['outro'] }), [])
  assert.throws(() => b({ de: '2026-12-22' }), /data final/)
  assert.throws(() => b({ contatos: [] }), /contato/)
})
test('mensagens para o próprio número aparecem sem marcar nada, e não viram telefone do motorista', () => {
  const c = new Conversas(pasta())
  c.gravarInfo('conta', NUM)
  c.receberMensagem(m('a', 20, foto, { fromMe: true }), AGORA)
  c.receberMensagem(m('b', 20, foto, { fromMe: true, remoteJid: '5511988887777@s.whatsapp.net' }), AGORA)
  const b = id => c.buscar({ contatos: [id], de: '2026-12-20', ate: '2026-12-20', tipos: TODOS }).length
  assert.deepEqual([b(ID), b('551188887777'), c.numeroDe(ID)], [1, 0, ''])
})
test('histórico, repetição, limite de dias, exclusão e "apagar tudo"', () => {
  const p = pasta(),
    c = new Conversas(p, { dias: 36500 }),
    ev = new EventEmitter(),
    estado = {}
  escutar(ev, { conversas: c, estado, avisar: t => assert.fail(t) })
  const h = {
    contacts: [{ id: JID, name: 'José' }],
    messages: [m('1', 20, texto('oi')), m('2', 20, foto)],
    progress: 40
  }
  ev.emit('messaging-history.set', h)
  ev.emit('messaging-history.set', h)
  assert.equal(c.resumo().mensagens, 2)
  assert.equal(c.info('historico'), '1')
  assert.equal(estado.historico, 40)
  ev.emit('messages.update', [{ key: { id: '1', remoteJid: JID }, update: { message: null } }])
  assert.equal(c.resumo().mensagens, 1)
  assert.equal(new Conversas(pasta(), { dias: 1 }).receberMensagem(m('x', 1, texto('velha')), AGORA), false)
  c.apagarTudo()
  assert.deepEqual({ ...c.resumo() }, { contatos: 0, mensagens: 0, desde: null })
})
test('extração: baixa só o escolhido, guarda o original, e uma falha não para as outras', async () => {
  const p = pasta(),
    c = new Conversas(p),
    a = new Armazem(p),
    pedidos = []
  c.receberMensagem(m('1', 20, texto(`Nome: José da Silva\nCPF: ${CPF}`)), AGORA)
  c.receberMensagem(m('2', 20, foto), AGORA)
  c.receberMensagem(m('3', 21, { documentMessage: { fileName: 'virus.pdf', fileLength: 5 } }), AGORA)
  c.receberMensagem(m('9', 20, foto, { remoteJid: '5511988887777@s.whatsapp.net' }), AGORA)
  const x = new Extracao({
    conversas: c,
    armazem: a,
    lerDocumento: async () => [['Data de Nascimento: 05/03/1990']],
    baixar: async o => {
      pedidos.push(o)
      return o.message.imageMessage ? JPG : Buffer.from('MZ')
    }
  })
  x.iniciar({ contatos: [ID], de: '2026-12-20', ate: '2026-12-21', tipos: TODOS })
  assert.throws(() => x.iniciar({}), /andamento/)
  await x.fim
  assert.equal(pedidos.length, 2)
  assert.equal(Buffer.from(pedidos[0].message.imageMessage.mediaKey).length, 32)
  assert.equal(pedidos[0].key.id, '2')
  assert.equal(x.itens.length, 3)
  assert.match(x.itens[2].erro, /tipo não aceito/)
  assert.equal(statSync(a.caminho(a.documentos[0])).mode & 0o777, 0o600)
  const [f] = await x.ler(
    x.itens.map(i => i.id),
    'colaborador'
  )
  assert.equal(f.campos['Nome Completo'].valor, 'José da Silva')
  assert.equal(f.campos.CPF.valor, CPF)
  assert.equal(f.campos['Data de Nascimento'].valor, '05/03/1990')
  assert.equal(f.campos['Data de Nascimento'].origem, 'imagem')
})
test('fotos sem nome ganham número, e a ficha diz o arquivo de cada uma, mesmo a que não deu para ler', async () => {
  const p = pasta(),
    c = new Conversas(p),
    a = new Armazem(p)
  for (const id of ['1', '2', '3']) c.receberMensagem(m(id, 21, foto), AGORA)
  let n = 0
  const bytes = ['um', 'dois', 'tres']
  const x = new Extracao({
    conversas: c,
    armazem: a,
    baixar: () => Buffer.concat([JPG, Buffer.from(bytes[n++])]),
    lerDocumento: async b => {
      if (b.toString().endsWith('tres')) throw new Error('ruim')
      return [['Nome: Joana da Silva']]
    }
  })
  x.iniciar({ contatos: [c.contatos()[0].id], de: '2026-12-21', ate: '2026-12-21', tipos: TODOS })
  await x.fim
  for (const modo of ['motorista', 'colaborador']) {
    const [f] = await x.ler(
      x.itens.map(i => i.id),
      modo
    )
    assert.deepEqual(
      f.documentos.map(d => d.origem),
      ['imagem (1)', 'imagem (2)', 'imagem (3)']
    )
    assert.deepEqual(
      f.documentos.map(d => d.arquivo),
      x.itens.map(i => i.arquivo)
    )
  }
})
test('histórico: guarda fichas, correções e envio; não lê a mesma foto duas vezes; apagar limpa o disco', async () => {
  const p = pasta(),
    a = new Armazem(p)
  let c = new Conversas(p),
    lidas = 0
  const cnh = (n, cpf) =>
    `CARTEIRA NACIONAL DE HABILITACAO\nNOME\n${n}\nCPF DATA NASCIMENTO\n${cpf} 05/03/1980\nFILIACAO`
  const textos = [cnh('CARLOS MODELO PEREIRA', CPF), cnh('MARCOS TESTE OLIVEIRA', '111.444.777-35')]
  for (const id of ['1', '2']) c.receberMensagem(m(id, 21, foto), AGORA)
  let n = 0
  const abrir = () =>
    new Extracao({
      conversas: c,
      armazem: a,
      baixar: () => Buffer.concat([JPG, Buffer.from(String(n++))]),
      lerDocumento: async b => {
        lidas++
        return [[textos[+b.toString().at(-1)]]]
      }
    })
  let x = abrir()
  x.iniciar({ contatos: [c.contatos()[0].id], de: '2026-12-21', ate: '2026-12-21', tipos: TODOS })
  await x.fim
  const f = await x.ler(x.itens.map(i => i.id))
  assert.deepEqual(
    f.map(y => y.titulo),
    ['CARLOS MODELO PEREIRA', 'MARCOS TESTE OLIVEIRA']
  )
  const id = x.atual,
    j = f[0].secoes.findIndex(s => s.titulo.startsWith('3')),
    k = f[0].secoes[j].campos.findIndex(q => q.nome === 'Cidade'),
    valores = []
  ;(valores[j] = [])[k] = { valor: 'JACAREI' }
  x.salvar({ versao: 1, indice: 0, valores })
  {
    // conferir fica salvo, da para desfazer, e mudar o valor pede para conferir de novo
    const nome = f[0].secoes[j].campos.findIndex(y => y.nome === 'Nome'),
      campo = () => x.historico.obter(id).fichas[0].secoes[j].campos[nome],
      marca = v => {
        const l = []
        ;(l[j] = [])[nome] = v
        x.salvar({ versao: 1, indice: 0, valores: l })
      },
      valor = campo().valor
    marca({ valor, conferido: true })
    assert.equal(campo().conferido, true)
    marca({ valor, conferido: false })
    assert.equal(campo().conferido, false)
    marca({ valor, marcado: true })
    assert.equal(campo().conferir, true, 'posto em duvida fica amarelo')
    marca({ valor: ' ', conferido: true })
    assert.equal(campo().conferido, false)
    marca({ valor, conferido: true })
  }
  x.enviada(1, 1, { id: 9, documentos: 1 })
  assert.throws(() => x.salvar({ versao: 7, indice: 0, valores }), /mudaram/)
  c.fechar()
  c = new Conversas(p)
  x = abrir() // religou o programa
  assert.equal(x.atual, id)
  let e = x.abrir(id)
  assert.equal(e.fichas[0].secoes[j].campos[k].valor, 'JACAREI')
  assert.equal(e.fichas[1].enviada.id, 9)
  await x.ler(x.itens.map(i => i.id))
  assert.equal(lidas, 2)
  const [um, dois] = x.itens.map(i => i.arquivo),
    contato = x.itens[0].contato
  e = await x.separar({ contato, versao: 2, grupos: [[um, dois]] })
  assert.equal(e.fichas.length, 1)
  await assert.rejects(x.separar({ contato, versao: 3, grupos: [[um]] }), /sem pessoa/)
  e = await x.separar({ contato, versao: 3, grupos: [[um], [dois]] })
  assert.equal(e.fichas.length, 2)
  x.enviada(4, 0, { id: 10 })
  await assert.rejects(x.separar({ contato, versao: 4, grupos: [[um, dois]] }), /já foi enviada/)
  assert.equal(x.historico.listar()[0].fichas[0].enviada, true)
  x.apagar(id)
  assert.equal(x.historico.listar().length, 0)
  assert.equal(a.documentos.length, 0)
  assert.equal(x.atual, null)
})
test('leitura adiantada: começa sozinha, não lê duas vezes, e apagar no meio não quebra', async () => {
  const p = pasta(),
    c = new Conversas(p),
    a = new Armazem(p)
  let n = 0,
    lidas = 0
  for (const id of ['1', '2', '3', '4']) c.receberMensagem(m(id, 21, foto), AGORA)
  const x = new Extracao({
      conversas: c,
      armazem: a,
      baixar: () => Buffer.concat([JPG, Buffer.from(String(n++))]),
      lerDocumento: async () => {
        lidas++
        await new Promise(r => setTimeout(r, 15))
        return [['x']]
      }
    }),
    pedido = { contatos: [c.contatos()[0].id], de: '2026-12-21', ate: '2026-12-21', tipos: TODOS }
  x.iniciar(pedido)
  await x.fim
  await new Promise(r => setTimeout(r, 25))
  assert.ok(lidas >= 1)
  assert.equal(x.adiantados().total, 4)
  const f = x.ler(x.itens.map(i => i.id))
  await f
  assert.equal(lidas, 4)
  assert.equal(x.adiantados(), null)
  x.apagarTudo()
  a.apagarTudo()
  n = 0
  x.iniciar(pedido)
  await x.fim
  x.apagarTudo()
  a.apagarTudo()
  await new Promise(r => setTimeout(r, 60))
  assert.equal(lidas, 5, 'só a que já tinha começado')
  assert.equal(x.emLeitura.size, 0)
  assert.equal(c.db.prepare('SELECT count(*) n FROM leituras').get().n, 0, 'nada volta depois de apagar')
})
test('foto que não é documento fica fora da ficha, mas aparece e pode ser posta de volta', async () => {
  const p = pasta(),
    c = new Conversas(p),
    a = new Armazem(p)
  let n = 0
  for (const id of ['1', '2']) c.receberMensagem(m(id, 21, foto), AGORA)
  const x = new Extracao({
    conversas: c,
    armazem: a,
    baixar: () => Buffer.concat([JPG, Buffer.from(String(n++))]),
    lerDocumento: async b => [
      [
        b.toString().endsWith('0')
          ? `CARTEIRA NACIONAL DE HABILITACAO\nNOME\nCARLOS MODELO PEREIRA\nCPF\n${CPF}\nFILIACAO`
          : 'SCANIA'
      ]
    ]
  })
  x.iniciar({ contatos: [c.contatos()[0].id], de: '2026-12-21', ate: '2026-12-21', tipos: TODOS })
  await x.fim
  await x.ler(x.itens.map(i => i.id))
  let e = x.historico.obter(x.atual)
  const [cnh, caminhao] = x.itens.map(i => i.arquivo),
    contato = x.itens[0].contato
  assert.deepEqual(e.fichas[0].chaves, [cnh])
  assert.deepEqual(
    e.ignorados.map(d => d.arquivo),
    [caminhao]
  )
  await assert.rejects(x.separar({ contato, versao: 1, grupos: [[cnh]] }), /sem pessoa/)
  e = await x.separar({ contato, versao: 1, grupos: [[cnh, caminhao]] })
  assert.equal(e.fichas[0].documentos.length, 2)
  assert.deepEqual(e.ignorados, [])
  e = await x.separar({ contato, versao: 2, grupos: [[cnh]], ignorados: [caminhao] })
  assert.equal(e.ignorados.length, 1)
})
test('apagar um documento: saem os dados dele, fica o que foi digitado, e o arquivo some do disco', async () => {
  const p = pasta(),
    c = new Conversas(p),
    a = new Armazem(p)
  let n = 0
  for (const id of ['1', '2', '3']) c.receberMensagem(m(id, 21, foto), AGORA)
  const luz =
      'CONTA DE ENERGIA CONSUMO KWH\nCARLOS MODELO PEREIRA\nRUA DAS FLORES, 123\nJARDIM MODELO\n12345-678 JACAREI - SP',
    textos = [`CARTEIRA NACIONAL DE HABILITACAO\nNOME\nCARLOS MODELO PEREIRA\nCPF\n${CPF}\nFILIACAO`, luz, 'SCANIA']
  const x = new Extracao({
    conversas: c,
    armazem: a,
    baixar: () => Buffer.concat([JPG, Buffer.from(String(n++))]),
    lerDocumento: async b => [[textos[+b.toString().at(-1)]]]
  })
  x.iniciar({ contatos: [c.contatos()[0].id], de: '2026-12-21', ate: '2026-12-21', tipos: TODOS })
  await x.fim
  await x.ler(x.itens.map(i => i.id))
  const [cnh, conta, caminhao] = x.itens.map(i => i.arquivo),
    contato = x.itens[0].contato,
    le = () => x.historico.obter(x.atual),
    campo = q =>
      le()
        .fichas[0].secoes.find(s => s.titulo.startsWith('3'))
        .campos.find(y => y.nome === q)
  const muda = (q, v) =>
    x.salvar({
      versao: le().versao,
      indice: 0,
      valores: le().fichas[0].secoes.map(s => s.campos.map(y => (s.titulo.startsWith('3') && y.nome === q ? v : null)))
    })
  assert.equal(campo('Cidade').valor, 'JACAREI')
  muda('Bairro', { valor: 'CENTRO' })
  muda('CPF', { valor: CPF, conferido: true })
  muda('Cidade', { valor: 'JACAREI', conferido: true })
  let e = await x.apagarDocumento({ contato, versao: le().versao, arquivo: conta })
  assert.equal(campo('Cidade').valor, '', 'conferido, mas veio do que foi apagado')
  assert.equal(campo('Bairro').valor, 'CENTRO')
  assert.equal(campo('CPF').conferido, true)
  assert.match(campo('CPF').origem, /imagem \(1\)$/)
  assert.ok(!a.obter(conta))
  assert.equal(e.itens.length, 2)
  assert.equal(e.ignorados.length, 1)
  e = await x.apagarDocumento({ contato, versao: e.versao, arquivo: caminhao })
  assert.equal(e.ignorados.length, 0)
  assert.equal(e.fichas.length, 1)
  await assert.rejects(x.apagarDocumento({ contato, versao: e.versao, arquivo: caminhao }), /não está mais/)
  x.enviada(e.versao, 0, { id: 1 })
  await assert.rejects(x.apagarDocumento({ contato, versao: e.versao, arquivo: cnh }), /já foi enviada/)
  assert.ok(a.obter(cnh))
  const q = le()
  delete q.fichas[0].enviada
  x.historico.gravar(x.atual, q)
  e = await x.apagarDocumento({ contato, versao: e.versao, arquivo: cnh })
  assert.equal(e.fichas, null)
  assert.equal(a.documentos.length, 0)
})
test('contatos diferentes nunca se misturam, nem com documentos ilegíveis ou iguais', async () => {
  const p = pasta(),
    c = new Conversas(p),
    a = new Armazem(p)
  let n = 0
  for (let i = 0; i < 5; i++)
    for (const j of [1, 2])
      c.receberMensagem(m(`${i}${j}`, 21, foto, { remoteJid: `551299000000${i}@s.whatsapp.net` }), AGORA)
  const x = new Extracao({
    conversas: c,
    armazem: a,
    baixar: () => Buffer.concat([JPG, Buffer.from(String(n++))]),
    lerDocumento: async () => [['nada legivel']]
  })
  x.iniciar({ contatos: c.contatos().map(y => y.id), de: '2026-12-21', ate: '2026-12-21', tipos: TODOS })
  await x.fim
  const f = await x.ler(x.itens.map(i => i.id))
  assert.equal(f.length, 5)
  assert.equal(new Set(f.map(y => y.contato)).size, 5)
  for (const y of f)
    assert.deepEqual(
      y.documentos.map(d => d.arquivo).sort(),
      x.itens
        .filter(i => i.contato === y.contato)
        .map(i => i.arquivo)
        .sort()
    )
})
test('campos: só entra o que passa na conferência', () => {
  assert.ok(cpfValido(CPF))
  assert.ok(!cpfValido('529.982.247-24'))
  assert.ok(!cpfValido('111.111.111-11'))
  assert.equal(dataValida('31/02/2000'), null)
  assert.equal(dataValida('5/3/1990'), '05/03/1990')
  const v = t =>
    Object.fromEntries(Object.entries(acharCampos([{ texto: t, origem: 'x' }]).campos).map(([k, y]) => [k, y.valor]))
  assert.deepEqual(v('oi, tudo bem? nome: ok'), {})
  assert.deepEqual(v('me liga 52998224725'), {}) // 11 digitos soltos podem ser telefone
  assert.equal(v('meu cpf e 52998224725').CPF, CPF)
  assert.deepEqual(v('Cargo: Motorista\nCEP: 12245-000\nUF: SP\nE-mail: a@b.com.br\nÓrgão Emissor: SSP'), {
    Cargo: 'Motorista',
    CEP: '12245-000',
    UF: 'SP',
    'E-mail': 'a@b.com.br',
    'Órgão Emissor RG': 'SSP'
  })
  assert.match(acharCampos([{ texto: `CPF ${CPF} CPF 111.444.777-35`, origem: 'x' }]).avisos[0], /2 CPFs/)
})
test('Portal: entra, manda a planilha em rascunho e recusa endereço de fora', async t => {
  let recebido
  const srv = createServer(async (q, r) => {
    const b = []
    for await (const p of q) b.push(p)
    const corpo = Buffer.concat(b),
      ac = new URL(q.url, 'http://x').searchParams.get('action')
    if (ac === 'user_login') {
      const j = JSON.parse(corpo)
      return r.end(
        JSON.stringify(
          j.password === 'certa'
            ? { success: true, token: 'tk', user: { name: 'RH' } }
            : { success: false, error: 'Credenciais inválidas' }
        )
      )
    }
    recebido = { ac, auth: q.headers.authorization, corpo: corpo.toString() }
    r.end(JSON.stringify({ success: true, data: { adicionadas: 1, com_pendencias: 1, nao_adicionadas: [] } }))
  }).listen(0, '127.0.0.1')
  await new Promise(r => srv.once('listening', r))
  t.after(() => srv.close())
  const p = new Portal(`http://127.0.0.1:${srv.address().port}/api.php`)
  await assert.rejects(p.enviar([{ 'Nome Completo': 'A B' }]), /Entre/)
  await assert.rejects(p.entrar('a', 'errada'), /inválidas/)
  await p.entrar('a', 'certa')
  await assert.rejects(p.enviar([{ CPF }]), /nome completo/)
  assert.equal((await p.enviar([{ 'Nome Completo': 'José & Cia <x>', CPF }])).adicionadas, 1)
  assert.equal(recebido.ac, 'colaboradores_importacao_enviar')
  assert.equal(recebido.auth, 'Bearer tk')
  assert.ok(recebido.corpo.includes('José &amp; Cia &lt;x&gt;'))
  assert.throws(() => new Portal('https://portal.jbglog.com.br/api.php'), /local/)
})
test('ficha de motorista vira o formato de Transportes, com as correções da tela', () => {
  const r = paraTransportes([
    {
      titulo: '1. Fornecedor / Proprietário',
      campos: { Pessoa: 'Física', CPF, 'Nome / Razão social': 'JOSE' },
      estado: { 'Nome / Razão social': 'conferir', CEP: 'manual' }
    },
    { titulo: '2. Veículo (cavalo ou caminhão)', campos: { Placa: 'ABC1D23', Tipo: 'TRACAO CAMINHAO TRATOR' } },
    { titulo: '2. Veículo (carreta)', campos: { Placa: 'ABC1D24' } },
    { titulo: '2. Veículo (carreta)', campos: { Placa: 'ABC1D25' } },
    { titulo: '3. Motorista', campos: { WhatsApp: '12999990000' } },
    {
      titulo: '4. Vale-pedágio (PAMCARD)',
      campos: { 'Números das notas': '1111/2222', 'Emissor da TAG': 'Sem Parar', 'Número da TAG': '123456' }
    }
  ])
  const { estado, ...so } = r
  assert.deepEqual(so, {
    proprietario: { documento: CPF, nome: 'JOSE' },
    proprietario_carreta: {},
    veiculos: [
      {
        categoria: 'CAVALO',
        placa: 'ABC1D23',
        tipo: 'TRACAO CAMINHAO TRATOR',
        tag_emissor: 'SEM_PARAR',
        tag_numero: '123456'
      },
      { categoria: 'CARRETA', placa: 'ABC1D24' },
      { categoria: 'CARRETA', placa: 'ABC1D25' }
    ],
    motorista: {},
    vale: { notas: '1111/2222' }
  })
  assert.deepEqual(estado.proprietario, { nome: 'conferir', cep: 'manual' })
  assert.equal(estado.veiculos.length, 3)
  assert.equal(
    paraTransportes([{ titulo: '2. Veículo', campos: { Placa: 'ABC1D23', Tipo: 'CARGA CAMINHAO' } }]).veiculos[0]
      .categoria,
    'CAMINHAO'
  )
})

// Portal de mentira com tres contas. `contas` pode mudar no meio do teste.
async function portalFalso(t) {
  const contas = {
      ana: { id: 1, name: 'Ana', role: 'admin' },
      bia: { id: 2, name: 'Bia', role: 'master' },
      rui: { id: 3, name: 'Rui', role: 'user' },
      leo: { id: 4, name: 'Leo', role: 'user', perfil: { code: 'ADMIN', nivel: 'ADMIN' } }
    },
    saidas = []
  const srv = createServer(async (q, r) => {
    const b = []
    for await (const x of q) b.push(x)
    const ac = new URL(q.url, 'http://x').searchParams.get('action'),
      quem = q.headers.authorization?.slice(7)
    const fim = o => r.end(JSON.stringify(o))
    if (ac === 'user_login') {
      const j = JSON.parse(Buffer.concat(b))
      return fim(
        contas[j.email] && j.password === 'certa'
          ? { success: true, token: j.email, user: contas[j.email] }
          : { success: false, error: 'Credenciais inválidas' }
      )
    }
    if (ac === 'user_logout') {
      saidas.push(quem)
      return fim({ success: true })
    }
    fim(contas[quem] ? { success: true, data: contas[quem] } : { success: false, error: 'Autenticação necessária' })
  }).listen(0, '127.0.0.1')
  await new Promise(r => srv.once('listening', r))
  t.after(() => srv.close())
  return { contas, saidas, url: `http://127.0.0.1:${srv.address().port}/api.php` }
}
async function painel(t, p = pasta()) {
  const pf = await portalFalso(t),
    ligados = []
  const criarWhatsapp = ({ pastaSessao, estado }) => ({
    conectar: async () => {
      ligados.push(pastaSessao)
      Object.assign(estado, { fase: 'QR', qr: 'qr de ' + pastaSessao })
    },
    parar: async () => {},
    baixar: () => JPG
  })
  const contas = new Contas(p, { criarWhatsapp, criarPortal: () => new Portal(pf.url), lerDocumento: async () => [] })
  const srv = criarPainel({ contas, porta: 0 })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  t.after(() => srv.close())
  const porta = srv.address().port,
    base = `http://127.0.0.1:${porta}`
  const post = (u, c = {}, h = {}) =>
    fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(c) })
  const entrar = async e => {
    const r = await post('/entrar', { email: e, senha: 'certa' })
    assert.equal(r.status, 200, await r.text())
    return { Cookie: r.headers.get('set-cookie').split(';')[0] }
  }
  return {
    ...pf,
    p,
    ligados,
    contas: contas,
    papeis: pf.contas,
    porta,
    base,
    post,
    entrar,
    get: (u, h = {}) => fetch(base + u, { headers: h })
  }
}

test('painel: pede login, recusa outro site e apaga arquivos do disco', async t => {
  const k = await painel(t)
  assert.equal((await k.get('/')).status, 200)
  for (const u of ['/estado', '/contatos', '/itens', '/arquivo/x']) assert.equal((await k.get(u)).status, 401)
  for (const u of ['/extrair', '/apagar', '/reconectar', '/assumir', '/planilha', '/portal/enviar'])
    assert.equal((await k.post(u)).status, 401)
  assert.equal((await k.post('/entrar', { email: 'ana', senha: 'errada' })).status, 400)
  const ana = await k.entrar('ana'),
    a = k.contas.abrir(1).armazem,
    d = a.guardar(JPG)
  assert.ok((await (await k.get('/estado', ana)).json()).qr.startsWith('data:image/png'))
  assert.equal((await k.get(`/arquivo/${d.id}`, ana)).headers.get('content-type'), 'image/jpeg')
  assert.equal((await k.get('/arquivo/..%2Findice.json', ana)).status, 404)
  assert.equal(
    await new Promise(r =>
      request({ port: k.porta, host: '127.0.0.1', path: '/contatos', headers: { Host: 'mal.com', ...ana } }, y => {
        y.resume()
        r(y.statusCode)
      }).end()
    ),
    403
  )
  assert.equal((await k.post('/apagar', {}, { Origin: 'http://mal.com', ...ana })).status, 403)
  assert.ok(existsSync(a.caminho(d)))
  assert.equal((await k.post('/apagar', {}, ana)).status, 200)
  assert.ok(!existsSync(a.caminho(d)))
})
test('duas contas: cada uma com seu QR, contatos e arquivos; apagar numa não mexe na outra', async t => {
  const k = await painel(t),
    r = await k.post('/entrar', { email: 'rui', senha: 'certa' })
  assert.equal(r.status, 400)
  assert.match((await r.json()).erro, /administrador/)
  assert.deepEqual(k.saidas, ['rui'])
  const ana = await k.entrar('ana'),
    bia = await k.entrar('bia'),
    json = async (u, h) => (await k.get(u, h)).json()
  assert.equal(k.ligados.length, 2)
  const [ea, eb] = [await json('/estado', ana), await json('/estado', bia)]
  assert.notEqual(ea.qr, eb.qr)
  assert.deepEqual([ea.portal, eb.portal], ['Ana', 'Bia'])
  k.contas.abrir(1).conversas.receberMensagem(m('1', 21, foto), AGORA)
  assert.equal((await json('/contatos', ana)).length, 1)
  assert.equal((await json('/contatos', bia)).length, 0)
  const pedido = { contatos: [(await json('/contatos', ana))[0].id], de: '2026-12-21', ate: '2026-12-21', tipos: TODOS }
  assert.equal((await (await k.post('/extrair', pedido, bia)).json()).total, 0)
  assert.equal((await (await k.post('/extrair', pedido, ana)).json()).total, 1)
  await k.contas.abrir(1).extracao.fim
  const [i] = await json('/itens', ana)
  assert.ok(i.arquivo)
  assert.deepEqual(await json('/itens', bia), [])
  assert.equal((await k.get('/arquivo/' + i.arquivo, ana)).status, 200)
  assert.equal((await k.get('/arquivo/' + i.arquivo, bia)).status, 404)
  const so = await (await k.post('/apagar', {}, ana)).json()
  assert.deepEqual(so, { extracoes: 1, documentos: 1 })
  assert.equal((await json('/contatos', ana)).length, 1, 'os contatos ficam')
  assert.deepEqual(await json('/historico', ana), [])
  assert.equal((await k.get('/arquivo/' + i.arquivo, ana)).status, 404)
  await k.post('/apagar', { tudo: true }, bia)
  assert.equal((await json('/contatos', ana)).length, 1)
  await k.post('/sair', {}, ana)
  assert.equal((await k.get('/estado', ana)).status, 401)
  assert.equal((await k.get('/estado', bia)).status, 200)
  assert.equal(k.contas.abertas.size, 2, 'sair fecha a tela, não o WhatsApp')
  assert.equal((await json('/contatos', await k.entrar('ana'))).length, 1)
})
test('quem deixa de ser admin perde o acesso; Portal fora do ar não derruba', async t => {
  const k = await painel(t),
    ana = await k.entrar('ana'),
    velha = () => {
      for (const s of k.contas.sessoes.values()) s.conferidaEm = 0
    }
  velha()
  assert.equal((await k.get('/contatos', ana)).status, 200)
  const [s] = k.contas.sessoes.values(),
    url = s.portal.url
  s.portal.url = 'http://127.0.0.1:1/'
  velha()
  assert.equal((await k.get('/contatos', ana)).status, 200)
  s.portal.url = url
  k.papeis.ana.role = 'user'
  velha()
  assert.equal((await k.get('/contatos', ana)).status, 401)
  assert.equal((await k.get('/contatos', await k.entrar('leo'))).status, 200) // admin pelo perfil
  assert.throws(() => k.contas.abrir('../1'), /inválida/)
})
test('conexão da versão antiga só passa para uma conta quando ela pede, e uma vez só', async t => {
  const p = pasta(),
    velho = new Conversas(p)
  velho.receberMensagem(m('1', 21, texto('oi')), AGORA)
  velho.fechar()
  mkdirSync(join(p, 'sessao'))
  writeFileSync(join(p, 'sessao', 'creds.json'), '{"me":{"id":"1"}}')
  const d = new Armazem(p).guardar(JPG)
  const k = await painel(t, p),
    ana = await k.entrar('ana'),
    bia = await k.entrar('bia'),
    json = async (u, h) => (await k.get(u, h)).json()
  assert.equal((await json('/estado', ana)).antiga, true)
  assert.equal((await json('/contatos', ana)).length, 0)
  assert.equal((await k.post('/assumir', {}, ana)).status, 200)
  assert.equal((await json('/contatos', ana)).length, 1)
  assert.equal((await k.get('/arquivo/' + d.id, ana)).status, 200)
  assert.equal((await json('/estado', bia)).antiga, false)
  assert.equal((await k.post('/assumir', {}, bia)).status, 400)
  assert.equal((await json('/contatos', bia)).length, 0)
  const outra = new Contas(p, { criarWhatsapp: () => ({ conectar: async () => {} }) })
  outra.retomar()
  assert.deepEqual([...outra.abertas.keys()], ['1'], 'ao religar volta só quem leu o QR')
})
