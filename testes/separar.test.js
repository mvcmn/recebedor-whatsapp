import test from 'node:test'
import assert from 'node:assert/strict'
import { montarMotorista } from '../src/documentos/ficha.js'
import { agrupar, mesmoNome, separar } from '../src/documentos/separar.js'

// Pessoas, CPFs e placas inventados.
const dv = (d, n) => {
  const s = ([...d].reduce((t, x, i) => t + x * (n - i), 0) * 10) % 11
  return s === 10 ? 0 : s
}
export const cpf = b => {
  const a = b + dv(b, 10),
    c = a + dv(a, 11)
  return c.replace(/(\d{3})(\d{3})(\d{3})/, '$1.$2.$3-')
}
const A = { nome: 'CARLOS MODELO PEREIRA', cpf: cpf('301450678') },
  B = { nome: 'MARCOS TESTE OLIVEIRA', cpf: cpf('412560789') },
  C = { nome: 'RENATO FICTICIO MOURA', cpf: cpf('523670891') }
const EMP = '11.222.333/0001-81'
const CNH = (p, extra = '') =>
  `CARTEIRA NACIONAL DE HABILITACAO\nNOME\n${p.nome}\nDOC. IDENTIDADE\n123456789 SSP SP\nCPF DATA NASCIMENTO\n${p.cpf ?? ''} 05/03/1980\nFILIACAO\nPAI EXEMPLO DE TAL\nMAE EXEMPLO DE TAL\nCAT. HAB.\nAE\n${extra}`
const CRLV = (placa, dono, nome, carreta) =>
  `CERTIFICADO DE REGISTRO E LICENCIAMENTO DE VEICULO\nCODIGO RENAVAM\nPLACA EXERCICIO\n${placa} 2026\nMARCA / MODELO / VERSAO\n${carreta ? 'SR/RANDON SR CA' : 'VOLVO/FH 540'}\nESPECIE / TIPO\n${carreta ? 'CARGA SEMI-REBOQUE' : 'TRACAO CAMINHAO TRATOR'}\nCHASSI\nNOME\n${nome}\nCPF / CNPJ\n${dono}`
const ANTT = (p, doc = p.cpf) =>
  `AGENCIA NACIONAL DE TRANSPORTES TERRESTRES - ANTT\nRNTRC: 012345678 TAC\nNome: ${p.nome}\nCPF: ${doc}`
const LUZ = nome =>
  `CONTA DE ENERGIA ELETRICA\n${nome}\nRUA DAS FLORES, 123\nJARDIM MODELO\n12345-678 JACAREI - SP\nVENCIMENTO 10/12/2026 CONSUMO 120 kWh`
const montar = ts =>
  ts.map(([origem, ...t], i) => ({ origem, arquivo: origem, dica: '', quando: i * 1000, paginas: t.map(x => [x]) }))
const nomes = g =>
  g.map(x =>
    x
      .map(d => d.origem)
      .sort()
      .join(' ')
  )
const incertos = g =>
  g
    .flat()
    .filter(d => d.incerto)
    .map(d => d.origem)

test('três motoristas embaralhados: cada documento vai para o dono, sem dúvida', () => {
  const g = separar(
    montar([
      ['cnhA', CNH(A)],
      ['luzB', LUZ(B.nome)],
      ['crlvC', CRLV('CCC1C11', C.cpf, C.nome)],
      ['anttA', ANTT(A)],
      ['cnhC', CNH(C)],
      ['crlvA', CRLV('AAA1A11', A.cpf, A.nome)],
      ['cnhB', CNH(B)],
      ['luzA', LUZ(A.nome)],
      ['anttC', ANTT(C)],
      ['crlvB', CRLV('BBB1B11', B.cpf, B.nome)],
      ['carretaA', CRLV('AAA2A22', A.cpf, A.nome, true)],
      ['luzC', LUZ(C.nome)]
    ])
  )
  assert.deepEqual(nomes(g).sort(), ['anttA carretaA cnhA crlvA luzA', 'anttC cnhC crlvC luzC', 'cnhB crlvB luzB'])
  assert.deepEqual(incertos(g), [])
  for (const x of g) {
    const f = montarMotorista({ docs: x }),
      v = s => Object.fromEntries(f.secoes.find(y => y.titulo.startsWith(s)).campos.map(c => [c.nome, c.valor]))
    assert.equal(v('1').CPF, v('3').CPF === v('1').CPF ? v('3').CPF : v('1').CPF)
    assert.equal(v('2')['CPF/CNPJ no CRLV'], v('3').CPF)
  }
})
test('uma pessoa só: tudo junto, mesmo comprovante em nome de outro', () => {
  const g = separar(
    montar([
      ['cnh', CNH(A)],
      ['luz', LUZ('ESPOSA DE EXEMPLO')],
      ['crlv', CRLV('AAA1A11', EMP, 'EMPRESA LTDA')],
      ['carreta', CRLV('AAA2A22', '11.444.777/0001-61', 'OUTRA LTDA', true)],
      ['borrada', 'xx']
    ])
  )
  assert.equal(g.length, 1)
  assert.equal(g[0].length, 5)
  assert.deepEqual(incertos(g), [])
})
test('irmãos e pai e filho não se misturam; letra trocada na foto não separa', () => {
  assert.ok(!mesmoNome('JOAO MODELO PEREIRA', 'PEDRO MODELO PEREIRA'))
  assert.ok(!mesmoNome('JOAO MODELO PEREIRA', 'JOAO MODELO PEREIRA FILHO'))
  assert.ok(mesmoNome('CARLOS MODELO PEREIRA', 'CARL0S MODELO DA PEREIRA'.replace('0', 'O')))
  assert.ok(mesmoNome('CARLOS MODELO PEREIRA', 'CARLOS MODELD PEREIRA'))
  const irmao = { nome: 'PAULO MODELO PEREIRA', cpf: B.cpf }
  assert.deepEqual(
    nomes(
      separar(
        montar([
          ['a', CNH(A)],
          ['b', CNH(irmao)],
          ['luzb', LUZ(irmao.nome)],
          ['luza', LUZ(A.nome)]
        ])
      )
    ),
    ['a luza', 'b luzb']
  )
})
test('empresa com dois caminhões: a ANTT serve aos dois e o caminhão de cada um fica em dúvida', () => {
  const g = separar(
    montar([
      ['cnhA', CNH(A)],
      ['crlv1', CRLV('AAA1A11', EMP, 'EMPRESA LTDA')],
      ['cnhB', CNH(B)],
      ['crlv2', CRLV('BBB1B11', EMP, 'EMPRESA LTDA')],
      ['antt', ANTT({ nome: 'EMPRESA LTDA' }, EMP)]
    ])
  )
  assert.deepEqual(nomes(g), ['antt cnhA crlv1', 'antt cnhB crlv2'])
  assert.deepEqual(incertos(g), ['crlv1', 'crlv2'])
  const f = montarMotorista({ docs: g[0] })
  assert.equal(f.secoes[1].campos.find(c => c.nome === 'Placa').conferir, true, 'separado pela ordem fica amarelo')
})
test('dono e motorista do mesmo caminhão ficam na mesma ficha; dois motoristas soltos, não', () => {
  const junto = separar(
    montar([
      ['dono', CNH(A)],
      ['mot', CNH(B)],
      ['crlv', CRLV('AAA1A11', A.cpf, A.nome)]
    ])
  )
  assert.equal(junto.length, 1)
  const f = montarMotorista({ docs: junto[0] })
  assert.equal(f.secoes.at(-1).campos[1].valor, B.nome)
  assert.equal(
    separar(
      montar([
        ['a', CNH(A)],
        ['b', CNH(B)]
      ])
    ).length,
    2
  )
  const tres = separar(
    montar([
      ['CNH PROPRIETARIO', CNH(A)],
      ['b', CNH(B)],
      ['c', CNH(C)],
      ['crlvB', CRLV('BBB1B11', A.cpf, A.nome)],
      ['crlvC', CRLV('CCC1C11', C.cpf, C.nome)]
    ])
  )
  assert.deepEqual(nomes(tres), ['CNH PROPRIETARIO b crlvB', 'c crlvC'])
})
test('caminhão a mais, CNH ilegível e nome no arquivo', () => {
  const g = separar(
    montar([
      ['cnhA', CNH(A)],
      ['crlvA', CRLV('AAA1A11', A.cpf, A.nome)],
      ['crlvX', CRLV('XXX1X11', EMP, 'EMPRESA LTDA')],
      ['ruim', 'CARTEIRA NACIONAL DE HABILITACAO\nFILIACAO']
    ])
  )
  assert.deepEqual(nomes(g), ['cnhA crlvA', 'crlvX ruim'])
  assert.deepEqual(incertos(g), ['ruim'])
  const h = separar(
    montar([
      ['a', CNH(A)],
      ['b', CNH(B)],
      ['residencia marcos.jpg', 'CONTA DE ENERGIA CONSUMO KWH CEP'],
      ['doc carlos.jpg', 'CONTA DE ENERGIA CONSUMO KWH CEP']
    ])
  )
  assert.deepEqual(nomes(h), ['a doc carlos.jpg', 'b residencia marcos.jpg'])
})
test('PDF com duas CNHs é dividido; frente e verso da mesma pessoa, não', () => {
  const d = montar([
      ['tudo.pdf', CNH(A), CNH(B), CRLV('BBB1B11', B.cpf, B.nome)],
      ['luzA', LUZ(A.nome)]
    ]),
    g = separar(d)
  assert.deepEqual(nomes(g), ['luzA tudo.pdf (pág. 1)', 'tudo.pdf (pág. 2)'])
  assert.equal(g[1][0].pagina, 2)
  assert.equal(separar(montar([['a.pdf', CNH(A), CNH(A)]])).length, 1)
  assert.deepEqual(nomes(agrupar(d, [['tudo.pdf#1'], ['tudo.pdf#2', 'luzA']])), [
    'tudo.pdf (pág. 1)',
    'luzA tudo.pdf (pág. 2)'
  ])
})
test('nada identificado: uma ficha com tudo, sem inventar pessoa', () => {
  assert.equal(
    separar(
      montar([
        ['a', 'x'],
        ['b', 'y']
      ])
    ).length,
    1
  )
  assert.deepEqual(separar([]), [])
})
test('uma CNH legível no meio de outras ilegíveis: não junta calado', () => {
  const ruim = 'CARTEIRA NACIONAL DE HABILITACAO\nFILIACAO',
    g = separar(
      montar([
        ['a', CNH(A)],
        ['crlvA', CRLV('AAA1A11', A.cpf, A.nome)],
        ['ruim1', ruim],
        ['ruim2', ruim]
      ])
    )
  assert.equal(g.length, 1)
  assert.deepEqual(incertos(g), ['ruim1', 'ruim2'])
  assert.deepEqual(
    incertos(
      separar(
        montar([
          ['a', CNH(A)],
          ['luz1', LUZ('OUTRA PESSOA')],
          ['luz2', LUZ('MAIS UMA PESSOA')]
        ])
      )
    ),
    ['luz1', 'luz2']
  )
  assert.equal(
    incertos(
      separar(
        montar([
          ['a', 'x'],
          ['b', 'x'],
          ['c', 'x'],
          ['d', 'x']
        ])
      )
    ).length,
    4
  )
  assert.deepEqual(
    incertos(
      separar(
        montar([
          ['frente', CNH(A)],
          ['verso', ruim],
          ['luz', LUZ('ESPOSA DE EXEMPLO')]
        ])
      )
    ),
    [],
    'frente e verso não é suspeito'
  )
})
