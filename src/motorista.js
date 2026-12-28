// Reconhece os documentos do motorista terceiro e monta a ficha na ordem do Fleetcom (manual "Cadastro de Motorista").
// So preenche o que passa na conferencia (digito verificador ou formato); na duvida, deixa vazio.
import { cpfValido, dataValida } from './campos.js'

export const semAcento = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
export const dig = s => String(s).replace(/\D/g, '')
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')
const UF = `(?:${UFS.join('|')})`
export const CENTRO = '0003 - TERCEIROS'

const soma = (d, pesos) => pesos.reduce((t, p, i) => t + d[i] * p, 0)
export function cnpjValido(s) {
  const d = dig(s); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const dv = p => { const r = soma(d, p) % 11; return r < 2 ? 0 : 11 - r }, b = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  return dv(b) === +d[12] && dv([6, ...b]) === +d[13]
}
export function pisValido(s) {
  const d = dig(s); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const r = 11 - soma(d, [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) % 11
  return (r > 9 ? 0 : r) === +d[10]
}
export function renavamValido(s) {
  const d = dig(s).padStart(11, '0'); if (d.length !== 11 || /^0+$/.test(d)) return false
  return soma(d, [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) * 10 % 11 % 10 === +d[10]
}
export function cnhValida(s) {
  const d = dig(s); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  let desc = 0, a = soma(d, [9, 8, 7, 6, 5, 4, 3, 2, 1]) % 11; if (a >= 10) { a = 0; desc = 2 }
  let b = soma(d, [1, 2, 3, 4, 5, 6, 7, 8, 9]) % 11; b = b >= 10 ? 0 : b - desc; if (b < 0) b += 11
  return a === +d[9] && b === +d[10]
}
const fCpf = s => dig(s).replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, '$1.$2.$3-$4')
const fCnpj = s => dig(s).replace(/(\d\d)(\d{3})(\d{3})(\d{4})(\d\d)/, '$1.$2.$3/$4-$5')

const unicos = a => [...new Set(a)]
export const cpfs = t => unicos([...t.matchAll(/(?<![\d.])\d{3}\s?[.,]?\s?\d{3}\s?[.,]?\s?\d{3}\s?[-./]?\s?\d{2}(?!\d)/g)].map(m => dig(m[0])).filter(cpfValido))
const cnpjs = t => unicos([...t.matchAll(/(?<!\d)\d{2}\s?[.,]?\s?\d{3}\s?[.,]?\s?\d{3}\s?\/?\s?\d{4}\s?-?\s?\d{2}(?!\d)/g)].map(m => dig(m[0])).filter(cnpjValido))
const onze = t => unicos([...t.matchAll(/(?<!\d)\d{11}(?!\d)/g)].map(m => m[0]))
const datas = t => unicos([...t.matchAll(/(?<!\d)\d{2}[/.-]\d{2}[/.-]\d{4}(?!\d)/g)].map(m => dataValida(m[0])).filter(Boolean))
const valorData = s => +s.split('/').reverse().join('')
export const placas = t => unicos([...t.matchAll(/(?<![A-Z0-9])([A-Z]{3})[- ]?(\d[A-Z0-9]\d{2})(?![A-Z0-9])/g)].map(m => m[1] + m[2]))

const ROTULO = /NOME|FILIA|DOC|IDENTIDADE|EMISSOR|HABILITA|VALIDADE|REGISTRO|NACIONAL|NASCIMENTO|ASSINATURA|LOCAL|CATEGORIA|CPF|CNPJ|REPUBLICA|MINISTERIO|INFRAESTRUTURA|TRANSITO|SECRETARIA|TERRITORIO|BRASIL|PERMISSAO|OBSERVA|DATA|DADOS|AUTONOMO|CADASTRAD|SITUACAO|AGENCIA|TRANSPORTADORES RODO|TRANSPORTE RODOVIARIO DE CARGA|CERTIFICADO|TRANSPORTADOR|ENDERECO|EMISSAO/
const limparNome = s => s.replace(/[^A-Z' ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:[A-Z] )+|(?: [A-Z])+$/g, '')
// Tira a data que divide a linha com o nome (1a habilitacao) e a sujeira de ate duas letras antes dele.
const nomePessoa = bruto => { const s = bruto.replace(/\d{2}\/\d{2}\/\d{4}/g, ' '), n = limparNome(s).replace(/^(?:[A-Z]{1,2} )+/, ''); return n.length <= 80 && !/\d{2}/.test(s) && !ROTULO.test(n) && n.split(' ').filter(p => p.length > 2).length >= 2 ? n : null }
const nomeQualquer = s => { const n = s.replace(/[^A-Z0-9&.' -]/g, ' ').replace(/\s+/g, ' ').replace(/^[^A-Z0-9]+/, '').trim(); return n.length > 5 && n.length <= 100 && !ROTULO.test(n.replace(/BRASIL(?!EIR)/g, '')) && /[A-Z]{3}.* [A-Z]{2}/.test(n) ? n : null }

// Valor na mesma linha do rotulo, ou nas duas de baixo.
function depois(linhas, rotulo, aceita, alcance = 2) {
  for (let i = 0; i < linhas.length; i++) {
    const m = rotulo.exec(linhas[i]); if (!m) continue
    for (const c of [linhas[i].slice(m.index + m[0].length), ...linhas.slice(i + 1, i + 1 + alcance)]) { const v = aceita(c); if (v) return v }
  }
  return null
}
// CRLV e ANTT digitais: o nome vem na linha logo acima do CPF ou CNPJ.
function nomeAcimaDoDoc(linhas) {
  const i = linhas.findIndex(x => /^.{0,14}[\d.\/ -]{14,20}.{0,4}$/.test(x) && (cpfs(x)[0] || cnpjs(x)[0]))
  // Ate tres linhas acima: a foto as vezes poe um risco no meio. Letra solta no comeco e sujeira ("E. SILVA" nao e).
  for (const x of i > 0 ? linhas.slice(Math.max(0, i - 3), i).reverse() : []) { const n = nomeQualquer(x.replace(/^\W*[A-Z]\s+(?=[A-Z]{3})/, '')); if (n) return n }
  return null
}
const hojeNumero = () => +new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10).replace(/-/g, '')
const ESTADOS = { ACRE: 'AC', ALAGOAS: 'AL', AMAPA: 'AP', AMAZONAS: 'AM', BAHIA: 'BA', CEARA: 'CE', 'DISTRITO FEDERAL': 'DF', 'ESPIRITO SANTO': 'ES', GOIAS: 'GO', MARANHAO: 'MA', 'MATO GROSSO': 'MT', 'MATO GROSSO DO SUL': 'MS', 'MINAS GERAIS': 'MG', PARA: 'PA', PARAIBA: 'PB', PARANA: 'PR', PERNAMBUCO: 'PE', PIAUI: 'PI', 'RIO DE JANEIRO': 'RJ', 'RIO GRANDE DO NORTE': 'RN', 'RIO GRANDE DO SUL': 'RS', RONDONIA: 'RO', RORAIMA: 'RR', 'SANTA CATARINA': 'SC', 'SAO PAULO': 'SP', SERGIPE: 'SE', TOCANTINS: 'TO' }
const linhasDe = t => semAcento(t).split(/\r?\n/).map(l => l.trim()).filter(Boolean)

const TIPOS = {
  CNH: [/CARTEIRA NACIONAL DE HABILITA/, /HABILITACAO/, /CAT\.? ?HAB|PERMISSAO|\bACC\b/, /FILIACAO/, /DRIVER LICENSE/, /N[O.]? REGISTRO/],
  // Alem dos rotulos (miudos, somem na foto), os valores grandes que so aparecem no CRLV.
  CRLV: [/LICENCIAMENTO|CERTI\w* DE REGISTRO E L/, /RENAVAM/, /CHASSI/, /CMT|LOTACAO/, /COR PREDOMINANTE/, /EXERCICIO/, /CAMINHAO ?TRATOR|C\. ?TRATOR|REBOQUE/, /\bDPVAT\b|SEGURO OBRIGAT/, /CABINE ESTENDIDA|CARROCERIA/, /\bDIESEL\b/, /ESPECIE.{0,4}TIPO/, /ANO (?:FAB|MOD)/],
  ANTT: [/RNTRC/, /TRANSPORTES TERRESTRES/, /\bANTT\b/, /REGISTRO NACIONAL DE\s+TRANSPORTADOR/, /TRANSPORTADORES RODOVIARIOS DE CARGAS/, /TRANSPORTADOR AUTONOMO|\bTAC\b|\bETC\b/],
  VPO: [/PAMCARD/, /ROADCARD/, /PROTOCOLO VPO/, /RECIBO DE PAGAMENTO/, /ID ?VIAGEM/, /VALOR CARREGADO/],
  NF: [/DANFE/, /NOTA FISCAL ELETRONICA/, /NATUREZA DA OPERACAO/, /CHAVE DE ACESSO/],
  RG: [/REGISTRO GERAL/, /CARTEIRA DE IDENTIDADE/, /INSTITUTO DE IDENTIFICACAO/, /NATURALIDADE/],
  PIS: [/\bPIS\b/, /\bPASEP\b/, /\bNIT\b|\bNIS\b/, /CARTAO CIDADAO|CNIS|INSCRICAO DO TRABALHADOR/, /INTEGRACAO SOCIAL/, /CAIXA ECONOMICA/, /NOME DO EMPREGADO/],
  RESIDENCIA: [/\bCEP\b/, /FATURA|CONTA DE/, /VENCIMENTO/, /CONSUMO|KWH|\bM3\b/, /ENERGIA|SANEAMENTO|AGUA|TELECOM|INTERNET/, /TOTAL A PAGAR/]
}
export const NOMES = { CNH: 'CNH', CRLV: 'CRLV', ANTT: 'ANTT', VPO: 'Recibo de VPO', NF: 'Nota fiscal', RG: 'RG', PIS: 'PIS', RESIDENCIA: 'Comprovante de residência', MANUAL: 'Instruções (sem dados de cadastro)', OUTRO: 'Não reconhecido' }

// Segunda pagina do CRLV digital: propaganda da Carteira Digital, sem dado nenhum.
const ehPropaganda = t => /CARTEIRA DIGITAL DE TRANSITO/.test(t) && /GUARDE ESTA PAGINA|POSSIBILIDADE DE OBTER ATE 40/.test(t)
export const ehManual = texto => (semAcento(texto).match(/\b(CLICAR EM|CLIQUE EM|CLIQUE NELE|SELECIONAR|COLOCAR|PREENCHER)\b/g) ?? []).length >= 5

export function tipoDoTexto(texto, dica = '') {
  const t = semAcento(texto), d = semAcento(dica)
  if (ehManual(t)) return 'MANUAL'
  const nome = [[/\bCNH\b|HABILITACAO/, 'CNH'], [/CRLV|\bDOC(UMENTO)? (DO )?(CAVALO|CARRETA|CAMINHAO)/, 'CRLV'], [/ANTT|RNTRC/, 'ANTT'], [/ENDERECO|RESIDENCIA/, 'RESIDENCIA'], [/\bVPO\b/, 'VPO'], [/\bPIS\b/, 'PIS'], [/\bRG\b/, 'RG']].find(([r]) => r.test(d))?.[1]
  const [tipo, pontos] = Object.entries(TIPOS).map(([k, rs]) => [k, rs.filter(r => r.test(t)).length + (k === nome ? 1.5 : 0)]).sort((a, b) => b[1] - a[1])[0]
  return pontos >= 1.5 ? tipo : 'OUTRO'
}

// Titulo proprio de cada documento, para achar mais de um na mesma foto sem confundir com uma simples mencao.
const TITULO = { CNH: /CARTEIRA NACIONAL DE HABILITA/, CRLV: /LICENCIAMENTO/, RG: /REGISTRO GERAL|CARTEIRA DE IDENTIDADE/, ANTT: /REGISTRO NACIONAL DE TRANSPORTADOR|TRANSPORTES TERRESTRES/ }
function outrosTipos(texto, principal) {
  if (['VPO', 'NF', 'MANUAL', 'OUTRO'].includes(principal)) return []
  const t = semAcento(texto)
  return Object.keys(TITULO).filter(k => k !== principal && TITULO[k].test(t) && TIPOS[k].filter(r => r.test(t)).length >= (k === 'RG' ? 2 : 3))
}

// O que um documento bem lido sempre tem. Se faltar, o leitor tenta de novo mais de perto.
const ESPERADO = { CNH: ['cpf', 'nome', 'registro', 'validade', 'nascimento'], CRLV: ['placa', 'renavam', 'chassi', 'dono', 'modelo'], ANTT: ['rntrc', 'nome'], RESIDENCIA: ['endereco', 'cidade', 'cep'], PIS: ['pis'], RG: ['nome', 'rg'], VPO: ['protocolo', 'valor'] }
export function faltaLer(leituras) {
  const tipo = tipoDoTexto(leituras.join('\n')); if (tipo === 'MANUAL' || tipo === 'NF') return false
  if (!ESPERADO[tipo]) return true
  const { r } = lerCampos(tipo, leituras); return ESPERADO[tipo].some(k => !r[k])
}

// Quantas palavras tipicas de documento aparecem: diz se a foto esta do lado certo melhor do que a nota do leitor.
const TIPICAS = /\b(REPUBLICA|FEDERATIVA|BRASIL|MINISTERIO|CARTEIRA|NACIONAL|HABILITACAO|NOME|FILIACAO|IDENTIDADE|EMISSOR|NASCIMENTO|VALIDADE|REGISTRO|ASSINATURA|EMISSAO|CERTIFICADO|LICENCIAMENTO|VEICULO|RENAVAM|PLACA|CHASSI|MODELO|MARCA|ANO|COR|ESPECIE|TIPO|COMBUSTIVEL|DIESEL|CATEGORIA|MOTOR|PROPRIETARIO|TRANSPORTADOR|TRANSPORTES|TERRESTRES|RNTRC|ANTT|CPF|CNPJ|DATA|LOCAL|ENDERECO|BAIRRO|CIDADE|CEP|CONSUMO|VENCIMENTO|FATURA|CONTA|ENERGIA|CLIENTE|RUA|TOTAL|PAGAR|VALOR|TRABALHADOR|PIS|PASEP|OBSERVACOES|DOCUMENTO|ESTADO|SECRETARIA|TRANSITO|DEPARTAMENTO)\b/g
export const palavrasTipicas = t => new Set(semAcento(t).match(TIPICAS) ?? []).size

// Foto do caminhao, da carga, selfie: nenhuma palavra tipica e nenhum numero de documento.
export function semDocumento(paginas) {
  const t = semAcento(paginas.map(p => p.join('\n')).join('\n'))
  if (tipoDoTexto(t) !== 'OUTRO' || cpfs(t).length || cnpjs(t).length) return false
  return Math.max(0, ...paginas.flat().map(palavrasTipicas)) < 3
}

const LER = {
  // c: as mesmas linhas sem mudar maiuscula/minuscula. Na CNH tudo e maiusculo: letra minuscula e sujeira da foto.
  CNH(t0, l0, c) {
    const acertar = x => x.replace(/(?<!\d)(\d{2})[ /]?(\d{2})\/(\d{4})(?!\d)/g, '$1/$2/$3') // barra que a leitura perdeu
    const t = acertar(t0), l = l0.map(acertar), r = {}, cpf = cpfs(t)[0]
    const limpo = c.map(x => acertar(x).replace(/\S*[a-z]\S*/g, ' '))
    if (cpf) r.cpf = fCpf(cpf)
    r.espelho = /ESPELHO (\d{10})\b/.exec(t)?.[1]
    r.registro = onze(t).find(n => n !== cpf && cnhValida(n))
    const nomeCnh = x => /^\W*\d{2}\/\d{2}\/\d{4}/.test(x) ? null : nomePessoa(x.replace(/\S*\d\S*/g, ' '))
    const iN = l.findIndex(x => /(?:^|\W)NOME(?: E SOBRENOME)?\b/.test(x) && !/SURNAME/.test(x))
    if (iN >= 0) r.nome = [limpo[iN + 1], limpo[iN + 2]].filter(Boolean).map(nomeCnh).find(Boolean)
    // Palavra mal lida logo antes do nome: pode ser o primeiro nome.
    if (r.nome) r.nomeCortado = c.slice(iN + 1, iN + 3).some(x => new RegExp(`[A-Za-z]{3,}\\W{0,3}${r.nome.split(' ')[0]}`).test(x) && /[a-z]/.test(x.split(r.nome.split(' ')[0])[0]))
    const id = new RegExp(`(\\d[\\d.]{3,12}-?[\\dX]?)\\s+(SSP|SESP|SEJUSP|SJS|SJTC|SDS|PC|PM|IFP|IGP|IIRGD|DETRAN|DIC|MTPS|CTPS|SESDC|SSPDS)[\\s/-]*(${UF})?\\b`).exec(t)
    if (id) { r.rg = id[1]; r.orgao = [id[2], id[3]].filter(Boolean).join(' ') }
    // Categoria: a ultima da linha (antes dela vem a ACC e a permissao).
    const iC = l.findIndex(x => /CAT\.? ?HAB/.test(x))
    for (const x of iC < 0 ? [] : limpo.slice(iC + 1, iC + 3)) {
      const cs = [...x.matchAll(/(?<![A-Z])(A[BCDE]|[ABCDE])(?![A-Z])/g)].map(m => m[1]), cat = cs.filter(k => k.length > 1).at(-1) ?? cs.at(-1)
      if (cat) { r.categoria = cat; break }
    }
    // Datas pelo rotulo. Trocar validade por emissao e pior do que deixar vazio.
    const hoje = hojeNumero(), dep = k => datas(l.slice(k + 1, k + 3).join('\n'))
    l.forEach((x, k) => {
      if (/SURNAME|ISSUING|FECHA/.test(x)) return
      const ds = dep(k).sort((a, b) => valorData(a) - valorData(b)); if (!ds.length) return
      if (/VALIDADE/.test(x)) {
        const outra = /EMISSAO/.test(x) ? 'emissao' : 'primeira'
        if (ds.length > 1) { r.validade ??= ds.at(-1); r[outra] ??= ds[0] } else if (valorData(ds[0]) > hoje) r.validade ??= ds[0]
      } else if (/NASCIMENTO/.test(x)) r.nascimento ??= valorData(ds[0]) < hoje - 160000 ? ds[0] : undefined
      else if (/HABILITACAO$|HABILITACAO\W*$/.test(x) && /NOME/.test(x)) r.primeira ??= dep(k)[0]
      else if (/DATA (?:DE )?EMISSAO/.test(x)) r.emissao ??= valorData(ds[0]) <= hoje ? ds[0] : undefined
    })
    const ds = datas(t).sort((a, b) => valorData(a) - valorData(b))
    // Nascimento < 1a habilitacao < emissao < validade: com exatamente quatro datas, a ordem diz qual e qual.
    if (ds.length === 4) { r.nascimento ??= ds[0]; r.primeira ??= ds[1]; r.emissao ??= ds[2]; r.validade ??= ds[3] }
    const iL = l.findIndex(x => /\bLOCAL\b/.test(x) && !/NASCIMENTO|PLACE/.test(x))
    const local = iL >= 0 && new RegExp(`[A-Z]{3}[A-Z ]*\\s*[,/-]\\s*(${UF})\\b`).exec(l.slice(iL, iL + 3).join('\n'))
    r.uf = local ? local[1] : ESTADOS[l.map(x => x.replace(/[^A-Z ]/g, '').trim()).find(x => ESTADOS[x])]
    const f = l.findIndex(x => /FILIACAO/.test(x) && !/FILIATION/.test(x))
    if (f >= 0) {
      let fim = l.findIndex((x, k) => k > f && /PERMISS|ASSINAT|CAT\.? ?HAB|REGISTRO|NACIONAL|OBSERV/.test(x)); if (fim < 0) fim = f + 6
      const n = []
      for (const y of limpo.slice(f + 1, fim)) { const x = y.replace(/\S*\d\S*/g, ' '), nome = nomePessoa(x), so = limparNome(x).replace(/^(?:[A-Z]{1,2} )+/, ''); if (nome) n.push(nome); else if (n.length === 2 && /^[A-Z]{4,}$/.test(so)) n.push(so) }
      if (n.length === 2) [r.pai, r.mae] = n
      else if (n.length === 3) { // um dos nomes ocupa duas linhas: e o que tem a linha mais comprida
        [r.pai, r.mae] = n[1].length >= n[0].length ? [n[0], `${n[1]} ${n[2]}`] : [`${n[0]} ${n[1]}`, n[2]]; r.filiacaoIncerta = true
      } else r.filiacaoIncerta = true
    }
    return r
  },
  CRLV(t, l) {
    const r = {}
    r.renavam = onze(t).find(renavamValido)
    r.placa = placas(t)[0]
    r.chassi = [...t.matchAll(/(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/g)].map(m => m[0]).find(c => /[A-Z]/.test(c) && /\d{4}$/.test(c))
    // Fabricacao e modelo na mesma linha; so depois em linhas seguidas (o exercicio vem logo antes e confunde).
    const anos = sep => [...t.matchAll(new RegExp(`(?<!\\d)((?:19|20)\\d\\d)(?=${sep}((?:19|20)\\d\\d)(?!\\d))`, 'g'))].find(m => m[2] - m[1] === 0 || m[2] - m[1] === 1)
    const a = anos('[ \\t]+') ?? anos('\\s+')
    if (a) [, r.fabricacao, r.anoModelo] = a
    r.modelo = depois(l, /MARCA ?[/!|I]? ?MODELO(?: ?[/!|I]? ?VERSAO)?/, s => /^\W*((?:[A-Z]{1,4}\/)?[A-Z.]+\/[A-Z0-9][A-Z0-9 ./-]{2,40})/.exec(s)?.[1].replace(/ (DADOS|CAT|ASSINADO).*$/, '').trim())
    r.especie = /\b(CARGA|TRACAO|ESPECIAL|MISTO)\s+(CAMINHAO[- ]?TRATOR|CAMINHAO|SEMI[- ]?REBOQUE|REBOQUE|CAMINHONETE|CAMIONETA)\b/.exec(t)?.[0]
    r.especie ??= /\b(?:CAR|TRA|ESP|MIS)\/ ?[SC]\.? ?(?:REBOQUE|TRATOR|CAMINHAO)\b/.exec(t)?.[0] // CRLV antigo, de papel
    r.modelo ??= /(?<![A-Z])(?:M\.? ?BENZ|SCANIA|VOLVO|VW|IVECO|DAF|FORD|MAN|SR|REB)\/[A-Z0-9][A-Z0-9 .-]{2,25}[A-Z0-9]/.exec(t)?.[0].replace(/ (?:DA[A-Z]OS|ESPECIE|CAT|COTA)\b.*$/, '')
    // CRLV digital: no PDF os valores vem longe dos rotulos. O modelo fica na linha acima da especie.
    const iE = l.findIndex(x => r.especie && x.includes(r.especie))
    if (!r.modelo && iE > 0 && /^[A-Z0-9.]{1,12}\/[A-Z0-9][A-Z0-9 .\/-]{2,50}$/.test(l[iE - 1])) r.modelo = l[iE - 1]
    r.cor = /\b(BRANCA|PRETA|PRATA|CINZA|VERMELHA|AZUL|VERDE|AMARELA|LARANJA|MARROM|BEGE|DOURADA|ROXA|ROSA|GRENA|FANTASIA)\b/.exec(t)?.[1]
    r.eixos = /(?<![\d.])([1-9])\s+\d{2}P\b/.exec(t)?.[1] ?? depois(l, /EIXOS\b(?! LOTACAO)/, s => /^\W*([1-9])(?!\d)/.exec(s)?.[1], 1)
    const loc = new RegExp(`([A-Z][A-Z ]{2,30}?)[ ,/-]+(${UF})\\s+\\d{2}/\\d{2}/\\d{4}`).exec(t)
    if (loc) { r.cidade = loc[1].replace(/^(?:(?!SAO |RIO |BOA |BOM |DOM |PAU |ITA |ITU |JAU |LUZ |SUL |TRES )[A-Z]{1,3} )+/, '').replace(/^I(?=[BCDFGJKLMNPQRSTVWXZ][AEIOU])/, '').trim(); r.uf = loc[2] }
    const doc = cnpjs(t)[0]; r.dono = doc ? fCnpj(doc) : cpfs(t).find(c => c !== r.renavam) && fCpf(cpfs(t).find(c => c !== r.renavam))
    r.donoNome = nomeAcimaDoDoc(l) ?? depois(l, /(?:^|\W)NOME\b/, nomeQualquer)
    r.carreta = /REBOQUE/.test(r.especie ?? '') || /^(SR|REB|R)\//.test(r.modelo ?? '')
    return r
  },
  ANTT(t, l) {
    // Print da consulta no site da ANTT: o CPF/CNPJ vem escondido (XX.XXX.123/0001-XX).
    const q = /\b(?:ETC|TAC|CTC) ?- ?(.{5,90}?)\s+(X[X. ]+[\d./]+-?XX)\s+(\d{8,9})\s+([A-Z]+)/.exec(t)
    if (q) return { nome: nomeQualquer(q[1]), mascara: dig(q[2]), rntrc: q[3], situacao: q[4], placas: placas(t) }
    const doc = cnpjs(t)[0], cpf = cpfs(t)[0]
    return { rntrc: (/RNTRC[^\d]{0,60}(\d{8,9})(?!\d)/.exec(t) ?? /\b(?:ETC|TAC|CTC)\s+(\d{8,9})(?!\d)/.exec(t) ?? /(?<![\d.])(0\d{8})(?!\d)/.exec(t))?.[1], doc: doc ? fCnpj(doc) : cpf && fCpf(cpf), nome: nomeAcimaDoDoc(l) ?? depois(l, /(?:^|\W)(?:NOME(?: ?\/ ?RAZAO SOCIAL)?|RAZAO SOCIAL)\b\W*/, nomeQualquer), placas: placas(t) }
  },
  RESIDENCIA(t0) {
    // Em algumas contas em PDF o rotulo vem colado depois do valor: "89000-000CEP: CIDADE SCCIDADE:".
    const t = t0.replace(/(\S)(CEP|CIDADE|NOME|ENDERECO|CPF\/CNPJ):/g, '$1 $2:'), l = t.split('\n').map(x => x.trim()).filter(Boolean), r = {}
    const CEP = /(?<!\d)\d{2}\.?\d{3}-?\s?\d{3}(?!\d)/, EMPRESA = /CNPJ|INSC|0800|WWW|\bSEDE\b|DISTRIBUI|COMPANHIA|\bS\.? ?\/?A\b|BLOCO|SANEAMENTO|MATRIZ|FILIAL|TELEFON/
    const temCep = x => CEP.test(x) && (/CEP/.test(x) || /\d{5}-\d{3}/.test(x)) && !/CHAVE|PROTOCOLO|\d{3}\.\d{3}\.\d{3}-/.test(x)
    // O endereco da propria companhia (luz, agua, telefone) nunca serve.
    const i = l.findIndex((x, k) => temCep(x) && !EMPRESA.test([l[k - 1], x, l[k + 1]].filter(y => y && !/CPF\/CNPJ/.test(y)).join(' ')))
    const RUA = /\b(RUA|R\.|R(?= [A-Z][A-Z ]+,? \d)|AV\.?|AVENIDA|TRAVESSA|TV\.?|ESTRADA|ESTR\.?|ROD\.?|RODOVIA|ALAMEDA|AL\.?|PRACA|PC\.?|SERVIDAO)\s+[A-Z0-9]/
    const cidade = x => { const c = new RegExp(`([A-Z][A-Z ]{2,30}?)\\s*[-/, ]\\s*(?:ESTADO\\W+|UF\\W+)?(${UF})(?![A-Z])`).exec(x.replace(/CEP\W*/, '')); if (c) { r.cidade ??= c[1].trim(); r.uf ??= c[2] } }
    if (i >= 0) {
      r.cep = dig(CEP.exec(l[i])[0]).replace(/(\d{5})(\d{3})/, '$1-$2'); cidade(l[i])
      for (let k = i; k >= Math.max(0, i - 3); k--) { const m = RUA.exec(l[k]); if (m) { r.endereco = l[k].slice(m.index).replace(/\s*CEP.*$/, ''); const b = l[k + 1]?.replace(/^[^A-Z]+/, '').replace(/^[A-Z] /, ''); if (i - k === 2 && /^[A-Z][A-Z .]{3,40}$/.test(b)) r.bairro = b; break } }
    }
    for (const [k, x] of l.entries()) {
      const e = /^\W*ENDERECO\W+(.{8,90})$/.exec(x)
      if (e && /\d/.test(e[1]) && !EMPRESA.test(x)) r.endereco ??= e[1].replace(/\s+[|)].*$/, '')
      if (/^ENDERECO:?$/.test(x) && k > 1 && /\d/.test(l[k - 2]) && !CEP.test(l[k - 2])) { r.endereco ??= l[k - 2].replace(/\W+$/, ''); r.bairro ??= l[k - 1].split(' - ')[0] }
      const c = /^\W*(?:CIDADE|MUNICIPIO)\W+([A-Z].+)$/.exec(x); if (c && !EMPRESA.test(x)) cidade(c[1])
    }
    r.bairro ??= /BAIRRO\W+([A-Z][A-Z .]{2,40}?)(?=\s{2,}|\s+(?:CEP|CIDADE)|$)/m.exec(t.split('\n').filter(x => !EMPRESA.test(x)).join('\n'))?.[1]
    if (!r.endereco && !r.cidade) delete r.cep // CEP sozinho costuma ser o da companhia
    return r
  },
  PIS: t => ({ pis: onze(t.replace(/(\d{3})\.(\d{5})\.(\d{2})-?(\d)/g, '$1$2$3$4')).find(n => pisValido(n)) }),
  RG(t, l) {
    const r = { nome: depois(l, /(?:^|\W)NOME\b/, nomePessoa), rg: /(?<!\d)\d{1,2}\.\d{3}\.\d{3}-?[\dX]?(?!\d)/.exec(t)?.[0], cpf: cpfs(t)[0] && fCpf(cpfs(t)[0]) }
    r.expedicao = depois(l, /EXPEDICAO/, s => datas(s)[0]); r.nascimento = depois(l, /NASCIMENTO/, s => datas(s).at(-1)); return r
  },
  VPO(t) {
    const doc = /CONTRATADO[\s\S]*/.exec(t)?.[0] ?? ''
    return {
      id: /VIAGEM\W{0,4}\s*(\d{9}-\d)/.exec(t)?.[1], protocolo: /(?<!\d)\d{20}(?!\d)/.exec(t)?.[0], valor: /VALOR CARREGADO\W*R\$?\s*([\d.]+,\d{2})/.exec(t)?.[1],
      placa: placas(/PLACA[\s\S]{0,40}/.exec(t)?.[0] ?? '')[0], notas: /(?<!\d)\d{4,9}(?:\/\d{4,9})+(?!\d)/.exec(t)?.[0], tag: /TAG\W+(\d{6,16})/.exec(t)?.[1],
      rntrc: /RNTRC\W+(\d{8,9})/.exec(doc)?.[1], doc: cnpjs(doc)[0] ? fCnpj(cnpjs(doc)[0]) : cpfs(doc)[0] && fCpf(cpfs(doc)[0])
    }
  },
  NF: t => ({ numero: /(?:N[O.]*|NUMERO)\W{0,3}(\d{3}\.\d{3}\.\d{3}|\d{4,9})(?!\d)/.exec(t)?.[1]?.replace(/\./g, '').replace(/^0+/, '') })
}

// Campos com digito verificador: um numero que passou na conta dificilmente foi lido errado.
const COM_DV = ['cpf', 'registro', 'renavam', 'doc', 'dono', 'pis']
// Junta as leituras da mesma pagina: vale o valor que mais apareceu. "duvida": so uma leitura achou, ou elas discordam.
export function lerCampos(tipo, leituras) {
  const vistos = {}, r = {}, divergentes = [], duvida = new Set()
  for (const x of leituras) {
    for (const [k, v] of Object.entries(LER[tipo]?.(semAcento(x), linhasDe(x), String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\r?\n/).map(y => y.trim()).filter(Boolean)) ?? {})) {
      if (v == null || v === false || v === '' || (Array.isArray(v) && !v.length)) continue
      const chave = JSON.stringify(v), a = (vistos[k] ??= []).find(y => y.chave === chave)
      if (a) a.votos++; else vistos[k].push({ chave, v, votos: 1 })
    }
  }
  for (const [k, lista] of Object.entries(vistos)) {
    lista.sort((a, b) => b.votos - a.votos)
    let [m] = lista
    const limpa = lista.find(y => y !== m && typeof y.v === 'string' && y.v.length > 4 && String(m.v).endsWith(y.v)) // sobra a leitura sem sujeira na frente
    if (limpa) m = limpa
    r[k] = m.v
    if (typeof m.v !== 'string') continue
    const outra = lista.find(y => y !== m && !y.v.endsWith(m.v) && !m.v.endsWith(y.v))
    if (leituras.length > 1 && !COM_DV.includes(k) && (m.votos < 2 || outra)) duvida.add(k)
    if (outra && outra.votos >= m.votos && ['espelho', 'placa', 'chassi', 'rg', 'nascimento', 'validade', 'emissao', 'rntrc', 'protocolo', 'valor'].includes(k)) divergentes.push([k, m.v, outra.v])
  }
  if (r.nomeCortado) duvida.add('nome')
  if (r.filiacaoIncerta) { duvida.add('pai'); duvida.add('mae') }
  return { r, divergentes, duvida }
}
// Frente e verso em arquivos separados viram um documento so.
function fundir(lista) {
  if (lista.length < 2) return lista[0]
  const m = { tipo: lista[0].tipo, forte: lista.some(a => a.forte), r: {}, duvida: new Set(), origem: lista[0].origem, de: {}, dica: lista.map(a => a.dica).join(' ') }
  for (const a of lista) for (const [k, x] of Object.entries(a.r)) {
    // Outra foto do mesmo documento: igual tira a duvida; diferente e sem duvida vale mais.
    if (m.r[k] == null || (x != null && m.duvida.has(k) && !a.duvida.has(k) && m.r[k] !== x)) { m.r[k] = x; m.de[k] = a.origem; m.duvida.delete(k); if (a.duvida.has(k)) m.duvida.add(k) } else if (m.r[k] === x && m.de[k] !== a.origem) m.duvida.delete(k)
  }
  return m
}

const TAGS = [[/SEM ?PARAR/, 'Sem Parar'], [/VELOE/, 'Veloe'], [/MOVE ?MAIS/, 'MoveMais'], [/TAGGY|EDENRED/, 'Taggy']]
const NOME_CAMPO = { espelho: 'Nº CNH (espelho)', placa: 'Placa', chassi: 'Chassi', rg: 'RG', nascimento: 'Data de nascimento', validade: 'Validade da CNH', emissao: 'Emissão da CNH', rntrc: 'ANTT', protocolo: 'Protocolo VPO', valor: 'Valor do pedágio' }

// Tipo e campos de um documento, pagina por pagina.
export function analisarDoc(d) {
  const achados = [], avisos = []
  let anterior = null, leu = false; const tipos = new Set(), vazios = new Set()
  const manual = ehManual(d.paginas.map(p => p[0]).join('\n'))
  for (const p of manual ? [] : d.paginas) {
    if (ehPropaganda(semAcento(p[0]))) continue
    let tipo = tipoDoTexto(p.join('\n'), d.paginas.length === 1 ? d.dica : '')
    if (tipo === 'OUTRO' && anterior) tipo = anterior // verso da mesma CNH, segunda via do CRLV
    anterior = tipo; tipos.add(tipo)
    if (!LER[tipo]) continue
    const juntos = outrosTipos(p.join('\n'), tipo)
    if (juntos.length) avisos.push(`${d.origem} tem mais de um documento na mesma foto (${[tipo, ...juntos].map(k => NOMES[k]).join(', ')}). Confira cada dado, ou peça uma foto de cada um.`)
    if (tipo === 'CNH' && (semAcento(p[0]).match(/CARTEIRA NACIONAL DE HABILITA/g) ?? []).length > 1 && cpfs(semAcento(p[0])).length > 1) avisos.push(`${d.origem} parece ter mais de uma CNH na mesma foto. Li só a primeira: peça uma foto de cada.`)
    for (const k of juntos) { tipos.add(k); const x = lerCampos(k, p); achados.push({ tipo: k, forte: true, r: x.r, duvida: new Set(Object.keys(x.r)), dica: semAcento(`${d.origem} ${d.dica ?? ''}`), origem: `${NOMES[k]} · ${d.origem}` }) }
    const { r, divergentes, duvida } = lerCampos(tipo, p)
    if (Object.keys(r).length) leu = true; else vazios.add(tipo)
    for (const [k, a, b] of divergentes) avisos.push(`Confira ${NOME_CAMPO[k]} em ${d.origem}: li "${a}" e também "${b}".`)
    // forte: nao se sabe de quem e o dado. Sem isso, a duvida e so da leitura, e o valor vale.
    achados.push({ tipo, r, forte: !!d.incerto || !!juntos.length, duvida: d.incerto || juntos.length ? new Set(Object.keys(r)) : duvida, dica: semAcento(`${d.origem} ${d.dica ?? ''}`), origem: `${NOMES[tipo]} · ${d.origem}` })
  }
  if (!leu) for (const k of vazios) avisos.push(`${NOMES[k]} (${d.origem}): não consegui ler. Preencha à mão olhando o documento, ou peça uma foto mais nítida ou o PDF original.`)
  const documento = { origem: d.origem, arquivo: d.arquivo, chave: d.chave ?? d.arquivo, ...(d.pagina && { pagina: d.pagina }), por: d.por ?? '', incerto: !!d.incerto, tipo: manual ? NOMES.MANUAL : tipos.size ? [...tipos].map(t => NOMES[t]).join(' + ') : 'Nada legível' }
  return { achados, avisos, documento }
}

// docs: [{ origem, dica, paginas }] de uma pessoa; mensagens: [texto]; numero: telefone do contato.
export function montarMotorista({ docs, mensagens = [], numero = '' }) {
  const lidos = docs.map(analisarDoc), achados = lidos.flatMap(x => x.achados), avisos = lidos.flatMap(x => x.avisos), documentos = lidos.map(x => x.documento)
  const incertos = new Set(lidos.filter(x => x.documento.incerto).flatMap(x => x.achados.map(a => a.origem)))
  const de = tipo => achados.filter(a => a.tipo === tipo)
  // Primeiro valor existente entre as fontes, com a origem.
  const v = (...pares) => { for (const [a, k] of pares) if (a?.r[k]) return { valor: a.r[k], origem: a.de?.[k] ?? a.origem, ...(a.duvida.has(k) && (a.forte ? { conferir: true } : { leve: true })) }; return { valor: '' } }
  const fixo = (valor, origem) => ({ valor: valor ?? '', origem: valor ? origem : undefined, ...(valor && incertos.has(origem) && { conferir: true }) })
  const casa = fundir(de('RESIDENCIA').sort((a, b) => Object.keys(b.r).length - Object.keys(a.r).length).slice(0, 1)), pis = de('PIS').find(a => a.r.pis), rg = de('RG')[0], vpo = de('VPO')[0]
  const veiculos = [...Map.groupBy(de('CRLV'), (a, i) => a.r.placa ?? a.r.renavam ?? i).values()].map(fundir).sort((a, b) => !!a.r.carreta - !!b.r.carreta)
  const cavalo = veiculos.find(x => !x.r.carreta), carreta = veiculos.find(x => x.r.carreta)

  // ANTT: frente e verso separados se completam; duas ANTTs de donos diferentes sao uma do cavalo e outra da carreta.
  let antts = de('ANTT').filter(a => a.r.rntrc || a.r.doc || a.r.nome)
  const semDono = antts.filter(a => !a.r.doc && !a.r.mascara && !a.r.nome), comDono = antts.filter(a => !semDono.includes(a))
  if (comDono.length === 1 && semDono.length) antts = [fundir([...comDono, ...semDono])]
  // CNPJ escondido no print: se bate com o dono do CRLV, usa o do CRLV.
  for (const a of antts) if (a.r.mascara) {
    const d = veiculos.find(x => x.r.dono && a.r.mascara.length > 4 && dig(x.r.dono).includes(a.r.mascara))?.r.dono
    if (d) a.r.doc = d; else avisos.push(`O print da ANTT esconde o CPF ou CNPJ de ${a.r.nome ?? 'quem é o transportador'}. Preencha à mão ou peça o certificado.`)
    if (a.r.situacao && a.r.situacao !== 'ATIVO') avisos.unshift(`Situação da ANTT: ${a.r.situacao}.`)
  }
  const ehDa = (a, x, palavra) => new RegExp(palavra).test(a.dica) || (x?.r.placa && (a.dica.includes(x.r.placa) || a.r.placas?.includes(x.r.placa)))
  const daCavalo = antts.find(a => ehDa(a, cavalo, 'CAVALO'))
  const anttCarreta0 = antts.length > 1 ? antts.find(a => a !== daCavalo && ehDa(a, carreta, 'CARRETA')) ?? (antts.length === 2 && daCavalo ? antts.find(a => a !== daCavalo) : undefined) : undefined
  const antt = antts.find(a => a !== anttCarreta0 && ehDa(a, cavalo, 'CAVALO')) ?? antts.find(a => a !== anttCarreta0)
  const anttCarreta = anttCarreta0 && antt && (anttCarreta0.r.rntrc !== antt.r.rntrc || anttCarreta0.r.doc !== antt.r.doc) ? anttCarreta0 : undefined
  if (antts.length > 1 && !anttCarreta && new Set(antts.map(a => a.r.rntrc)).size > 1) avisos.unshift('Há mais de uma ANTT e não deu para saber qual é do cavalo e qual é da carreta. Confira o proprietário.')

  const donoDoc = antt ? antt.r.doc : cavalo?.r.dono, donoOrigem = antt?.r.doc ? antt.origem : cavalo?.origem
  // CNH: junta frente, verso e tela do aplicativo da mesma pessoa e separa motorista de proprietario.
  const cnhs = de('CNH').filter(a => Object.keys(a.r).length), cpfsCnh = unicos(cnhs.map(a => a.r.cpf).filter(Boolean))
  const pessoas = cpfsCnh.length < 2 ? (cnhs.length ? [fundir(cnhs.sort((a, b) => !!b.r.cpf - !!a.r.cpf))] : []) : cpfsCnh.map(c => fundir(cnhs.filter(a => a.r.cpf === c)))
  let cnh = pessoas[0], cnhDono
  if (pessoas.length > 1) {
    cnhDono = pessoas.find(a => /PROPRIET|\bDONO\b/.test(a.dica)) ?? pessoas.find(a => a.r.cpf === donoDoc && !/MOTORISTA/.test(a.dica))
    const outros = pessoas.filter(a => a !== cnhDono)
    cnh = outros.find(a => /MOTORISTA/.test(a.dica)) ?? (cnhDono && outros.length === 1 ? outros[0] : undefined)
    avisos.unshift(cnh ? `Há duas CNHs. Usei ${cnh.r.nome ?? cnh.r.cpf} como motorista${cnhDono ? ` e ${cnhDono.r.nome ?? cnhDono.r.cpf} como proprietário` : ''}. Confirme.` : 'Há CNHs de pessoas diferentes e não deu para saber quem é o motorista. Marque só a CNH dele e leia de novo.')
  }
  if (cnh?.r.validade && valorData(cnh.r.validade) < hojeNumero()) avisos.unshift(`CNH vencida em ${cnh.r.validade}.`)
  if (cnh?.r.filiacaoIncerta) avisos.push('Filiação da CNH: não deu para separar pai e mãe com certeza. Confira olhando o documento.')

  const pj = donoDoc && dig(donoDoc).length === 14, mesmo = !!donoDoc && donoDoc === cnh?.r.cpf
  const pessoa = mesmo ? cnh : cnhDono?.r.cpf === donoDoc ? cnhDono : null, moradia = mesmo ? casa : null
  const txt = semAcento(mensagens.join('\n'))
  const fone = numero ? { ...fixo(numero.replace(/^55(?=\d{10,11}$)/, ''), 'contato do WhatsApp, confira se é o do motorista'), leve: true } : fixo()
  if (antt?.r.doc && cavalo?.r.dono && antt.r.doc !== cavalo.r.dono) avisos.push('O dono da ANTT não é o mesmo do CRLV do cavalo. O manual manda usar o responsável da ANTT.')
  if (vpo?.r.placa && cavalo?.r.placa && vpo.r.placa !== cavalo.r.placa) avisos.push(`O recibo de VPO é da placa ${vpo.r.placa}, mas o CRLV é da ${cavalo.r.placa}.`)
  if (vpo?.r.doc && donoDoc && vpo.r.doc !== donoDoc) avisos.push('O contratado do recibo de VPO não é o proprietário dos outros documentos.')

  const secao = (titulo, campos) => ({ titulo, campos: campos.map(([nome, c]) => ({ nome, ...c })) })
  const antN = v([antt, 'rntrc'], [vpo?.r.doc && vpo.r.doc === donoDoc ? vpo : null, 'rntrc']), centro = fixo(CENTRO, 'padrão do manual')
  const secoes = [secao('1. Fornecedor / Proprietário', [
    ['Pessoa', fixo(donoDoc && (pj ? 'Jurídica' : 'Física'), donoOrigem)], [pj ? 'CNPJ' : 'CPF', fixo(donoDoc, donoOrigem)],
    ['Nome / Razão social', antt ? v([antt, 'nome']) : v([pessoa, 'nome'], [cavalo?.r.dono === donoDoc ? cavalo : null, 'donoNome'])], ['ANTT', antN],
    ...(pj ? [] : [['Endereço', v([moradia, 'endereco'])], ['Bairro', v([moradia, 'bairro'])], ['Cidade', v([moradia, 'cidade'])], ['Estado', v([moradia, 'uf'])], ['CEP', v([moradia, 'cep'])],
      ['RG', v([pessoa, 'rg'])], ['Data expedição RG', v([mesmo ? rg : null, 'expedicao'])], ['Órgão expedidor RG', v([pessoa, 'orgao'])], ['Nº CNH', v([pessoa, 'registro'])], ['Vencimento CNH', v([pessoa, 'validade'])],
      ['Data expedição CNH', v([pessoa, 'emissao'])], ['Nascimento', v([pessoa, 'nascimento'])], ['PIS', v([pis, 'pis'])], ['WhatsApp', mesmo ? fone : fixo()]]),
    ['Centro de custo', centro], ['Produtos/Serviços', fixo('Agregado/Transportador', 'padrão do manual')]
  ])]
  if (anttCarreta) secoes.push(secao('1. Proprietário da carreta', [[dig(anttCarreta.r.doc ?? '').length === 11 ? 'CPF' : 'CNPJ', v([anttCarreta, 'doc'])], ['Nome / Razão social', v([anttCarreta, 'nome'])], ['ANTT', v([anttCarreta, 'rntrc'])], ['Centro de custo', centro]]))
  for (const x of veiculos.length ? veiculos : [undefined]) secoes.push(secao(`2. Veículo${x ? (x.r.carreta ? ' (carreta)' : ' (cavalo ou caminhão)') : ''}`, [
    ['Placa', v([x, 'placa'])], ['Modelo', v([x, 'modelo'])], ['Tipo', v([x, 'especie'])], ['Eixos', v([x, 'eixos'])], ['Cor predominante', v([x, 'cor'])], ['Cidade', v([x, 'cidade'])], ['Estado', v([x, 'uf'])],
    ['Ano fabricação', v([x, 'fabricacao'])], ['Ano modelo', v([x, 'anoModelo'])], ['Nº chassi', v([x, 'chassi'])], ['RENAVAM', v([x, 'renavam'])], ['ANTT', x?.r.carreta && anttCarreta ? v([anttCarreta, 'rntrc']) : antN],
    ['Proprietário no CRLV', v([x, 'donoNome'])], ['CPF/CNPJ no CRLV', v([x, 'dono'])], ['C. C. atual', centro]]))
  secoes.push(secao('3. Motorista', [
    ['CPF', v([cnh, 'cpf'], [rg, 'cpf'])], ['Nome', v([cnh, 'nome'], [rg, 'nome'])], ['Endereço', v([casa, 'endereco'])], ['Bairro', v([casa, 'bairro'])], ['Cidade', v([casa, 'cidade'])], ['Estado', v([casa, 'uf'])], ['CEP', v([casa, 'cep'])], ['Centro de custo', centro],
    ['Nº registro CNH (Detran)', v([cnh, 'registro'])], ['Nº CNH (espelho)', v([cnh, 'espelho'])], ['Categoria CNH', v([cnh, 'categoria'])], ['Data 1ª habilitação', v([cnh, 'primeira'])], ['Data expedição CNH', v([cnh, 'emissao'])], ['UF Detran', v([cnh, 'uf'])], ['Expedidor CNH', fixo(cnh?.r.uf && 'DETRAN', cnh?.origem)], ['Vencimento CNH', v([cnh, 'validade'])],
    ['Nº RG', v([cnh, 'rg'], [rg, 'rg'])], ['Órgão expedidor RG', v([cnh, 'orgao'])], ['Data expedição RG', v([rg, 'expedicao'])], ['Data de nascimento', v([cnh, 'nascimento'], [rg, 'nascimento'])],
    ['WhatsApp', fone], ['Nome do pai', v([cnh, 'pai'])], ['Nome da mãe', v([cnh, 'mae'])], ['Nº Repom (código de barras)', fixo()]]))

  const nfs = unicos([...de('NF').map(n => n.r.numero).filter(Boolean), ...[...txt.matchAll(/\b(?:NFS?|NFES?|NF-ES?|NOTAS?(?: FISCA(?:L|IS))?)\b\W{0,3}((?:\d{4,9}(?:\s*(?:,|\/|E|\n)\s*)?)+)/g)].flatMap(m => m[1].match(/\d{4,9}/g))])
  const tag = TAGS.find(([r]) => r.test(txt))?.[1]
  if (vpo || nfs.length || tag) secoes.push(secao('4. Vale-pedágio (PAMCARD)', [
    ['Documento do contratado', fixo(donoDoc ?? vpo?.r.doc, donoDoc ? donoOrigem : vpo?.origem)], ['Números das notas', nfs.length ? fixo(nfs.join('/'), 'mensagem ou nota fiscal') : v([vpo, 'notas'])], ['Placa do cavalo', v([cavalo, 'placa'], [vpo, 'placa'])], ['Emissor da TAG', fixo(tag, 'mensagem')], ['Número da TAG', v([vpo, 'tag'])],
    ['Nº vale-pedágio (Id viagem)', v([vpo, 'id'])], ['Protocolo VPO', v([vpo, 'protocolo'])], ['Valor pago', v([vpo, 'valor'])],
    ['Observação do CT-e', fixo(vpo?.r.protocolo && vpo.r.valor && `COMPROVANTE: ${vpo.r.protocolo} - VALOR R$ ${vpo.r.valor} /`, 'montado no padrão da AGC, compare com o recibo')]]))

  const faltam = [[!cnh, 'CNH do motorista'], [!casa, 'Comprovante de residência'], [!cavalo, 'CRLV do cavalo'], [!veiculos.some(x => x.r.carreta), 'CRLV da carreta (se houver)'], [!antt, 'ANTT'], [donoDoc && !pj && !de('PIS').length, 'PIS do proprietário (ANTT de pessoa física)']].filter(([f]) => f).map(([, n]) => n)
  if (docs.length && documentos.every(d => d.tipo === NOMES.MANUAL)) avisos.unshift('Estes arquivos são instruções de trabalho, sem dados de motorista. Selecione os documentos: CNH, CRLV, ANTT e comprovante de residência.')
  return { secoes, avisos: unicos(avisos), documentos, faltam }
}
