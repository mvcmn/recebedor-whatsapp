// O que o motorista escreveu na conversa e serve para a ficha. Numero so entra se passa na conferencia; tudo fica em duvida (amarelo) para uma pessoa olhar.
import { cpfValido, dataValida } from './campos.js'
import { cnhValida, cnpjValido, dig, pisValido, placas, renavamValido, semAcento } from './motorista.js'

export const DIGITADO = 'digitado pelo motorista'
const fCpf = d => d.replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, '$1.$2.$3-$4'), fCnpj = d => d.replace(/(\d\d)(\d{3})(\d{3})(\d{4})(\d\d)/, '$1.$2.$3/$4-$5')
const DATAS = [['Vencimento CNH', /VALIDADE|VENCIMENTO|VENCE/], ['Data de nascimento', /NASC/], ['Data 1ª habilitação', /(1|PRIMEIRA)\W{0,3}A?\W*HABILIT/], ['Data expedição CNH', /EMISSAO|EXPEDI|EMITIDA/]]
const TEXTOS = [['Nome', /\b(?:MEU )?NOME(?: COMPLETO| DO MOTORISTA)?\b/], ['Nº RG', /\b(?:NUMERO DO )?RG\b/], ['Órgão expedidor RG', /\bORGAO(?: EMISSOR| EXPEDIDOR)?(?: DO RG)?\b/], ['Nome da mãe', /\b(?:NOME DA )?MAE\b/], ['Nome do pai', /\b(?:NOME DO )?PAI\b/], ['Bairro', /\bBAIRRO\b/], ['Cidade', /\bCIDADE\b/], ['Endereço', /\bENDERECO\b/]]

const VEICULO = [['Modelo', /\bMODELO\b/, /^[A-Z].*/], ['Cor predominante', /\bCOR\b/, /^[A-Z]{3,}$/], ['Eixos', /\b(?:NUMERO DE )?EIXOS\b/, /^[1-9]$/], ['Ano fabricação', /\bANO(?: DE)? FABRICACAO\b/, /^(19|20)\d\d$/], ['Ano modelo', /\bANO(?: DO)? MODELO\b/, /^(19|20)\d\d$/], ['Tipo', /\b(?:ESPECIE|TIPO)(?:\/TIPO)?\b/, /^[A-Z].*/], ['Proprietário no CRLV', /\b(?:NOME DO )?PROPRIETARIO\b/, /^[A-Z].*/]]

export function completar(ficha, mensagens) {
  const livre = c => c && !c.mexido && !c.conferido && (!c.valor.trim() || c.conferir), por = (c, valor) => { if (livre(c)) Object.assign(c, { valor, origem: DIGITADO, conferir: true }) }
  const sec = t => ficha.secoes.filter(s => s.titulo.startsWith(t)), campo = (s, n) => s?.campos.find(c => c.nome === n), mot = sec('3.')[0], dono = sec('1. Fornecedor')[0], veiculos = sec('2.')
  // Com cavalo e carreta, so preenche se ele disser qual e, ou se so em um falta.
  const veiculo = (t, n) => { const falta = veiculos.filter(v => livre(campo(v, n))), dito = /CARRETA|REBOQUE/.test(t) ? falta.filter(v => /carreta/.test(v.titulo)) : /CAVALO|CAMINHAO/.test(t) ? falta.filter(v => !/carreta/.test(v.titulo)) : falta; return dito.length === 1 ? campo(dito[0], n) : null }
  const linhas = mensagens.flatMap(m => String(m).split(/\n|;/)).map(l => l.trim()).filter(l => l && l.length < 300)
  for (const bruta of linhas) {
    const t = semAcento(bruta)
    for (const m of t.matchAll(/(?<!\d)\d(?:[ .\/-]{0,2}\d){7,13}(?!\d)/g)) {
      const d = dig(m[0]); if (dataValida(m[0]) || /^\d\d[/.-]\d\d[/.-]\d{4}$/.test(m[0])) continue
      if (d.length === 14 && cnpjValido(d)) por(campo(dono, 'CNPJ') ?? campo(dono, 'CPF'), fCnpj(d))
      else if (d.length === 11) {
        const ops = [['CPF', /CPF/, cpfValido(d) && campo(mot, 'CPF'), fCpf(d)], ['REG', /REGISTRO|CNH|HABILIT/, cnhValida(d) && campo(mot, 'Nº registro CNH (Detran)'), d], ['REN', /RENAVA/, renavamValido(d) && veiculo(t, 'RENAVAM'), d], ['PIS', /\bPIS\b/, pisValido(d) && campo(dono, 'PIS'), d]].filter(o => livre(o[2])), dita = ops.filter(o => o[1].test(t))
        // Telefone tambem tem 11 numeros: sem o nome do dado, so aceita se servir em um lugar so.
        const [o] = dita.length ? dita : ops.length === 1 && !/FONE|CELULAR|WHATS|ZAP|LIGA|CONTATO/.test(t) ? ops : []; if (o) por(o[2], o[3])
      } else if (d.length === 8 && (/CEP/.test(t) || /\d{5}-\d{3}/.test(m[0]))) por(campo(mot, 'CEP'), d.replace(/(\d{5})/, '$1-'))
      else if ((d.length === 8 || d.length === 9) && /ANTT|RNTRC/.test(t)) por(campo(dono, 'ANTT'), d)
    }
    const p = placas(t); if (p.length === 1) { const c = veiculo(t, 'Placa'); if (c) por(c, p[0]) }
    const ch = /(?<![A-Z0-9])(?=[A-Z0-9]*[A-Z])[A-HJ-NPR-Z0-9]{13}\d{4}(?![A-Z0-9])/.exec(t)?.[0]; if (ch) { const c = veiculo(t, 'Nº chassi'); if (c) por(c, ch) }
    const ds = [...t.matchAll(/(?<!\d)\d{2}[/.-]\d{2}[/.-]\d{4}(?!\d)/g)].map(m => dataValida(m[0])).filter(Boolean)
    if (ds.length === 1) { const dita = DATAS.find(([, r]) => r.test(t)), vagas = DATAS.map(([n]) => campo(mot, n)).filter(livre), c = dita ? campo(mot, dita[0]) : vagas.length === 1 ? vagas[0] : null; if (c) por(c, ds[0]) }
    const cat = /\bCAT(?:EGORIA)?\b\W*(?:E\s+)?(A[BCDE]|[ABCDE])\b/.exec(t)?.[1]; if (cat) por(campo(mot, 'Categoria CNH'), cat)
    // Texto livre so com o nome do dado na frente: "Bairro: Centro".
    for (const [n, r] of TEXTOS) { const m = new RegExp(`^\\W*(?:${r.source})\\s*(?:[:=-]|\\bE\\b)\\s*([A-Z0-9][A-Z0-9 .,'/-]{2,80})$`).exec(t); if (m) por(campo(mot, n), m[1].trim()) }
    for (const [n, r, serve] of VEICULO) { const m = new RegExp(`^\\W*(?:${r.source})(?: D[AO] (?:CAVALO|CAMINHAO|CARRETA|VEICULO))?\\s*(?:[:=-]|\\bE\\b)\\s*([A-Z0-9][A-Z0-9 .,'/&-]{0,80})$`).exec(t), v = m?.[1].trim(); if (v && serve.test(v)) { const c = veiculo(t, n); if (c) por(c, v) } }
    const eixos = /^\W*(?:SAO )?([1-9]) EIXOS\W*$/.exec(t)?.[1]; if (eixos) { const c = veiculo(t, 'Eixos'); if (c) por(c, eixos) }
    const esp = /ESPELHO\D{0,20}(\d{10})(?!\d)/.exec(t)?.[1]; if (esp) por(campo(mot, 'Nº CNH (espelho)'), esp)
  }
  return ficha
}
