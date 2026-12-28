// Problemas que a IA deve contar ao motorista: documento trocado, vencido ou de outra pessoa.
import { oQueFalta } from './pedido.js'

// Avisos da ficha que so a pessoa resolve, sem nome nem numero.
const ALERTAS = [
  [/^CNH vencida/, 'a CNH que chegou está vencida: pergunte se já tem a nova'],
  [
    /^Há CNHs de pessoas diferentes/,
    'chegaram CNHs de pessoas diferentes e não dá para saber quem vai dirigir: pergunte de quem é a CNH do motorista'
  ],
  [/^Há mais de uma ANTT/, 'chegaram ANTTs diferentes: pergunte qual é a do caminhão'],
  [/^O recibo de VPO é da placa/, 'o recibo de vale-pedágio é de outro caminhão, não o do CRLV']
]
export function alertasDe(fichas) {
  const a =
    fichas.length > 1
      ? [
          `chegaram documentos de ${fichas.length} motoristas diferentes: pergunte se são ${fichas.length} cadastros ou se algum veio trocado`
        ]
      : []
  if (fichas.length === 1 && oQueFalta(fichas[0]).naoVieram.includes('CNH do proprietário'))
    a.push(
      'a CNH é de uma pessoa e a ANTT é de outra: pergunte se o dono do transporte é outra pessoa mesmo ou se veio documento trocado'
    )
  return [
    ...new Set([
      ...a,
      ...fichas.flatMap(f => f.avisos.flatMap(x => ALERTAS.filter(([r]) => r.test(x)).map(([, t]) => t)))
    ])
  ]
}
