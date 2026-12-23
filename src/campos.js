// Acha os dados do cadastro no texto das mensagens e dos documentos. So preenche o que esta escrito; na duvida, deixa vazio.

// Os mesmos cabecalhos, na mesma ordem, de ImportacaoColaboradoresService::CABECALHOS do Portal.
export const CAMPOS = ['Nome Completo', 'CPF', 'Matrícula', 'Data de Nascimento', 'Empresa', 'Unidade', 'Setor', 'Cargo', 'Data de Admissão', 'Situação',
  'Sexo', 'Estado Civil', 'Escolaridade', 'E-mail', 'Celular', 'Telefone', 'PIS', 'RG', 'Órgão Emissor RG', 'UF RG', 'Data de Emissão RG', 'CTPS',
  'Série CTPS', 'UF CTPS', 'Título de Eleitor', 'Zona Eleitoral', 'Seção Eleitoral', 'CEP', 'Rua', 'Número', 'Complemento', 'Bairro', 'Cidade', 'UF',
  'Banco', 'Agência', 'Conta', 'Tipo de Conta', 'PIX', 'Observações']
export const OBRIGATORIOS = CAMPOS.slice(0, 10)

const limpo = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const digitos = s => String(s).replace(/\D/g, '')

const APELIDOS = {
  'Nome Completo': ['nome', 'nome completo', 'nome do colaborador', 'nome e sobrenome', 'colaborador', 'funcionario', 'motorista'],
  CPF: ['cpf', 'n cpf', 'no cpf'], 'Matrícula': ['matricula'], 'Data de Nascimento': ['nascimento', 'data de nascimento', 'data nascimento', 'data nasc', 'dt nascimento', 'nasc'],
  Empresa: ['empresa'], Unidade: ['unidade', 'filial'], Setor: ['setor'], Cargo: ['cargo', 'funcao'],
  'Data de Admissão': ['admissao', 'data de admissao', 'data admissao'], Sexo: ['sexo'], 'Estado Civil': ['estado civil'], Escolaridade: ['escolaridade'],
  'E-mail': ['e mail', 'email'], Celular: ['celular', 'whatsapp', 'cel'], Telefone: ['telefone', 'tel', 'fone'], PIS: ['pis', 'pis pasep', 'nis'],
  RG: ['rg', 'registro geral', 'identidade'], 'Órgão Emissor RG': ['orgao emissor', 'orgao emissor rg'], 'UF RG': ['uf rg'], 'Data de Emissão RG': ['data de emissao rg', 'emissao rg'],
  CTPS: ['ctps', 'carteira de trabalho'], 'Série CTPS': ['serie ctps', 'serie'], 'UF CTPS': ['uf ctps'], 'Título de Eleitor': ['titulo de eleitor', 'titulo'],
  'Zona Eleitoral': ['zona', 'zona eleitoral'], 'Seção Eleitoral': ['secao', 'secao eleitoral'], CEP: ['cep'], Rua: ['rua', 'endereco', 'logradouro'],
  'Número': ['numero', 'n'], Complemento: ['complemento'], Bairro: ['bairro'], Cidade: ['cidade', 'municipio'], UF: ['uf', 'estado'],
  Banco: ['banco'], 'Agência': ['agencia', 'ag'], Conta: ['conta', 'conta corrente'], 'Tipo de Conta': ['tipo de conta'], PIX: ['pix', 'chave pix'], 'Observações': ['observacoes', 'obs']
}
const POR_APELIDO = new Map(Object.entries(APELIDOS).flatMap(([c, as]) => as.map(a => [a, c])))

export function cpfValido(s) {
  const d = digitos(s)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const dv = n => { let t = 0; for (let i = 0; i < n; i++) t += d[i] * (n + 1 - i); return (t * 10 % 11) % 10 }
  return dv(9) === +d[9] && dv(10) === +d[10]
}
const cpfFormatado = s => digitos(s).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')

export function dataValida(s) {
  const m = /\b(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})\b/.exec(s)
  if (!m) return null
  const [d, mes, a] = [+m[1], +m[2], +m[3]], x = new Date(a, mes - 1, d)
  return a >= 1900 && a <= 2100 && x.getMonth() === mes - 1 && x.getDate() === d ? `${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${a}` : null
}

// Cada campo com formato proprio so aceita valor que passe na conferencia.
const CONFERIR = {
  CPF: v => cpfValido(v) ? cpfFormatado(v) : null,
  'Data de Nascimento': dataValida, 'Data de Admissão': dataValida, 'Data de Emissão RG': dataValida,
  'E-mail': v => /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(v)?.[0] ?? null,
  CEP: v => /\b\d{5}-?\d{3}\b/.exec(v)?.[0] ?? null,
  UF: v => /^[A-Z]{2}$/.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null,
  Celular: v => /^\d{10,13}$/.test(digitos(v)) ? v : null, Telefone: v => /^\d{8,13}$/.test(digitos(v)) ? v : null,
  'Nome Completo': v => /^[\p{L}'. ]{5,120}$/u.test(v) && /\p{L}{2,}\s+\p{L}/u.test(v) ? v : null,
  RG: v => /\d{4}/.test(digitos(v)) ? v : null
}
CONFERIR['UF RG'] = CONFERIR['UF CTPS'] = CONFERIR.UF

// fontes: [{ texto, origem }]. Devolve { campos: {nome: {valor, origem}}, avisos }.
export function acharCampos(fontes) {
  const campos = {}, avisos = [], cpfs = new Set()
  const por = (campo, valor, origem) => {
    valor = String(valor).trim().replace(/\s+/g, ' ').slice(0, 200)
    const v = valor && (CONFERIR[campo] ? CONFERIR[campo](valor) : valor)
    if (!v) return
    if (!campos[campo]) campos[campo] = { valor: v, origem }
    else if (limpo(campos[campo].valor) !== limpo(v)) avisos.push(`${campo}: também apareceu "${v}" (${origem}).`)
  }
  for (const { texto, origem } of fontes) {
    for (const m of String(texto).matchAll(/(?<!\d)\d{3} ?\.? ?\d{3} ?\.? ?\d{3} ?[-/ ]?\d{2}(?!\d)/g)) {
      // 11 digitos soltos tambem podem ser um celular: sem pontuacao, so vale com "CPF" por perto
      const solto = /^\d{11}$/.test(m[0]), perto = String(texto).slice(Math.max(0, m.index - 40), m.index)
      if (cpfValido(m[0]) && (!solto || /cpf/i.test(perto))) { cpfs.add(digitos(m[0])); por('CPF', m[0], origem) }
    }
    for (const linha of String(texto).split(/\r?\n|;/)) {
      const m = /^[^\p{L}\d]*([\p{L}\d.º°/\- ]{1,30}?)\s*[:=]\s*(.+)$/u.exec(linha)
      const campo = m && POR_APELIDO.get(limpo(m[1]))
      if (campo && campo !== 'CPF') por(campo, m[2], origem)
    }
    const email = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(texto)
    if (email && !campos['E-mail'] && !/pix/i.test(texto)) por('E-mail', email[0], origem)
  }
  if (cpfs.size > 1) avisos.unshift(`Há ${cpfs.size} CPFs diferentes. Pode ser mais de uma pessoa: marque só os itens de uma delas e leia de novo.`)
  return { campos, avisos: [...new Set(avisos)] }
}
