// A IA conversa; a ferramenta confere. Numeros, placas, links e e-mails viram etiquetas («1») antes de sair daqui.
// A IA devolve o que entendeu e a resposta. Dado so entra se veio mesmo do motorista e passa na conferencia do campo.
import { semAcento } from '../documentos/validadores.js'
import { ESTADOS, ehTexto, entender } from './pergunta.js'

const DATA = /(?<!\d)\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}(?!\d)/,
  NUMERO = /(?<![\dA-Za-z])\d(?:[ .\/()-]{0,2}\d){4,}(?![\dA-Za-z])/,
  PLACA = /\b[A-Za-z]{3}[ -]?\d[A-Za-z0-9]\d{2}\b/,
  CHASSI = /\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{17}\b/
const TUDO = new RegExp(
  [/https?:\/\/\S+|www\.\S+/, /\S+@\S+\.\S+/, CHASSI, DATA, PLACA, NUMERO].map(r => r.source).join('|'),
  'g'
)
export function mascarar() {
  const valores = []
  return {
    valores,
    texto: s =>
      String(s)
        .slice(0, 600)
        .replace(/[«»]/g, '"')
        .replace(TUDO, v => {
          let i = valores.indexOf(v)
          if (i < 0) i = valores.push(v) - 1
          return `«${i + 1}»`
        }),
    abrir: s => String(s ?? '').replace(/«(\d+)»/g, (t, n) => valores[n - 1] ?? t)
  }
}
const oQueE = v =>
  new RegExp(`^(?:${DATA.source})$`).test(v)
    ? 'data'
    : /^https?|^www/i.test(v)
      ? 'link'
      : v.includes('@')
        ? 'e-mail'
        : /[A-Za-z]/.test(v)
          ? 'letras e números'
          : `${v.replace(/\D/g, '').length} números`
const PORQUES = [
  [/^PIS/, 'a ANTT que chegou está no CPF de uma pessoa, e para pessoa física o cadastro pede o PIS dela'],
  [
    /^CNH do propriet/,
    'a ANTT que chegou está no nome de outra pessoa, que não é o motorista da CNH; o cadastro precisa dos dados dela'
  ],
  [/^CNH/, 'traz os dados do motorista'],
  [/^CRLV/, 'traz placa, chassi e dono do veículo'],
  [/^ANTT/, 'mostra quem é o transportador registrado'],
  [/^Comprovante/, 'mostra o endereço do motorista']
]
// campos: [{ rotulo, nome, cheio }]. conversa: [{ minha, texto, nova }].
export function montar({
  situacao,
  conversa,
  campos,
  faltam,
  documentos = [],
  fotos = [],
  anotados = [],
  recebidos = [],
  agora = [],
  alertas = [],
  saber = ''
}) {
  const m = mascarar(),
    linhas = conversa.map(c => ({
      de: c.minha ? 'assistente' : 'pessoa',
      ...(c.nova && { nova: true }),
      texto: m.texto(c.texto)
    })),
    novas = linhas
      .filter(l => l.nova)
      .map(l => l.texto)
      .join(' ')
  const etiquetas = Object.fromEntries(
    m.valores
      .map((v, i) => [
        `«${i + 1}»`,
        { tipo: oQueE(v), serve_para: campos.filter(c => !ehTexto(c.nome) && entender(c.nome, v)).map(c => c.rotulo) }
      ])
      .filter(([k]) => novas.includes(k))
  )
  return {
    m,
    conteudo: JSON.stringify({
      situacao,
      conversa: linhas,
      etiquetas,
      faltam_dados: faltam,
      faltam_documentos: documentos.map(d => ({
        nome: d,
        porque: PORQUES.find(([r]) => r.test(d))?.[1] ?? 'faz parte do cadastro'
      })),
      acabou_de_mandar: agora,
      ja_recebidos: recebidos,
      ...(alertas.length && { alertas }),
      ...(saber && { sobre_a_empresa: saber }),
      fotos_ruins: fotos,
      tambem_aceita: campos.filter(c => !c.cheio && !faltam.includes(c.rotulo)).map(c => c.rotulo),
      ja_tenho: campos.filter(c => c.cheio).map(c => c.rotulo),
      anotado_agora: anotados
    })
  }
}
export function lerResposta(texto) {
  try {
    const j = JSON.parse(/\{[^]*\}/.exec(String(texto ?? ''))?.[0])
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null
  } catch {
    return null
  }
}
const MESES = [
  'JANEIRO',
  'FEVEREIRO',
  'MARCO',
  'ABRIL',
  'MAIO',
  'JUNHO',
  'JULHO',
  'AGOSTO',
  'SETEMBRO',
  'OUTUBRO',
  'NOVEMBRO',
  'DEZEMBRO'
]
// O valor tem de estar no que a pessoa escreveu: a IA nao pode completar nem inventar.
export function veioDele(valor, textos) {
  const t = semAcento(textos.join(' ')),
    v = semAcento(valor),
    numeros = (t.match(/\d+/g) ?? []).map(Number),
    colado = t.replace(/\D/g, '')
  const uf = /^[A-Z]{2}$/.test(v) && ESTADOS[Object.keys(ESTADOS).find(n => ESTADOS[n] === v && t.includes(n))]
  if (uf) return true
  return (
    (v.match(/\d+/g) ?? []).every(
      d =>
        numeros.includes(+d) ||
        (d.length > 4 && colado.includes(d)) ||
        (+d >= 1 && +d <= 12 && t.includes(MESES[+d - 1]))
    ) && (v.match(/[A-Z]+/g) ?? []).every(p => (p.length < 3 ? true : t.includes(p)))
  )
}
// Devolve so os dados que valem: [{ campo, valor }].
export function conferir(j, { campos, m, textos }) {
  const bons = []
  for (const d of Array.isArray(j.dados) ? j.dados.slice(0, 20) : []) {
    const c = campos.find(x => x.rotulo === d?.campo),
      bruto = m.abrir(d?.valor).trim()
    if (!c || !bruto || bons.some(b => b.campo === c)) continue
    const valor = entender(c.nome, bruto)
    if (valor && veioDele(bruto, textos)) bons.push({ campo: c, valor })
  }
  return bons
}
// Resposta que pode sair: sem etiqueta, link, numero comprido, promessa ou mentira sobre ser gente. Devolve o problema, ou null.
// saber: texto escrito pela equipe. Telefone, link e valor que estao la podem ir.
export function problema(t, saber = '') {
  let s = String(t ?? '').trim()
  if (s.length < 2) return 'a resposta veio vazia'
  if (s.length > 800) return 'a resposta está comprida demais: use no máximo 3 frases'
  if (/[«»{}]/.test(s)) return 'a resposta tem etiqueta ou código: escreva sem «» e sem chaves'
  if (saber)
    s = s
      .replace(/R\$\s?\d[\d.,]*\d|R\$\s?\d/g, v => (saber.includes(v) ? '' : v))
      .replace(/\S{5,}/g, v => {
        const x = v.replace(/^[("']+|[)"'.,;:!?]+$/g, '')
        return x.length > 4 && saber.split(/\s+/).some(y => y.replace(/^[("']+|[)"'.,;:!?]+$/g, '') === x) ? '' : v
      })
  if (/https?:|www\.|R\$|\d{5,}/i.test(s)) return 'a resposta tem link, valor ou número comprido: escreva sem isso'
  if (/\b(aprovad|garanti|garanto|liberad|contratad)/i.test(s))
    return 'a resposta parece prometer aprovação ou garantia: não prometa nada'
  if (/\bsou (um |uma )?(humano|humana|pessoa|atendente|gente)\b/i.test(s))
    return 'a resposta diz que você é uma pessoa: você é um assistente virtual'
  return null
}
export const podeSair = (t, saber) => !problema(t, saber)
const igual = s =>
  semAcento(String(s ?? ''))
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
// O que da para melhorar antes de mandar: uma segunda chance para a IA, com o motivo.
export function defeito(j, { campos, m, textos, docs = [], ultima = '', saber }) {
  if (j.acao === 'nada' && !String(j.resposta ?? '').trim()) return null
  const p = problema(j.resposta, saber)
  if (p) return p
  const bons = conferir(j, { campos, m, textos }).map(b => b.campo.rotulo),
    ruins = (Array.isArray(j.dados) ? j.dados : []).map(d => String(d?.campo ?? '')).filter(c => !bons.includes(c))
  if (ruins.length)
    return `estes dados não passaram na conferência: ${ruins.slice(0, 5).join(', ')}. O nome do campo não existe na lista, o número está errado ou incompleto, ou a pessoa não escreveu isso. Tire de "dados", não diga que anotou, e explique ou pergunte de novo`
  if (igual(ultima) && igual(j.resposta) === igual(ultima))
    return 'você já mandou esta mesma mensagem: responda ao que a pessoa disse agora e peça de outro jeito'
  const fala = String(j.resposta)
  if ((fala.match(/\?/g) ?? []).length > 1 && docs.length && campos.some(c => c.rotulo === j.proxima))
    return 'você pediu documento e dado na mesma mensagem: peça uma coisa só, o documento primeiro'
  return null
}
