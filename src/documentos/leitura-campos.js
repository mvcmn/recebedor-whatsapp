// Tira os campos de cada tipo de documento a partir do texto lido.
import { tipoDoTexto } from './tipos.js'
import {
  UF,
  cnhValida,
  cnpjs,
  cpfs,
  datas,
  dig,
  fCnpj,
  fCpf,
  hojeNumero,
  linhasDe,
  onze,
  pisValido,
  placas,
  renavamValido,
  semAcento,
  valorData
} from './validadores.js'

const ROTULO =
  /NOME|FILIA|DOC|IDENTIDADE|EMISSOR|HABILITA|VALIDADE|REGISTRO|NACIONAL|NASCIMENTO|ASSINATURA|LOCAL|CATEGORIA|CPF|CNPJ|REPUBLICA|MINISTERIO|INFRAESTRUTURA|TRANSITO|SECRETARIA|TERRITORIO|BRASIL|PERMISSAO|OBSERVA|DATA|DADOS|AUTONOMO|CADASTRAD|SITUACAO|AGENCIA|TRANSPORTADORES RODO|TRANSPORTE RODOVIARIO DE CARGA|CERTIFICADO|TRANSPORTADOR|ENDERECO|EMISSAO/
const limparNome = s =>
  s
    .replace(/[^A-Z' ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:[A-Z] )+|(?: [A-Z])+$/g, '')
// Tira a data que divide a linha com o nome (1a habilitacao) e a sujeira de ate duas letras antes dele.
const nomePessoa = bruto => {
  const s = bruto.replace(/\d{2}\/\d{2}\/\d{4}/g, ' '),
    n = limparNome(s).replace(/^(?:[A-Z]{1,2} )+/, '')
  return n.length <= 80 && !/\d{2}/.test(s) && !ROTULO.test(n) && n.split(' ').filter(p => p.length > 2).length >= 2
    ? n
    : null
}
const nomeQualquer = s => {
  const n = s
    .replace(/[^A-Z0-9&.' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[^A-Z0-9]+/, '')
    .trim()
  return n.length > 5 &&
    n.length <= 100 &&
    !ROTULO.test(n.replace(/BRASIL(?!EIR)/g, '')) &&
    /[A-Z]{3}.* [A-Z]{2}/.test(n)
    ? n
    : null
}
// Valor na mesma linha do rotulo, ou nas duas de baixo.
function depois(linhas, rotulo, aceita, alcance = 2) {
  for (let i = 0; i < linhas.length; i++) {
    const m = rotulo.exec(linhas[i])
    if (!m) continue
    for (const c of [linhas[i].slice(m.index + m[0].length), ...linhas.slice(i + 1, i + 1 + alcance)]) {
      const v = aceita(c)
      if (v) return v
    }
  }
  return null
}
// CRLV e ANTT digitais: o nome vem na linha logo acima do CPF ou CNPJ.
function nomeAcimaDoDoc(linhas) {
  const i = linhas.findIndex(x => /^.{0,14}[\d.\/ -]{14,20}.{0,4}$/.test(x) && (cpfs(x)[0] || cnpjs(x)[0]))
  // Ate tres linhas acima: a foto as vezes poe um risco no meio. Letra solta no comeco e sujeira ("E. SILVA" nao e).
  for (const x of i > 0 ? linhas.slice(Math.max(0, i - 3), i).reverse() : []) {
    const n = nomeQualquer(x.replace(/^\W*[A-Z]\s+(?=[A-Z]{3})/, ''))
    if (n) return n
  }
  return null
}
const ESTADOS = {
  ACRE: 'AC',
  ALAGOAS: 'AL',
  AMAPA: 'AP',
  AMAZONAS: 'AM',
  BAHIA: 'BA',
  CEARA: 'CE',
  'DISTRITO FEDERAL': 'DF',
  'ESPIRITO SANTO': 'ES',
  GOIAS: 'GO',
  MARANHAO: 'MA',
  'MATO GROSSO': 'MT',
  'MATO GROSSO DO SUL': 'MS',
  'MINAS GERAIS': 'MG',
  PARA: 'PA',
  PARAIBA: 'PB',
  PARANA: 'PR',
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
// O que um documento bem lido sempre tem. Se faltar, o leitor tenta de novo mais de perto.
const ESPERADO = {
  CNH: ['cpf', 'nome', 'registro', 'validade', 'nascimento'],
  CRLV: ['placa', 'renavam', 'chassi', 'dono', 'modelo'],
  ANTT: ['rntrc', 'nome'],
  RESIDENCIA: ['endereco', 'cidade', 'cep'],
  PIS: ['pis'],
  RG: ['nome', 'rg'],
  VPO: ['protocolo', 'valor']
}
export function faltaLer(leituras) {
  const tipo = tipoDoTexto(leituras.join('\n'))
  if (tipo === 'MANUAL' || tipo === 'NF') return false
  if (!ESPERADO[tipo]) return true
  const { r } = lerCampos(tipo, leituras)
  return ESPERADO[tipo].some(k => !r[k])
}
export const LER = {
  // c: as mesmas linhas sem mudar maiuscula/minuscula. Na CNH tudo e maiusculo: letra minuscula e sujeira da foto.
  CNH(t0, l0, c) {
    const acertar = x => x.replace(/(?<!\d)(\d{2})[ /]?(\d{2})\/(\d{4})(?!\d)/g, '$1/$2/$3') // barra que a leitura perdeu
    const t = acertar(t0),
      l = l0.map(acertar),
      r = {},
      cpf = cpfs(t)[0]
    const limpo = c.map(x => acertar(x).replace(/\S*[a-z]\S*/g, ' '))
    if (cpf) r.cpf = fCpf(cpf)
    r.espelho = /ESPELHO (\d{10})\b/.exec(t)?.[1]
    r.registro = onze(t).find(n => n !== cpf && cnhValida(n))
    const nomeCnh = x => (/^\W*\d{2}\/\d{2}\/\d{4}/.test(x) ? null : nomePessoa(x.replace(/\S*\d\S*/g, ' ')))
    const iN = l.findIndex(x => /(?:^|\W)NOME(?: E SOBRENOME)?\b/.test(x) && !/SURNAME/.test(x))
    if (iN >= 0) r.nome = [limpo[iN + 1], limpo[iN + 2]].filter(Boolean).map(nomeCnh).find(Boolean)
    // Palavra mal lida logo antes do nome: pode ser o primeiro nome.
    if (r.nome)
      r.nomeCortado = c
        .slice(iN + 1, iN + 3)
        .some(
          x =>
            new RegExp(`[A-Za-z]{3,}\\W{0,3}${r.nome.split(' ')[0]}`).test(x) &&
            /[a-z]/.test(x.split(r.nome.split(' ')[0])[0])
        )
    const id = new RegExp(
      `(\\d[\\d.]{3,12}-?[\\dX]?)\\s+(SSP|SESP|SEJUSP|SJS|SJTC|SDS|PC|PM|IFP|IGP|IIRGD|DETRAN|DIC|MTPS|CTPS|SESDC|SSPDS)[\\s/-]*(${UF})?\\b`
    ).exec(t)
    if (id) {
      r.rg = id[1]
      r.orgao = [id[2], id[3]].filter(Boolean).join(' ')
    }
    // Categoria: a ultima da linha (antes dela vem a ACC e a permissao).
    const iC = l.findIndex(x => /CAT\.? ?HAB/.test(x))
    for (const x of iC < 0 ? [] : limpo.slice(iC + 1, iC + 3)) {
      const cs = [...x.matchAll(/(?<![A-Z])(A[BCDE]|[ABCDE])(?![A-Z])/g)].map(m => m[1]),
        cat = cs.filter(k => k.length > 1).at(-1) ?? cs.at(-1)
      if (cat) {
        r.categoria = cat
        break
      }
    }
    // Datas pelo rotulo. Trocar validade por emissao e pior do que deixar vazio.
    const hoje = hojeNumero(),
      dep = k => datas(l.slice(k + 1, k + 3).join('\n'))
    l.forEach((x, k) => {
      if (/SURNAME|ISSUING|FECHA/.test(x)) return
      const ds = dep(k).sort((a, b) => valorData(a) - valorData(b))
      if (!ds.length) return
      if (/VALIDADE/.test(x)) {
        const outra = /EMISSAO/.test(x) ? 'emissao' : 'primeira'
        if (ds.length > 1) {
          r.validade ??= ds.at(-1)
          r[outra] ??= ds[0]
        } else if (valorData(ds[0]) > hoje) r.validade ??= ds[0]
      } else if (/NASCIMENTO/.test(x)) r.nascimento ??= valorData(ds[0]) < hoje - 160000 ? ds[0] : undefined
      else if (/HABILITACAO$|HABILITACAO\W*$/.test(x) && /NOME/.test(x)) r.primeira ??= dep(k)[0]
      else if (/DATA (?:DE )?EMISSAO/.test(x)) r.emissao ??= valorData(ds[0]) <= hoje ? ds[0] : undefined
    })
    const ds = datas(t).sort((a, b) => valorData(a) - valorData(b))
    // Nascimento < 1a habilitacao < emissao < validade: com exatamente quatro datas, a ordem diz qual e qual.
    if (ds.length === 4) {
      r.nascimento ??= ds[0]
      r.primeira ??= ds[1]
      r.emissao ??= ds[2]
      r.validade ??= ds[3]
    }
    const iL = l.findIndex(x => /\bLOCAL\b/.test(x) && !/NASCIMENTO|PLACE/.test(x))
    const local = iL >= 0 && new RegExp(`[A-Z]{3}[A-Z ]*\\s*[,/-]\\s*(${UF})\\b`).exec(l.slice(iL, iL + 3).join('\n'))
    r.uf = local ? local[1] : ESTADOS[l.map(x => x.replace(/[^A-Z ]/g, '').trim()).find(x => ESTADOS[x])]
    const f = l.findIndex(x => /FILIACAO/.test(x) && !/FILIATION/.test(x))
    if (f >= 0) {
      let fim = l.findIndex((x, k) => k > f && /PERMISS|ASSINAT|CAT\.? ?HAB|REGISTRO|NACIONAL|OBSERV/.test(x))
      if (fim < 0) fim = f + 6
      const n = []
      for (const y of limpo.slice(f + 1, fim)) {
        const x = y.replace(/\S*\d\S*/g, ' '),
          nome = nomePessoa(x),
          so = limparNome(x).replace(/^(?:[A-Z]{1,2} )+/, '')
        if (nome) n.push(nome)
        else if (n.length === 2 && /^[A-Z]{4,}$/.test(so)) n.push(so)
      }
      if (n.length === 2) [r.pai, r.mae] = n
      else if (n.length === 3) {
        // um dos nomes ocupa duas linhas: e o que tem a linha mais comprida
        ;[r.pai, r.mae] = n[1].length >= n[0].length ? [n[0], `${n[1]} ${n[2]}`] : [`${n[0]} ${n[1]}`, n[2]]
        r.filiacaoIncerta = true
      } else r.filiacaoIncerta = true
    }
    return r
  },
  CRLV(t, l) {
    const r = {}
    r.renavam = onze(t).find(renavamValido)
    r.placa = placas(t)[0]
    r.chassi = [...t.matchAll(/(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/g)]
      .map(m => m[0])
      .find(c => /[A-Z]/.test(c) && /\d{4}$/.test(c))
    // Fabricacao e modelo na mesma linha; so depois em linhas seguidas (o exercicio vem logo antes e confunde).
    const anos = sep =>
      [...t.matchAll(new RegExp(`(?<!\\d)((?:19|20)\\d\\d)(?=${sep}((?:19|20)\\d\\d)(?!\\d))`, 'g'))].find(
        m => m[2] - m[1] === 0 || m[2] - m[1] === 1
      )
    const a = anos('[ \\t]+') ?? anos('\\s+')
    if (a) [, r.fabricacao, r.anoModelo] = a
    r.modelo = depois(l, /MARCA ?[/!|I]? ?MODELO(?: ?[/!|I]? ?VERSAO)?/, s =>
      /^\W*((?:[A-Z]{1,4}\/)?[A-Z.]+\/[A-Z0-9][A-Z0-9 ./-]{2,40})/
        .exec(s)?.[1]
        .replace(/ (DADOS|CAT|ASSINADO).*$/, '')
        .trim()
    )
    r.especie =
      /\b(CARGA|TRACAO|ESPECIAL|MISTO)\s+(CAMINHAO[- ]?TRATOR|CAMINHAO|SEMI[- ]?REBOQUE|REBOQUE|CAMINHONETE|CAMIONETA)\b/.exec(
        t
      )?.[0]
    r.especie ??= /\b(?:CAR|TRA|ESP|MIS)\/ ?[SC]\.? ?(?:REBOQUE|TRATOR|CAMINHAO)\b/.exec(t)?.[0] // CRLV antigo, de papel
    r.modelo ??= /(?<![A-Z])(?:M\.? ?BENZ|SCANIA|VOLVO|VW|IVECO|DAF|FORD|MAN|SR|REB)\/[A-Z0-9][A-Z0-9 .-]{2,25}[A-Z0-9]/
      .exec(t)?.[0]
      .replace(/ (?:DA[A-Z]OS|ESPECIE|CAT|COTA)\b.*$/, '')
    // CRLV digital: no PDF os valores vem longe dos rotulos. O modelo fica na linha acima da especie.
    const iE = l.findIndex(x => r.especie && x.includes(r.especie))
    if (!r.modelo && iE > 0 && /^[A-Z0-9.]{1,12}\/[A-Z0-9][A-Z0-9 .\/-]{2,50}$/.test(l[iE - 1])) r.modelo = l[iE - 1]
    r.cor =
      /\b(BRANCA|PRETA|PRATA|CINZA|VERMELHA|AZUL|VERDE|AMARELA|LARANJA|MARROM|BEGE|DOURADA|ROXA|ROSA|GRENA|FANTASIA)\b/.exec(
        t
      )?.[1]
    r.eixos =
      /(?<![\d.])([1-9])\s+\d{2}P\b/.exec(t)?.[1] ??
      depois(l, /EIXOS\b(?! LOTACAO)/, s => /^\W*([1-9])(?!\d)/.exec(s)?.[1], 1)
    const loc = new RegExp(`([A-Z][A-Z ]{2,30}?)[ ,/-]+(${UF})\\s+\\d{2}/\\d{2}/\\d{4}`).exec(t)
    if (loc) {
      r.cidade = loc[1]
        .replace(/^(?:(?!SAO |RIO |BOA |BOM |DOM |PAU |ITA |ITU |JAU |LUZ |SUL |TRES )[A-Z]{1,3} )+/, '')
        .replace(/^I(?=[BCDFGJKLMNPQRSTVWXZ][AEIOU])/, '')
        .trim()
      r.uf = loc[2]
    }
    const doc = cnpjs(t)[0]
    r.dono = doc ? fCnpj(doc) : cpfs(t).find(c => c !== r.renavam) && fCpf(cpfs(t).find(c => c !== r.renavam))
    r.donoNome = nomeAcimaDoDoc(l) ?? depois(l, /(?:^|\W)NOME\b/, nomeQualquer)
    r.carreta = /REBOQUE/.test(r.especie ?? '') || /^(SR|REB|R)\//.test(r.modelo ?? '')
    return r
  },
  ANTT(t, l) {
    // Print da consulta no site da ANTT: o CPF/CNPJ vem escondido (XX.XXX.123/0001-XX).
    const q = /\b(?:ETC|TAC|CTC) ?- ?(.{5,90}?)\s+(X[X. ]+[\d./]+-?XX)\s+(\d{8,9})\s+([A-Z]+)/.exec(t)
    if (q) return { nome: nomeQualquer(q[1]), mascara: dig(q[2]), rntrc: q[3], situacao: q[4], placas: placas(t) }
    const doc = cnpjs(t)[0],
      cpf = cpfs(t)[0]
    return {
      rntrc: (/RNTRC[^\d]{0,60}(\d{8,9})(?!\d)/.exec(t) ??
        /\b(?:ETC|TAC|CTC)\s+(\d{8,9})(?!\d)/.exec(t) ??
        /(?<![\d.])(0\d{8})(?!\d)/.exec(t))?.[1],
      doc: doc ? fCnpj(doc) : cpf && fCpf(cpf),
      nome: nomeAcimaDoDoc(l) ?? depois(l, /(?:^|\W)(?:NOME(?: ?\/ ?RAZAO SOCIAL)?|RAZAO SOCIAL)\b\W*/, nomeQualquer),
      placas: placas(t)
    }
  },
  RESIDENCIA(t0) {
    // Em algumas contas em PDF o rotulo vem colado depois do valor: "89000-000CEP: CIDADE SCCIDADE:".
    const t = t0.replace(/(\S)(CEP|CIDADE|NOME|ENDERECO|CPF\/CNPJ):/g, '$1 $2:'),
      l = t
        .split('\n')
        .map(x => x.trim())
        .filter(Boolean),
      r = {}
    const CEP = /(?<!\d)\d{2}\.?\d{3}-?\s?\d{3}(?!\d)/,
      EMPRESA = /CNPJ|INSC|0800|WWW|\bSEDE\b|DISTRIBUI|COMPANHIA|\bS\.? ?\/?A\b|BLOCO|SANEAMENTO|MATRIZ|FILIAL|TELEFON/
    const temCep = x =>
      CEP.test(x) && (/CEP/.test(x) || /\d{5}-\d{3}/.test(x)) && !/CHAVE|PROTOCOLO|\d{3}\.\d{3}\.\d{3}-/.test(x)
    // O endereco da propria companhia (luz, agua, telefone) nunca serve.
    const i = l.findIndex(
      (x, k) => temCep(x) && !EMPRESA.test([l[k - 1], x, l[k + 1]].filter(y => y && !/CPF\/CNPJ/.test(y)).join(' '))
    )
    const RUA =
      /\b(RUA|R\.|R(?= [A-Z][A-Z ]+,? \d)|AV\.?|AVENIDA|TRAVESSA|TV\.?|ESTRADA|ESTR\.?|ROD\.?|RODOVIA|ALAMEDA|AL\.?|PRACA|PC\.?|SERVIDAO)\s+[A-Z0-9]/
    const cidade = x => {
      const c = new RegExp(`([A-Z][A-Z ]{2,30}?)\\s*[-/, ]\\s*(?:ESTADO\\W+|UF\\W+)?(${UF})(?![A-Z])`).exec(
        x.replace(/CEP\W*/, '')
      )
      if (c) {
        r.cidade ??= c[1].trim()
        r.uf ??= c[2]
      }
    }
    if (i >= 0) {
      r.cep = dig(CEP.exec(l[i])[0]).replace(/(\d{5})(\d{3})/, '$1-$2')
      cidade(l[i])
      for (let k = i; k >= Math.max(0, i - 3); k--) {
        const m = RUA.exec(l[k])
        if (m) {
          r.endereco = l[k].slice(m.index).replace(/\s*CEP.*$/, '')
          const b = l[k + 1]?.replace(/^[^A-Z]+/, '').replace(/^[A-Z] /, '')
          if (i - k === 2 && /^[A-Z][A-Z .]{3,40}$/.test(b)) r.bairro = b
          break
        }
      }
    }
    for (const [k, x] of l.entries()) {
      const e = /^\W*ENDERECO\W+(.{8,90})$/.exec(x)
      if (e && /\d/.test(e[1]) && !EMPRESA.test(x)) r.endereco ??= e[1].replace(/\s+[|)].*$/, '')
      if (/^ENDERECO:?$/.test(x) && k > 1 && /\d/.test(l[k - 2]) && !CEP.test(l[k - 2])) {
        r.endereco ??= l[k - 2].replace(/\W+$/, '')
        r.bairro ??= l[k - 1].split(' - ')[0]
      }
      const c = /^\W*(?:CIDADE|MUNICIPIO)\W+([A-Z].+)$/.exec(x)
      if (c && !EMPRESA.test(x)) cidade(c[1])
    }
    r.bairro ??= /BAIRRO\W+([A-Z][A-Z .]{2,40}?)(?=\s{2,}|\s+(?:CEP|CIDADE)|$)/m.exec(
      t
        .split('\n')
        .filter(x => !EMPRESA.test(x))
        .join('\n')
    )?.[1]
    if (!r.endereco && !r.cidade) delete r.cep // CEP sozinho costuma ser o da companhia
    return r
  },
  PIS: t => ({ pis: onze(t.replace(/(\d{3})\.(\d{5})\.(\d{2})-?(\d)/g, '$1$2$3$4')).find(n => pisValido(n)) }),
  RG(t, l) {
    const r = {
      nome: depois(l, /(?:^|\W)NOME\b/, nomePessoa),
      rg: /(?<!\d)\d{1,2}\.\d{3}\.\d{3}-?[\dX]?(?!\d)/.exec(t)?.[0],
      cpf: cpfs(t)[0] && fCpf(cpfs(t)[0])
    }
    r.expedicao = depois(l, /EXPEDICAO/, s => datas(s)[0])
    r.nascimento = depois(l, /NASCIMENTO/, s => datas(s).at(-1))
    return r
  },
  VPO(t) {
    const doc = /CONTRATADO[\s\S]*/.exec(t)?.[0] ?? ''
    return {
      id: /VIAGEM\W{0,4}\s*(\d{9}-\d)/.exec(t)?.[1],
      protocolo: /(?<!\d)\d{20}(?!\d)/.exec(t)?.[0],
      valor: /VALOR CARREGADO\W*R\$?\s*([\d.]+,\d{2})/.exec(t)?.[1],
      placa: placas(/PLACA[\s\S]{0,40}/.exec(t)?.[0] ?? '')[0],
      notas: /(?<!\d)\d{4,9}(?:\/\d{4,9})+(?!\d)/.exec(t)?.[0],
      tag: /TAG\W+(\d{6,16})/.exec(t)?.[1],
      rntrc: /RNTRC\W+(\d{8,9})/.exec(doc)?.[1],
      doc: cnpjs(doc)[0] ? fCnpj(cnpjs(doc)[0]) : cpfs(doc)[0] && fCpf(cpfs(doc)[0])
    }
  },
  NF: t => ({
    numero: /(?:N[O.]*|NUMERO)\W{0,3}(\d{3}\.\d{3}\.\d{3}|\d{4,9})(?!\d)/
      .exec(t)?.[1]
      ?.replace(/\./g, '')
      .replace(/^0+/, '')
  })
}
// Campos com digito verificador: um numero que passou na conta dificilmente foi lido errado.
const COM_DV = ['cpf', 'registro', 'renavam', 'doc', 'dono', 'pis']
// Junta as leituras da mesma pagina: vale o valor que mais apareceu. "duvida": so uma leitura achou, ou elas discordam.
export function lerCampos(tipo, leituras) {
  const vistos = {},
    r = {},
    divergentes = [],
    duvida = new Set()
  for (const x of leituras) {
    for (const [k, v] of Object.entries(
      LER[tipo]?.(
        semAcento(x),
        linhasDe(x),
        String(x)
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .split(/\r?\n/)
          .map(y => y.trim())
          .filter(Boolean)
      ) ?? {}
    )) {
      if (v == null || v === false || v === '' || (Array.isArray(v) && !v.length)) continue
      const chave = JSON.stringify(v),
        a = (vistos[k] ??= []).find(y => y.chave === chave)
      if (a) a.votos++
      else vistos[k].push({ chave, v, votos: 1 })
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
    if (
      outra &&
      outra.votos >= m.votos &&
      ['espelho', 'placa', 'chassi', 'rg', 'nascimento', 'validade', 'emissao', 'rntrc', 'protocolo', 'valor'].includes(
        k
      )
    )
      divergentes.push([k, m.v, outra.v])
  }
  if (r.nomeCortado) duvida.add('nome')
  if (r.filiacaoIncerta) {
    duvida.add('pai')
    duvida.add('mae')
  }
  return { r, divergentes, duvida }
}
