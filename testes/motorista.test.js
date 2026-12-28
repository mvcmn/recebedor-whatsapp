import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { analisarDoc, montarMotorista } from '../src/documentos/ficha.js'
import { cnhValida, cnpjValido, pisValido, renavamValido } from '../src/documentos/validadores.js'
import { lerCampos } from '../src/documentos/leitura-campos.js'
import { semDocumento, tipoDoTexto } from '../src/documentos/tipos.js'
import { lerDocumento } from '../src/documentos/leitor.js'
import { tipoDoConteudo } from '../src/armazenamento/armazem.js'

// Tudo aqui e inventado; os numeros so tem o digito verificador certo.
const CNH = `REPÚBLICA FEDERATIVA DO BRASIL
CARTEIRA NACIONAL DE HABILITAÇÃO
NOME
JOSE EXEMPLO DA SILVA
DOC. IDENTIDADE / ÓRG. EMISSOR / UF
123456789 SSP SP
CPF DATA NASCIMENTO
529.982.247-25 05/03/1980
FILIAÇÃO
ANTONIO EXEMPLO DA SILVA
MARIA MODELO DA SILVA
PERMISSÃO ACC CAT. HAB.
AE
Nº REGISTRO VALIDADE 1ª HABILITAÇÃO
12345678900 10/10/2034 20/02/2001
LOCAL DATA EMISSÃO
SAO JOSE DOS CAMPOS, SP 11/10/2024`
const CRLV = (
  placa,
  modelo,
  especie,
  dono = '529.982.247-25'
) => `CERTIFICADO DE REGISTRO E LICENCIAMENTO DE VEÍCULO - DIGITAL
CÓDIGO RENAVAM
12345678900
PLACA EXERCÍCIO
${placa} 2026
ANO FABRICAÇÃO ANO MODELO
2019 2020
MARCA / MODELO / VERSÃO
${modelo}
ESPÉCIE / TIPO
${especie}
PLACA ANTERIOR / UF CHASSI
*******/** 9BWZZZ377VT004251
COR PREDOMINANTE COMBUSTÍVEL
BRANCA DIESEL
MOTOR CMT EIXOS LOTAÇÃO
ABC123 56.0 3 02P
NOME
JOSE EXEMPLO DA SILVA
CPF / CNPJ
${dono}
LOCAL DATA
JACAREI SP 12/08/2026`
const ANTT =
  'AGÊNCIA NACIONAL DE TRANSPORTES TERRESTRES - ANTT\nRNTRC: 012345678 TAC\nNome: JOSE EXEMPLO DA SILVA\nCPF: 529.982.247-25'
const LUZ =
  'CONTA DE ENERGIA ELÉTRICA\nJOSE EXEMPLO DA SILVA\nRUA DAS FLORES, 123\nJARDIM MODELO\n12345-678 JACAREI - SP\nVENCIMENTO 10/12/2026 CONSUMO 120 kWh'
const doc = (origem, t) => ({ origem, dica: origem, paginas: [[t]] })
const campo = (r, s, n) => r.secoes.find(x => x.titulo.startsWith(s)).campos.find(c => c.nome === n).valor

test('dígitos verificadores', () => {
  assert.ok(cnpjValido('11.222.333/0001-81'))
  assert.ok(!cnpjValido('11.222.333/0001-82'))
  assert.ok(cnhValida('12345678900'))
  assert.ok(!cnhValida('12345678901'))
  assert.ok(renavamValido('12345678900'))
  assert.ok(!renavamValido('12345678901'))
  assert.ok(pisValido('12345678919'))
  assert.ok(!pisValido('12345678910'))
})
test('reconhece cada documento, e manual não é documento', () => {
  assert.deepEqual(
    [CNH, CRLV('ABC1D23', 'VOLVO/FH 540', 'TRACAO CAMINHAO TRATOR'), ANTT, LUZ, 'bom dia'].map(t => tipoDoTexto(t)),
    ['CNH', 'CRLV', 'ANTT', 'RESIDENCIA', 'OUTRO']
  )
  const m = montarMotorista({
    docs: [
      doc(
        'Cadastro de Motorista - ok.docx',
        'Clicar em +\nCNH\nClicar em X\nPreencher CPF 529.982.247-25\nColocar\nSelecionar'
      )
    ]
  })
  assert.match(m.avisos[0], /instruções/)
  assert.equal(campo(m, '3', 'CPF'), '')
})
test('ficha completa de autônomo com cavalo e carreta', () => {
  const r = montarMotorista({
    docs: [
      doc('a.jpg', CNH),
      doc('b.pdf', CRLV('XYZ9A87', 'SR/RANDON SR CA', 'CARGA SEMI-REBOQUE')),
      doc('c.pdf', CRLV('ABC1D23', 'VOLVO/FH 540 6X4T', 'TRACAO CAMINHAO TRATOR')),
      doc('d.pdf', ANTT),
      doc('e.jpg', LUZ),
      doc('PIS.jpg', 'PIS 123.45678.91-9')
    ],
    mensagens: ['segue, tag sem parar', 'NF 565795 e 565796'],
    numero: '5512990000010'
  })
  assert.deepEqual(r.faltam, [])
  assert.deepEqual(r.avisos, [])
  assert.deepEqual(
    r.secoes.map(s => s.titulo),
    [
      '1. Fornecedor / Proprietário',
      '2. Veículo (cavalo ou caminhão)',
      '2. Veículo (carreta)',
      '3. Motorista',
      '4. Vale-pedágio (PAMCARD)'
    ]
  )
  const m = Object.fromEntries(r.secoes[3].campos.map(c => [c.nome, c.valor]))
  assert.deepEqual(m, {
    CPF: '529.982.247-25',
    Nome: 'JOSE EXEMPLO DA SILVA',
    Endereço: 'RUA DAS FLORES, 123',
    Bairro: 'JARDIM MODELO',
    Cidade: 'JACAREI',
    Estado: 'SP',
    CEP: '12345-678',
    'Centro de custo': '0003 - TERCEIROS',
    'Nº registro CNH (Detran)': '12345678900',
    'Nº CNH (espelho)': '',
    'Categoria CNH': 'AE',
    'Data 1ª habilitação': '20/02/2001',
    'Data expedição CNH': '11/10/2024',
    'UF Detran': 'SP',
    'Expedidor CNH': 'DETRAN',
    'Vencimento CNH': '10/10/2034',
    'Nº RG': '123456789',
    'Órgão expedidor RG': 'SSP SP',
    'Data expedição RG': '',
    'Data de nascimento': '05/03/1980',
    WhatsApp: '12990000010',
    'Nome do pai': 'ANTONIO EXEMPLO DA SILVA',
    'Nome da mãe': 'MARIA MODELO DA SILVA',
    'Nº Repom (código de barras)': ''
  })
  assert.equal(campo(r, '1', 'Pessoa'), 'Física')
  assert.equal(campo(r, '1', 'ANTT'), '012345678')
  assert.equal(campo(r, '1', 'PIS'), '12345678919')
  const c = Object.fromEntries(r.secoes[1].campos.map(x => [x.nome, x.valor]))
  assert.equal(c.Placa, 'ABC1D23')
  assert.equal(c.Modelo, 'VOLVO/FH 540 6X4T')
  assert.equal(c['Nº chassi'], '9BWZZZ377VT004251')
  assert.equal(c.Eixos, '3')
  assert.equal(c.Cidade, 'JACAREI')
  assert.equal(c['Ano fabricação'], '2019')
  assert.equal(campo(r, '4', 'Números das notas'), '565795/565796')
  assert.equal(campo(r, '4', 'Emissor da TAG'), 'Sem Parar')
})
test('proprietário empresa: não copia os dados do motorista para ela', () => {
  const r = montarMotorista({
    docs: [
      doc('a.jpg', CNH),
      doc('d.pdf', 'ANTT RNTRC 012345678 ETC\nRAZÃO SOCIAL\nTRANSPORTES MODELO LTDA\nCNPJ 11.222.333/0001-81')
    ]
  })
  assert.equal(campo(r, '1', 'CNPJ'), '11.222.333/0001-81')
  assert.equal(campo(r, '1', 'Nome / Razão social'), 'TRANSPORTES MODELO LTDA')
  assert.ok(!r.secoes[0].campos.some(c => c.valor === 'JOSE EXEMPLO DA SILVA'))
  assert.ok(!r.faltam.some(f => /PIS/.test(f)))
})
test('avisa CNH vencida, duas pessoas e leituras diferentes', () => {
  assert.ok(
    montarMotorista({ docs: [doc('a.jpg', CNH.replace('10/10/2034', '10/10/2025'))] }).avisos.some(a =>
      /vencida/.test(a)
    )
  )
  const v = montarMotorista({
    docs: [doc('a.jpg', CNH), doc('b.jpg', CNH.replace('529.982.247-25', '111.444.777-35'))]
  })
  assert.ok(v.avisos.some(a => /pessoas diferentes/.test(a)))
  assert.deepEqual(lerCampos('CRLV', ['RENAVAM PLACA ABC1D23', 'RENAVAM PLACA ABC1D28']).divergentes, [
    ['placa', 'ABC1D23', 'ABC1D28']
  ])
})
test('recibo de VPO vira a observação do CT-e no formato exigido', () => {
  const r = montarMotorista({
    docs: [
      doc(
        'r.pdf',
        'PAMCARD Recibo de Pagamento\nId Viagem: 121009999-4\n1 NFIS 565795/565796\nPlaca: ABC1D23\nContratado\nNome: X CNPJ : 11.222.333/0001-81 RNTRC: 012345678\nTAG: 721000000\nProtocolo VPO: 01234567890123456789\nValor Carregado: R$ 1.372,40'
      )
    ]
  })
  assert.equal(campo(r, '4', 'Observação do CT-e'), 'COMPROVANTE: 01234567890123456789 - VALOR R$ 1.372,40 /')
  assert.equal(campo(r, '4', 'Nº vale-pedágio (Id viagem)'), '121009999-4')
})
test('Word: lê o texto; zip qualquer é recusado', async () => {
  const w = Buffer.from(zipSync({ 'word/document.xml': strToU8('<w:p><w:t>CPF: 529.982.247-25 &amp; RG</w:t></w:p>') }))
  assert.equal(tipoDoConteudo(w).ext, 'docx')
  assert.deepEqual(await lerDocumento(w, 'docx'), [['CPF: 529.982.247-25 & RG']])
  assert.equal(tipoDoConteudo(Buffer.from(zipSync({ 'a.exe': strToU8('x') }))), null)
})

test('CRLV e ANTT digitais: valores longe dos rótulos; a página de propaganda é ignorada', () => {
  const crlv = `CERTIFICADO DE REGISTRO E LICENCIAMENTO DE VEÍCULO - DIGITAL
CÓDIGO RENAVAM
ANO FABRICAÇÃO
ANO MODELO
PLACA EXERCÍCIO
NOME
CPF / CNPJ
MARCA / MODELO / VERSÃO
PLACA ANTERIOR / UF CHASSI
COR PREDOMINANTE
12345678900
ABC1D23 2025
2006 2007
VOLVO/FH 400 6X2T
TRACAO CAMINHAO TRATOR
ABC1D23/SP 9BWZZZ377VT004251
BRANCA DIESEL
JOSE EXEMPLO DA SILVA
529.982.247-25
JACAREI SP 23/07/2025`
  const propaganda =
    'CÓDIGO RENAVAM\nRecomendamos que guarde esta página em casa.\nCarteira Digital de Trânsito (CDT)\nCarteira Nacional de Habilitação'
  const antt = `ETC 012345678
TRANSPORTES EXEMPLO E LOGISTICA LTDA
CNPJ: 11.222.333/0001-81
RNTRC:
CATEGORIA:
CADASTRADO DESDE: 03/05/2024
ETC - EMPRESA DE TRANSPORTE RODOVIÁRIO DE CARGAS`
  const r = montarMotorista({
    docs: [
      { origem: 'a', dica: 'CRLV.pdf', paginas: [[crlv], [propaganda]] },
      { origem: 'b', dica: 'ANTT.pdf', paginas: [[antt]] }
    ]
  })
  const c = i => Object.fromEntries(r.secoes[i].campos.map(x => [x.nome, x.valor]))
  assert.equal(c(0)['Nome / Razão social'], 'TRANSPORTES EXEMPLO E LOGISTICA LTDA')
  assert.equal(c(0).ANTT, '012345678')
  const v = c(1)
  assert.deepEqual(
    [v.Modelo, v['Ano fabricação'], v['Ano modelo'], v['Proprietário no CRLV']],
    ['VOLVO/FH 400 6X2T', '2006', '2007', 'JOSE EXEMPLO DA SILVA']
  )
  assert.equal(r.documentos[0].tipo, 'CRLV')
})
test('CNH digital: nome ao lado da data, sujeira antes dos pais e número do espelho', () => {
  const t =
    CNH.replace('JOSE EXEMPLO DA SILVA', '| JOSE EXEMPLO DA SILVA | | 20/02/2001 |')
      .replace('ANTONIO', 'NS ANTONIO')
      .replace('MARIA', 'ca MARIA') + '\nESPELHO 1234567890'
  const { r } = lerCampos('CNH', [t])
  assert.deepEqual(
    [r.nome, r.pai, r.mae, r.espelho],
    ['JOSE EXEMPLO DA SILVA', 'ANTONIO EXEMPLO DA SILVA', 'MARIA MODELO DA SILVA', '1234567890']
  )
})

const achar = (r, titulo) =>
  Object.fromEntries(r.secoes.find(s => titulo.test(s.titulo)).campos.map(x => [x.nome, x.valor]))
const OUTRA = CNH.replace('529.982.247-25', '111.444.777-35').replace('JOSE EXEMPLO DA SILVA', 'PEDRO DONO DE TESTE')
test('duas CNHs: a do proprietário nunca vira motorista', () => {
  const crlv = [
    doc('CRLV CAVALO.pdf', CRLV('ABC1D23', 'SCANIA/R 450 A6X2', 'TRACAO CAMINHAO TRATOR', '111.444.777-35'))
  ]
  for (const docs of [
    [doc('CNH PROPRIETÁRIO.pdf', OUTRA), doc('CNH-e.pdf', CNH)],
    [doc('a.jpg', OUTRA), doc('b.jpg', CNH), ...crlv]
  ]) {
    const r = montarMotorista({ docs })
    assert.equal(achar(r, /^3/).Nome, 'JOSE EXEMPLO DA SILVA')
    assert.ok(r.avisos.some(a => /duas CNHs/.test(a)))
  }
})
test('duas ANTTs: a da carreta vira outro proprietário; CNPJ escondido no print pede preenchimento', () => {
  const antt = (n, d, k) => `TRANSPORTADORES RODOVIÁRIOS DE CARGAS\n${n}\nCNPJ: ${d}\nETC ${k}`
  const r = montarMotorista({
    docs: [
      doc('ANTT CARRETA.pdf', antt('CARRETAS EXEMPLO LTDA', '11.444.777/0001-61', '011111111')),
      doc('ANTT CAVALO.pdf', antt('TRANSPORTES RODOVIARIOS BRASIL LTDA', '11.222.333/0001-81', '022222222'))
    ]
  })
  assert.equal(achar(r, /^1\. Fornecedor/).ANTT, '022222222')
  assert.equal(achar(r, /^1\. Fornecedor/)['Nome / Razão social'], 'TRANSPORTES RODOVIARIOS BRASIL LTDA')
  assert.equal(achar(r, /^1\. Proprietário da carreta/).ANTT, '011111111')
  const p = montarMotorista({
    docs: [
      doc(
        'ANTT.png',
        'Dados do Transportador RNTRC\nETC - Empresa de Teste Ltda XX.XXX.181/0001-XX 033333333 ATIVO 06/12/2023 Itajaí/SC'
      )
    ]
  })
  const s = achar(p, /^1/)
  assert.deepEqual([s['Nome / Razão social'], s.ANTT, s.CPF], ['EMPRESA DE TESTE LTDA', '033333333', ''])
  assert.ok(p.avisos.some(a => /esconde/.test(a)))
})
test('comprovante: usa o endereço da pessoa, e não o da companhia', () => {
  const { r } = lerCampos('RESIDENCIA', [
    'COMPANHIA DE ENERGIA TESTE S.A.\nRUA DA SEDE, 158 - Bloco A\nCEP: 81200-240 - Curitiba - PR\nCNPJ 11.222.333/0001-81\nEndereço: R Exemplo de Teste, 100\nCidade: Campina Grande do Sul - Estado: PR'
  ])
  assert.deepEqual(
    [r.cep, r.endereco, r.cidade, r.uf],
    [undefined, 'R EXEMPLO DE TESTE, 100', 'CAMPINA GRANDE DO SUL', 'PR']
  )
})
test('leituras que discordam ficam em dúvida; as que concordam, não', () => {
  const { r, duvida } = lerCampos('CNH', [CNH, CNH.replace('123456789 SSP', '123456780 SSP')])
  assert.ok(duvida.has('rg'))
  assert.ok(!duvida.has('nome'))
  assert.equal(r.validade, '10/10/2034')
  assert.equal(
    lerCampos('CNH', [
      'NOME\nJOSE EXEMPLO\nVALIDADE\n21/09/2021\nCPF DATA NASCIMENTO\n529.982.247-25 03/12/1968\nCAT. HAB.\nE\n20/06/1996'
    ]).r.validade,
    undefined
  ) // data passada sozinha pode ser outra
})
test('foto do caminhão ou de rosto não é documento; foto ruim de documento continua sendo', () => {
  assert.ok(semDocumento([['']]))
  assert.ok(
    semDocumento([
      ['TRANSPORTES RAPIDO SUL LTDA\nsiga em paz XKQWE ZZTOP LOREM IPSUM DOLOR AMET CONSEC TETUR ADIPI SCING ELITS']
    ])
  )
  assert.ok(!semDocumento([['REPUBLICA xx FEDERATIVA\nNOME kk\nDATA']]))
  assert.ok(!semDocumento([['529.982.247-25']]))
  assert.ok(!semDocumento([[CNH]]))
})
test('CRLV com os títulos ilegíveis é reconhecido pelos valores; CRLV antigo também', () => {
  const t =
    'DIGSE AL\n01010362931\nABC1D23 | 2023\nM.BENZ/AXOR 2544 LS DAGOS DO SEGURO DPVAT\nTRACAO CAMINHAO TRATOR\nAZUL DIESEL\nCABINE ESTENDIDA\n60.0 3 02P'
  assert.equal(tipoDoTexto(t), 'CRLV')
  const { r } = lerCampos('CRLV', [t])
  assert.deepEqual([r.placa, r.modelo, r.cor, r.eixos], ['ABC1D23', 'M.BENZ/AXOR 2544 LS', 'AZUL', '3'])
  const v = 'ESPECIE TIPO\nCAR/S.REBOQUE/C. ABERTA\nREB/RANDON SR CA\nCOR PREDOMINANTE BRANCA'
  assert.equal(tipoDoTexto(v), 'CRLV')
  assert.equal(lerCampos('CRLV', [v]).r.carreta, true)
  assert.equal(tipoDoTexto('CAIXA ECONOMICA FEDERAL\nPROGRAMA DE INTEGRACAO SOCIAL\n12345678919'), 'PIS')
})
test('dois documentos na mesma foto: lê os dois, avisa e marca tudo para conferir', () => {
  const a = analisarDoc({
    origem: 'junto.jpg',
    paginas: [[CNH + '\n' + CRLV('ABC1D23', 'VOLVO/FH 540', 'TRACAO CAMINHAO TRATOR')]]
  })
  assert.deepEqual(a.achados.map(x => x.tipo).sort(), ['CNH', 'CRLV'])
  assert.ok(a.avisos.some(x => /mais de um documento/.test(x)))
  assert.ok(a.achados.every(x => Object.keys(x.r).every(k => x.duvida.has(k))))
  assert.equal(analisarDoc({ origem: 'so.jpg', paginas: [[CNH]] }).achados.length, 1)
})
