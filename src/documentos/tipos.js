// Que documento e este: CNH, CRLV, ANTT, comprovante, recibo...
import { cnpjs, cpfs, semAcento } from './validadores.js'

const TIPOS = {
  CNH: [
    /CARTEIRA NACIONAL DE HABILITA/,
    /HABILITACAO/,
    /CAT\.? ?HAB|PERMISSAO|\bACC\b/,
    /FILIACAO/,
    /DRIVER LICENSE/,
    /N[O.]? REGISTRO/
  ],
  // Alem dos rotulos (miudos, somem na foto), os valores grandes que so aparecem no CRLV.
  CRLV: [
    /LICENCIAMENTO|CERTI\w* DE REGISTRO E L/,
    /RENAVAM/,
    /CHASSI/,
    /CMT|LOTACAO/,
    /COR PREDOMINANTE/,
    /EXERCICIO/,
    /CAMINHAO ?TRATOR|C\. ?TRATOR|REBOQUE/,
    /\bDPVAT\b|SEGURO OBRIGAT/,
    /CABINE ESTENDIDA|CARROCERIA/,
    /\bDIESEL\b/,
    /ESPECIE.{0,4}TIPO/,
    /ANO (?:FAB|MOD)/
  ],
  ANTT: [
    /RNTRC/,
    /TRANSPORTES TERRESTRES/,
    /\bANTT\b/,
    /REGISTRO NACIONAL DE\s+TRANSPORTADOR/,
    /TRANSPORTADORES RODOVIARIOS DE CARGAS/,
    /TRANSPORTADOR AUTONOMO|\bTAC\b|\bETC\b/
  ],
  VPO: [/PAMCARD/, /ROADCARD/, /PROTOCOLO VPO/, /RECIBO DE PAGAMENTO/, /ID ?VIAGEM/, /VALOR CARREGADO/],
  NF: [/DANFE/, /NOTA FISCAL ELETRONICA/, /NATUREZA DA OPERACAO/, /CHAVE DE ACESSO/],
  RG: [/REGISTRO GERAL/, /CARTEIRA DE IDENTIDADE/, /INSTITUTO DE IDENTIFICACAO/, /NATURALIDADE/],
  PIS: [
    /\bPIS\b/,
    /\bPASEP\b/,
    /\bNIT\b|\bNIS\b/,
    /CARTAO CIDADAO|CNIS|INSCRICAO DO TRABALHADOR/,
    /INTEGRACAO SOCIAL/,
    /CAIXA ECONOMICA/,
    /NOME DO EMPREGADO/
  ],
  RESIDENCIA: [
    /\bCEP\b/,
    /FATURA|CONTA DE/,
    /VENCIMENTO/,
    /CONSUMO|KWH|\bM3\b/,
    /ENERGIA|SANEAMENTO|AGUA|TELECOM|INTERNET/,
    /TOTAL A PAGAR/
  ]
}
export const NOMES = {
  CNH: 'CNH',
  CRLV: 'CRLV',
  ANTT: 'ANTT',
  VPO: 'Recibo de VPO',
  NF: 'Nota fiscal',
  RG: 'RG',
  PIS: 'PIS',
  RESIDENCIA: 'Comprovante de residência',
  MANUAL: 'Instruções (sem dados de cadastro)',
  OUTRO: 'Não reconhecido'
}
// Segunda pagina do CRLV digital: propaganda da Carteira Digital, sem dado nenhum.
export const ehPropaganda = t =>
  /CARTEIRA DIGITAL DE TRANSITO/.test(t) && /GUARDE ESTA PAGINA|POSSIBILIDADE DE OBTER ATE 40/.test(t)
export const ehManual = texto =>
  (semAcento(texto).match(/\b(CLICAR EM|CLIQUE EM|CLIQUE NELE|SELECIONAR|COLOCAR|PREENCHER)\b/g) ?? []).length >= 5
export function tipoDoTexto(texto, dica = '') {
  const t = semAcento(texto),
    d = semAcento(dica)
  if (ehManual(t)) return 'MANUAL'
  const nome = [
    [/\bCNH\b|HABILITACAO/, 'CNH'],
    [/CRLV|\bDOC(UMENTO)? (DO )?(CAVALO|CARRETA|CAMINHAO)/, 'CRLV'],
    [/ANTT|RNTRC/, 'ANTT'],
    [/ENDERECO|RESIDENCIA/, 'RESIDENCIA'],
    [/\bVPO\b/, 'VPO'],
    [/\bPIS\b/, 'PIS'],
    [/\bRG\b/, 'RG']
  ].find(([r]) => r.test(d))?.[1]
  const [tipo, pontos] = Object.entries(TIPOS)
    .map(([k, rs]) => [k, rs.filter(r => r.test(t)).length + (k === nome ? 1.5 : 0)])
    .sort((a, b) => b[1] - a[1])[0]
  return pontos >= 1.5 ? tipo : 'OUTRO'
}
// Titulo proprio de cada documento, para achar mais de um na mesma foto sem confundir com uma simples mencao.
const TITULO = {
  CNH: /CARTEIRA NACIONAL DE HABILITA/,
  CRLV: /LICENCIAMENTO/,
  RG: /REGISTRO GERAL|CARTEIRA DE IDENTIDADE/,
  ANTT: /REGISTRO NACIONAL DE TRANSPORTADOR|TRANSPORTES TERRESTRES/
}
export function outrosTipos(texto, principal) {
  if (['VPO', 'NF', 'MANUAL', 'OUTRO'].includes(principal)) return []
  const t = semAcento(texto)
  return Object.keys(TITULO).filter(
    k => k !== principal && TITULO[k].test(t) && TIPOS[k].filter(r => r.test(t)).length >= (k === 'RG' ? 2 : 3)
  )
}
// Quantas palavras tipicas de documento aparecem: diz se a foto esta do lado certo melhor do que a nota do leitor.
const TIPICAS =
  /\b(REPUBLICA|FEDERATIVA|BRASIL|MINISTERIO|CARTEIRA|NACIONAL|HABILITACAO|NOME|FILIACAO|IDENTIDADE|EMISSOR|NASCIMENTO|VALIDADE|REGISTRO|ASSINATURA|EMISSAO|CERTIFICADO|LICENCIAMENTO|VEICULO|RENAVAM|PLACA|CHASSI|MODELO|MARCA|ANO|COR|ESPECIE|TIPO|COMBUSTIVEL|DIESEL|CATEGORIA|MOTOR|PROPRIETARIO|TRANSPORTADOR|TRANSPORTES|TERRESTRES|RNTRC|ANTT|CPF|CNPJ|DATA|LOCAL|ENDERECO|BAIRRO|CIDADE|CEP|CONSUMO|VENCIMENTO|FATURA|CONTA|ENERGIA|CLIENTE|RUA|TOTAL|PAGAR|VALOR|TRABALHADOR|PIS|PASEP|OBSERVACOES|DOCUMENTO|ESTADO|SECRETARIA|TRANSITO|DEPARTAMENTO)\b/g
export const palavrasTipicas = t => new Set(semAcento(t).match(TIPICAS) ?? []).size
// Foto do caminhao, da carga, selfie: nenhuma palavra tipica e nenhum numero de documento.
export function semDocumento(paginas) {
  const t = semAcento(paginas.map(p => p.join('\n')).join('\n'))
  if (tipoDoTexto(t) !== 'OUTRO' || cpfs(t).length || cnpjs(t).length) return false
  return Math.max(0, ...paginas.flat().map(palavrasTipicas)) < 3
}
