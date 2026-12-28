// O que o motorista escreveu na conversa e serve para a ficha. Numero so entra se passa na conferencia; texto, so com o nome do dado na frente.
import {
  cnhValida,
  cnpjValido,
  cpfValido,
  dataValida,
  dig,
  pisValido,
  placas,
  renavamValido,
  semAcento
} from '../documentos/validadores.js'
import { mesmaPessoa } from './pedido.js'
import { ufDe } from './pergunta.js'

export const DIGITADO = 'digitado pelo motorista'
const fCpf = d => d.replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, '$1.$2.$3-$4'),
  fCnpj = d => d.replace(/(\d\d)(\d{3})(\d{3})(\d{4})(\d\d)/, '$1.$2.$3/$4-$5')
const UF = { test: v => !!ufDe(v) },
  valor = (v, serve) => (serve === UF ? ufDe(v) : v)
// [campo do motorista, campo do proprietario, como a pessoa chama]
const DATAS = [
  ['Data expedição RG', 'Data expedição RG', /(EMISSAO|EXPEDI|EMITID).*\b(RG|IDENTIDADE)\b/],
  ['Vencimento CNH', 'Vencimento CNH', /VALIDADE|VENCIMENTO|VENCE/],
  ['Data de nascimento', 'Nascimento', /NASC/],
  ['Data 1ª habilitação', '', /(1|PRIMEIRA)\W{0,3}A?\W*HABILIT/],
  ['Data expedição CNH', 'Data expedição CNH', /EMISSAO|EXPEDI|EMITID/]
]
const TEXTOS = [
  ['Nome', '', /(?:MEU )?NOME(?: COMPLETO| DO MOTORISTA)?/],
  ['Órgão expedidor RG', 'Órgão expedidor RG', /ORGAO(?: EMISSOR| EXPEDIDOR)?(?: DO RG)?/],
  ['Nome da mãe', '', /(?:NOME DA )?MAE/],
  ['Nome do pai', '', /(?:NOME DO )?PAI/],
  ['Bairro', 'Bairro', /BAIRRO/],
  ['Cidade', 'Cidade', /CIDADE/],
  ['Endereço', 'Endereço', /ENDERECO/],
  ['Nº RG', 'RG', /(?:NUMERO DO )?RG/, /^[\dX.-]{5,14}(?: .*)?$/],
  ['UF Detran', '', /(?:ESTADO|UF) DE EMISSAO(?: DA CNH)?/, UF],
  ['Estado', 'Estado', /ESTADO|UF/, UF]
]
const VEICULO = [
  ['Modelo', /MODELO/, /^[A-Z].*/],
  ['Cor predominante', /COR/, /^[A-Z]{3,}$/],
  ['Eixos', /(?:NUMERO DE )?EIXOS/, /^[1-9]$/],
  ['Ano fabricação', /ANO(?: DE)? FABRICACAO/, /^(19|20)\d\d$/],
  ['Ano modelo', /ANO(?: DO)? MODELO/, /^(19|20)\d\d$/],
  ['Tipo', /TIPO/, /^[A-Z].*/],
  ['Proprietário no CRLV', /NOME DO PROPRIETARIO/, /^[A-Z].*/]
]
const LOCAL = [
  ['Cidade', /CIDADE/, /^[A-Z].*/],
  ['Estado', /ESTADO|UF/, UF]
] // do veiculo: so com "do veiculo", "do cavalo" ou "da carreta"
const DO_VEICULO = 'D[AO] (?:CAVALO|CAMINHAO|CARRETA|VEICULO)',
  DO_DONO = 'D[AO] (?:PROPRIETARI[AO]|DON[AO])'
const valorDe = (t, nome, depois = '') =>
  new RegExp(`^\\W*(?:${nome.source})${depois}\\s*(?:[:=-]|\\bE\\b)\\s*([A-Z0-9][A-Z0-9 .,'/&-]{0,90})$`)
    .exec(t)?.[1]
    .trim()
// Mesma pessoa dirige e e dona: o que vale para um vale para o outro.
const IGUAIS = [
  ['Endereço', 'Endereço'],
  ['Bairro', 'Bairro'],
  ['Cidade', 'Cidade'],
  ['Estado', 'Estado'],
  ['CEP', 'CEP'],
  ['Nº RG', 'RG'],
  ['Data expedição RG', 'Data expedição RG'],
  ['Órgão expedidor RG', 'Órgão expedidor RG'],
  ['Nº registro CNH (Detran)', 'Nº CNH'],
  ['Vencimento CNH', 'Vencimento CNH'],
  ['Data expedição CNH', 'Data expedição CNH'],
  ['Data de nascimento', 'Nascimento'],
  ['WhatsApp', 'WhatsApp']
]
// solto=false: respondendo a uma pergunta, valor sem nome nao pode cair em outro campo.
export function completar(ficha, mensagens, { solto = true } = {}) {
  const livre = c =>
      c && !c.mexido && !c.conferido && (!c.valor.trim() || c.conferir || c.leve || c.origem === DIGITADO),
    por = (c, valor) => {
      if (livre(c)) {
        Object.assign(c, { valor, origem: DIGITADO })
        delete c.conferir
        delete c.leve
      }
    }
  const sec = t => ficha.secoes.filter(s => s.titulo.startsWith(t)),
    campo = (s, n) => s?.campos.find(c => c.nome === n),
    mot = sec('3.')[0],
    dono = sec('1. Fornecedor')[0],
    veiculos = sec('2.')
  // Com cavalo e carreta, so preenche se ele disser qual e, ou se so em um falta.
  const veiculo = (t, n) => {
    const falta = veiculos.filter(v => livre(campo(v, n))),
      dito = /CARRETA|REBOQUE/.test(t)
        ? falta.filter(v => /carreta/.test(v.titulo))
        : /CAVALO|CAMINHAO/.test(t)
          ? falta.filter(v => !/carreta/.test(v.titulo))
          : falta
    return dito.length === 1 ? campo(dito[0], n) : null
  }
  const linhas = mensagens
    .flatMap(m => String(m).split(/\n|;/))
    .map(l => l.trim())
    .filter(l => l && l.length < 300)
  for (const bruta of linhas) {
    const t = semAcento(bruta).replace(/\s+/g, ' ').trim(),
      dele = /PROPRIETARI|\bDON[AO]\b/.test(t)
    for (const m of t.matchAll(/(?<!\d)\d(?:[ .\/()-]{0,2}\d){7,13}(?!\d)/g)) {
      const d = dig(m[0])
      if (dataValida(m[0]) || /^\d\d[/.-]\d\d[/.-]\d{4}$/.test(m[0])) continue
      if (dele && /WHATS|FONE|ZAP|CELULAR/.test(t) && (d.length === 10 || d.length === 11))
        por(campo(dono, 'WhatsApp'), d)
      else if (dele && /CPF|CNPJ/.test(t) && (d.length === 11 ? cpfValido(d) : cnpjValido(d))) {
        const c = veiculo(t, 'CPF/CNPJ no CRLV')
        if (c) por(c, d.length === 11 ? fCpf(d) : fCnpj(d))
      } else if (d.length === 14 && cnpjValido(d)) por(campo(dono, 'CNPJ') ?? campo(dono, 'CPF'), fCnpj(d))
      else if (d.length === 11) {
        const ops = [
            ['CPF', /CPF/, !dele && cpfValido(d) && campo(mot, 'CPF'), fCpf(d)],
            [
              'REG',
              /REGISTRO|CNH|HABILIT/,
              cnhValida(d) && (dele ? campo(dono, 'Nº CNH') : campo(mot, 'Nº registro CNH (Detran)')),
              d
            ],
            ['REN', /RENAVA/, renavamValido(d) && veiculo(t, 'RENAVAM'), d],
            ['PIS', /\bPIS\b/, pisValido(d) && campo(dono, 'PIS'), d]
          ].filter(o => livre(o[2])),
          dita = ops.filter(o => o[1].test(t)),
          vagas = ops.filter(o => !o[2].valor.trim())
        // Telefone tambem tem 11 numeros: sem o nome do dado, so aceita se servir em um lugar vazio so.
        const [o] = dita.length
          ? dita
          : solto && vagas.length === 1 && !/FONE|CELULAR|WHATS|ZAP|LIGA|CONTATO/.test(t)
            ? vagas
            : []
        if (o) por(o[2], o[3])
      } else if (d.length === 8 && (/CEP/.test(t) || /\d{5}-\d{3}/.test(m[0])))
        por(campo(dele ? dono : mot, 'CEP'), d.replace(/(\d{5})/, '$1-'))
      else if ((d.length === 8 || d.length === 9) && /ANTT|RNTRC/.test(t)) por(campo(dono, 'ANTT'), d)
    }
    const p = placas(t)
    if (p.length === 1) {
      const c = veiculo(t, 'Placa')
      if (c) por(c, p[0])
    }
    const ch = /(?<![A-Z0-9])(?=[A-Z0-9]*[A-Z])[A-HJ-NPR-Z0-9]{13}\d{4}(?![A-Z0-9])/.exec(t)?.[0]
    if (ch) {
      const c = veiculo(t, 'Nº chassi')
      if (c) por(c, ch)
    }
    const ds = [...t.matchAll(/(?<!\d)\d{2}[/.-]\d{2}[/.-]\d{4}(?!\d)/g)].map(m => dataValida(m[0])).filter(Boolean)
    if (ds.length === 1) {
      const dita = DATAS.find(([, , r]) => r.test(t)),
        vagas = DATAS.map(([n]) => campo(mot, n)).filter(c => livre(c) && !c.valor.trim()),
        c = dita
          ? dele
            ? campo(dono, dita[1])
            : campo(mot, dita[0])
          : solto && vagas.length === 1 && !dele
            ? vagas[0]
            : null
      if (c) por(c, ds[0])
    }
    const cat = (/\bCAT(?:EGORIA)?\b(?: DA CNH)?\W*(?:E\s+)?(A[BCDE]|[ABCDE])\b/.exec(t) ??
      (solto ? /^\W*(A[BCDE])\W*$/.exec(t) : null))?.[1]
    if (cat) por(campo(mot, 'Categoria CNH'), cat)
    // Texto livre so com o nome do dado na frente: "Bairro: Centro", "Cor da carreta: branca".
    for (const [n, nd, r, serve] of TEXTOS) {
      const v = valorDe(t, r),
        vd = nd && valorDe(t, r, ` ${DO_DONO}`)
      if (v && (serve ?? /.{2,}/).test(v)) por(campo(mot, n), valor(v, serve))
      if (vd && (serve ?? /.{2,}/).test(vd)) por(campo(dono, nd), valor(vd, serve))
    }
    for (const [n, r, serve] of VEICULO) {
      const v = valorDe(t, r, `(?: ${DO_VEICULO})?`)
      if (v && serve.test(v)) {
        const c = veiculo(t, n)
        if (c) por(c, v)
      }
    }
    for (const [n, r, serve] of LOCAL) {
      const v = valorDe(t, r, ` ${DO_VEICULO}`)
      if (v && serve.test(v)) {
        const c = veiculo(t, n)
        if (c) por(c, valor(v, serve))
      }
    }
    const eixos = /^\W*(?:SAO )?([1-9]) EIXOS\W*$/.exec(t)?.[1]
    if (eixos) {
      const c = veiculo(t, 'Eixos')
      if (c) por(c, eixos)
    }
    const esp = /ESPELHO\D{0,20}(\d{10})(?!\d)/.exec(t)?.[1]
    if (esp) por(campo(mot, 'Nº CNH (espelho)'), esp)
  }
  if (campo(mot, 'UF Detran')?.valor && !campo(mot, 'Expedidor CNH')?.valor) por(campo(mot, 'Expedidor CNH'), 'DETRAN')
  if (mesmaPessoa(ficha))
    for (const [a, b] of IGUAIS) {
      const x = campo(mot, a),
        y = campo(dono, b)
      if (x?.valor && y && !y.valor.trim()) por(y, x.valor)
      else if (y?.valor && x && !x.valor.trim()) por(x, y.valor)
    }
  return ficha
}
