// Pergunta um dado por vez e entende a resposta curta, do jeito que se digita no celular.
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

export const ESTADOS = {
  ACRE: 'AC',
  ALAGOAS: 'AL',
  AMAPA: 'AP',
  AMAZONAS: 'AM',
  BAHIA: 'BA',
  CEARA: 'CE',
  'DISTRITO FEDERAL': 'DF',
  BRASILIA: 'DF',
  'ESPIRITO SANTO': 'ES',
  GOIAS: 'GO',
  MARANHAO: 'MA',
  'MATO GROSSO DO SUL': 'MS',
  'MATO GROSSO': 'MT',
  'MINAS GERAIS': 'MG',
  PARAIBA: 'PB',
  PARANA: 'PR',
  PARA: 'PA',
  PERNAMBUCO: 'PE',
  PIAUI: 'PI',
  'RIO DE JANEIRO': 'RJ',
  'RIO GRANDE DO NORTE': 'RN',
  'RIO GRANDE DO SUL': 'RS',
  RONDONIA: 'RO',
  RORAIMA: 'RR',
  'SANTA CATARINA': 'SC',
  'SAO PAULO': 'SP',
  SERGIPE: 'SE',
  TOCANTINS: 'TO'
}
const SIGLAS = [...new Set(Object.values(ESTADOS))]
// "Sorocaba, SP", "sp", "Sao Paulo".
export function ufDe(s) {
  const t = semAcento(s)
      .replace(/[^A-Z ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    fim = t.split(' ').at(-1)
  if (SIGLAS.includes(fim)) return fim
  return ESTADOS[Object.keys(ESTADOS).find(n => new RegExp(`(^| )${n}$`).test(t))] ?? null
}
// 02/01/2030, 2-1-30, 02 01 2030, 02012030.
export function dataDe(s) {
  const m =
    /(?<!\d)(\d{1,2})\s*[\/.\- ]\s*(\d{1,2})\s*[\/.\- ]\s*(\d{4}|\d{2})(?!\d)/.exec(s) ??
    /(?<!\d)(\d{2})(\d{2})(\d{4})(?!\d)/.exec(s)
  if (!m) return null
  const ano = m[3].length === 4 ? m[3] : (+m[3] <= 40 ? '20' : '19') + m[3]
  return dataValida(`${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${ano}`) || null
}
const fCpf = d => d.replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, '$1.$2.$3-$4'),
  fCnpj = d => d.replace(/(\d\d)(\d{3})(\d{3})(\d{4})(\d\d)/, '$1.$2.$3/$4-$5')
const num =
  (ok, f = d => d) =>
  s => {
    const d = dig(s)
    return ok(d) ? f(d) : null
  }
const doc = s => {
  const d = dig(s)
  return d.length === 14 && cnpjValido(d) ? fCnpj(d) : cpfValido(d) ? fCpf(d) : null
}
const texto = s => {
  const t = semAcento(s)
    .replace(/[^A-Z0-9 .,'\/&ºª-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return /[A-Z]{2}/.test(t) && t.length <= 90 ? t : null
}
const nome = s => {
  const t = texto(s)
  return t && !/\d/.test(t) && t.split(' ').length >= 2 ? t : null
}
const ano = s => /(?<!\d)(19[5-9]\d|20\d\d)(?!\d)/.exec(s)?.[1] ?? null
const NUMEROS = { DOIS: 2, TRES: 3, QUATRO: 4, CINCO: 5, SEIS: 6, SETE: 7, OITO: 8, NOVE: 9 }
const DATA = [dataDe, 'Escreva dia, mês e ano, como 25/08/2030.'],
  UF = [ufDe, 'Pode ser a sigla, como SP.'],
  TEXTO = [texto, 'Escreva só a resposta.'],
  CNH = [num(cnhValida), 'São 11 números, em "Nº REGISTRO", na frente da CNH.']
// Pelo nome do campo na ficha: [como entender, ajuda]. A ajuda vai quando a resposta nao serve.
const TIPOS = {
  CPF: [num(cpfValido, fCpf), 'São 11 números. Confira se não faltou nenhum.'],
  CNPJ: [num(cnpjValido, fCnpj), 'São 14 números. Confira se não faltou nenhum.'],
  'CPF/CNPJ no CRLV': [doc, 'São 11 números no CPF ou 14 no CNPJ.'],
  'Nº registro CNH (Detran)': CNH,
  'Nº CNH': CNH,
  'Nº CNH (espelho)': [
    num(d => /^\d{10}$/.test(d)),
    'São 10 números, escritos em pé na lateral da CNH. Não é o número de registro.'
  ],
  RENAVAM: [
    num(
      d => d.length >= 9 && d.length <= 11 && renavamValido(d),
      d => d.padStart(11, '0')
    ),
    'São 11 números, no CRLV.'
  ],
  PIS: [num(pisValido), 'São 11 números, na carteira de trabalho ou no cartão cidadão.'],
  ANTT: [num(d => /^\d{8,9}$/.test(d)), 'São 8 ou 9 números, no certificado da ANTT.'],
  CEP: [
    num(
      d => /^\d{8}$/.test(d),
      d => d.replace(/(\d{5})/, '$1-')
    ),
    'São 8 números.'
  ],
  WhatsApp: [
    num(
      d => /^(55)?\d{10,11}$/.test(d),
      d => d.replace(/^55(?=\d{10,11}$)/, '')
    ),
    'Escreva com o DDD, como 11 91234-5678.'
  ],
  Placa: [s => placas(semAcento(s))[0] ?? null, 'São 7 letras e números, como ABC1D23.'],
  'Nº chassi': [
    s => /^[A-HJ-NPR-Z0-9]{17}$/.exec(semAcento(s).replace(/[^A-Z0-9]/g, ''))?.[0] ?? null,
    'São 17 letras e números, no CRLV.'
  ],
  'Categoria CNH': [
    s => {
      const t = semAcento(s),
        m = /\bA(?:\W+E)?\W*([BCDE])\b/.exec(t)
      return m ? `A${m[1]}` : (/(?<![A-Z])[ABCDE](?![A-Z])/.exec(t)?.[0] ?? null)
    },
    'Por exemplo: E ou AE.'
  ],
  Eixos: [
    s =>
      /(?<!\d)([1-9])(?!\d)/.exec(s)?.[1] ??
      (String(NUMEROS[Object.keys(NUMEROS).find(n => semAcento(s).includes(n))] ?? '') || null),
    'Só o número, como 3.'
  ],
  'Ano fabricação': [ano, 'Com 4 números, como 2020.'],
  'Ano modelo': [ano, 'Com 4 números, como 2021.'],
  'Nº RG': [
    s => (dig(s).length >= 5 && dig(s).length <= 13 ? s.trim().slice(0, 30) : null),
    'Escreva só o número do RG.'
  ],
  Nome: [nome, 'Escreva o nome completo.'],
  'Nome do pai': [nome, 'Escreva o nome completo. Se não tiver no documento, responda pular.'],
  'Nome da mãe': [nome, 'Escreva o nome completo.'],
  'UF Detran': UF,
  Estado: UF,
  'Vencimento CNH': DATA,
  'Data de nascimento': DATA,
  Nascimento: DATA,
  'Data 1ª habilitação': DATA,
  'Data expedição CNH': DATA,
  'Data expedição RG': DATA
}
TIPOS.RG = TIPOS['Nº RG']
TIPOS['Nome / Razão social'] = TIPOS['Proprietário no CRLV'] = TEXTO

const tipo = campo => TIPOS[campo] ?? TEXTO
// Tira "validade:", "é", "meu bairro é" da frente quando o campo e texto.
const semRotulo = s =>
  s.replace(/^[^:\n]{2,45}:\s*/, '').replace(/^\W*(?:(?:o |a )?(?:meu|minha)\s+[\p{L} ]{2,25}\s+)?(?:é|eh)\s+/iu, '')
export const entender = (campo, resposta) => {
  const s = String(resposta).trim()
  return s && s.length <= 200 && !s.includes('?') ? tipo(campo)[0](semRotulo(s)) : null
}
export const ehTexto = campo => tipo(campo) === TEXTO || [nome].includes(tipo(campo)[0])
export const ajuda = campo => tipo(campo)[1]
const DE = {
  'número de registro': 'o *número de registro* da CNH',
  'número do espelho (os 10 números na lateral)':
    'o *número do espelho* da CNH? São 10 números, escritos em pé na lateral',
  categoria: 'a *categoria* da CNH',
  'data da 1ª habilitação': 'a *data da 1ª habilitação*',
  'data de emissão': 'a *data de emissão* da CNH',
  validade: 'a *validade* da CNH',
  'estado de emissão da CNH': 'o *estado onde a CNH foi emitida*',
  nome: 'o *nome completo* do motorista',
  CPF: 'o *CPF* do motorista',
  bairro: 'o *bairro* onde o motorista mora',
  cidade: 'a *cidade* onde o motorista mora',
  estado: 'o *estado* onde o motorista mora',
  endereço: 'o *endereço* do motorista, com número',
  CEP: 'o *CEP* do motorista'
}
const FEM = /^(data|validade|categoria|cidade|placa|cor)\b/
export function perguntar({ rotulo, de = '' }) {
  const t =
    DE[rotulo] ?? `${FEM.test(rotulo) ? 'a' : 'o'} *${rotulo}${de && !/ do ve[ií]culo$/.test(rotulo) ? ` ${de}` : ''}*`
  return `Qual é ${de ? t.replace(/ do ve[ií]culo/, ` ${de}`) : t}${t.includes('?') ? '.' : '?'}`
}
export const PULAR =
  /^\W*(pul(a|ar|e)|pr[oó]xim[ao]|n[aã]o (sei|tenho|tem|lembro|achei|consigo|consta|aparece)\b.*|n sei|nao|n[aã]o)\W*$/iu
export const DIGITAR =
  /^\W*(quero |vou |prefiro |posso )?(digitar|escrever|responder|digito|escrevo)( (aqui|tudo|os dados|por aqui))?\W*$/iu
