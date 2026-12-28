// Reconhece os documentos do motorista terceiro e monta a ficha na ordem do Fleetcom (manual "Cadastro de Motorista").
// So preenche o que passa na conferencia (digito verificador ou formato); na duvida, deixa vazio.
import { LER, lerCampos } from './leitura-campos.js'
import { NOMES, ehManual, ehPropaganda, outrosTipos, tipoDoTexto } from './tipos.js'
import { cpfs, dig, hojeNumero, semAcento, unicos, valorData } from './validadores.js'

export const CENTRO = '0003 - TERCEIROS'
// Frente e verso em arquivos separados viram um documento so.
function fundir(lista) {
  if (lista.length < 2) return lista[0]
  const m = {
    tipo: lista[0].tipo,
    forte: lista.some(a => a.forte),
    r: {},
    duvida: new Set(),
    origem: lista[0].origem,
    de: {},
    dica: lista.map(a => a.dica).join(' ')
  }
  for (const a of lista)
    for (const [k, x] of Object.entries(a.r)) {
      // Outra foto do mesmo documento: igual tira a duvida; diferente e sem duvida vale mais.
      if (m.r[k] == null || (x != null && m.duvida.has(k) && !a.duvida.has(k) && m.r[k] !== x)) {
        m.r[k] = x
        m.de[k] = a.origem
        m.duvida.delete(k)
        if (a.duvida.has(k)) m.duvida.add(k)
      } else if (m.r[k] === x && m.de[k] !== a.origem) m.duvida.delete(k)
    }
  return m
}
const TAGS = [
  [/SEM ?PARAR/, 'Sem Parar'],
  [/VELOE/, 'Veloe'],
  [/MOVE ?MAIS/, 'MoveMais'],
  [/TAGGY|EDENRED/, 'Taggy']
]
const NOME_CAMPO = {
  espelho: 'Nº CNH (espelho)',
  placa: 'Placa',
  chassi: 'Chassi',
  rg: 'RG',
  nascimento: 'Data de nascimento',
  validade: 'Validade da CNH',
  emissao: 'Emissão da CNH',
  rntrc: 'ANTT',
  protocolo: 'Protocolo VPO',
  valor: 'Valor do pedágio'
}
// Tipo e campos de um documento, pagina por pagina.
export function analisarDoc(d) {
  const achados = [],
    avisos = []
  let anterior = null,
    leu = false
  const tipos = new Set(),
    vazios = new Set()
  const manual = ehManual(d.paginas.map(p => p[0]).join('\n'))
  for (const p of manual ? [] : d.paginas) {
    if (ehPropaganda(semAcento(p[0]))) continue
    let tipo = tipoDoTexto(p.join('\n'), d.paginas.length === 1 ? d.dica : '')
    if (tipo === 'OUTRO' && anterior) tipo = anterior // verso da mesma CNH, segunda via do CRLV
    anterior = tipo
    tipos.add(tipo)
    if (!LER[tipo]) continue
    const juntos = outrosTipos(p.join('\n'), tipo)
    if (juntos.length)
      avisos.push(
        `${d.origem} tem mais de um documento na mesma foto (${[tipo, ...juntos].map(k => NOMES[k]).join(', ')}). Confira cada dado, ou peça uma foto de cada um.`
      )
    if (
      tipo === 'CNH' &&
      (semAcento(p[0]).match(/CARTEIRA NACIONAL DE HABILITA/g) ?? []).length > 1 &&
      cpfs(semAcento(p[0])).length > 1
    )
      avisos.push(`${d.origem} parece ter mais de uma CNH na mesma foto. Li só a primeira: peça uma foto de cada.`)
    for (const k of juntos) {
      tipos.add(k)
      const x = lerCampos(k, p)
      achados.push({
        tipo: k,
        forte: true,
        r: x.r,
        duvida: new Set(Object.keys(x.r)),
        dica: semAcento(`${d.origem} ${d.dica ?? ''}`),
        origem: `${NOMES[k]} · ${d.origem}`
      })
    }
    const { r, divergentes, duvida } = lerCampos(tipo, p)
    if (Object.keys(r).length) leu = true
    else vazios.add(tipo)
    for (const [k, a, b] of divergentes)
      avisos.push(`Confira ${NOME_CAMPO[k]} em ${d.origem}: li "${a}" e também "${b}".`)
    // forte: nao se sabe de quem e o dado. Sem isso, a duvida e so da leitura, e o valor vale.
    achados.push({
      tipo,
      r,
      forte: !!d.incerto || !!juntos.length,
      duvida: d.incerto || juntos.length ? new Set(Object.keys(r)) : duvida,
      dica: semAcento(`${d.origem} ${d.dica ?? ''}`),
      origem: `${NOMES[tipo]} · ${d.origem}`
    })
  }
  if (!leu)
    for (const k of vazios)
      avisos.push(
        `${NOMES[k]} (${d.origem}): não consegui ler. Preencha à mão olhando o documento, ou peça uma foto mais nítida ou o PDF original.`
      )
  const documento = {
    origem: d.origem,
    arquivo: d.arquivo,
    chave: d.chave ?? d.arquivo,
    ...(d.pagina && { pagina: d.pagina }),
    por: d.por ?? '',
    incerto: !!d.incerto,
    tipo: manual ? NOMES.MANUAL : tipos.size ? [...tipos].map(t => NOMES[t]).join(' + ') : 'Nada legível'
  }
  return { achados, avisos, documento }
}
// docs: [{ origem, dica, paginas }] de uma pessoa; mensagens: [texto]; numero: telefone do contato.
export function montarMotorista({ docs, mensagens = [], numero = '' }) {
  const lidos = docs.map(analisarDoc),
    achados = lidos.flatMap(x => x.achados),
    avisos = lidos.flatMap(x => x.avisos),
    documentos = lidos.map(x => x.documento)
  const incertos = new Set(lidos.filter(x => x.documento.incerto).flatMap(x => x.achados.map(a => a.origem)))
  const de = tipo => achados.filter(a => a.tipo === tipo)
  // Primeiro valor existente entre as fontes, com a origem.
  const v = (...pares) => {
    for (const [a, k] of pares)
      if (a?.r[k])
        return {
          valor: a.r[k],
          origem: a.de?.[k] ?? a.origem,
          ...(a.duvida.has(k) && (a.forte ? { conferir: true } : { leve: true }))
        }
    return { valor: '' }
  }
  const fixo = (valor, origem) => ({
    valor: valor ?? '',
    origem: valor ? origem : undefined,
    ...(valor && incertos.has(origem) && { conferir: true })
  })
  const casa = fundir(
      de('RESIDENCIA')
        .sort((a, b) => Object.keys(b.r).length - Object.keys(a.r).length)
        .slice(0, 1)
    ),
    pis = de('PIS').find(a => a.r.pis),
    rg = de('RG')[0],
    vpo = de('VPO')[0]
  const veiculos = [...Map.groupBy(de('CRLV'), (a, i) => a.r.placa ?? a.r.renavam ?? i).values()]
    .map(fundir)
    .sort((a, b) => !!a.r.carreta - !!b.r.carreta)
  const cavalo = veiculos.find(x => !x.r.carreta),
    carreta = veiculos.find(x => x.r.carreta)

  // ANTT: frente e verso separados se completam; duas ANTTs de donos diferentes sao uma do cavalo e outra da carreta.
  let antts = de('ANTT').filter(a => a.r.rntrc || a.r.doc || a.r.nome)
  const semDono = antts.filter(a => !a.r.doc && !a.r.mascara && !a.r.nome),
    comDono = antts.filter(a => !semDono.includes(a))
  if (comDono.length === 1 && semDono.length) antts = [fundir([...comDono, ...semDono])]
  // CNPJ escondido no print: se bate com o dono do CRLV, usa o do CRLV.
  for (const a of antts)
    if (a.r.mascara) {
      const d = veiculos.find(x => x.r.dono && a.r.mascara.length > 4 && dig(x.r.dono).includes(a.r.mascara))?.r.dono
      if (d) a.r.doc = d
      else
        avisos.push(
          `O print da ANTT esconde o CPF ou CNPJ de ${a.r.nome ?? 'quem é o transportador'}. Preencha à mão ou peça o certificado.`
        )
      if (a.r.situacao && a.r.situacao !== 'ATIVO') avisos.unshift(`Situação da ANTT: ${a.r.situacao}.`)
    }
  const ehDa = (a, x, palavra) =>
    new RegExp(palavra).test(a.dica) || (x?.r.placa && (a.dica.includes(x.r.placa) || a.r.placas?.includes(x.r.placa)))
  const daCavalo = antts.find(a => ehDa(a, cavalo, 'CAVALO'))
  const anttCarreta0 =
    antts.length > 1
      ? (antts.find(a => a !== daCavalo && ehDa(a, carreta, 'CARRETA')) ??
        (antts.length === 2 && daCavalo ? antts.find(a => a !== daCavalo) : undefined))
      : undefined
  const antt = antts.find(a => a !== anttCarreta0 && ehDa(a, cavalo, 'CAVALO')) ?? antts.find(a => a !== anttCarreta0)
  const anttCarreta =
    anttCarreta0 && antt && (anttCarreta0.r.rntrc !== antt.r.rntrc || anttCarreta0.r.doc !== antt.r.doc)
      ? anttCarreta0
      : undefined
  if (antts.length > 1 && !anttCarreta && new Set(antts.map(a => a.r.rntrc)).size > 1)
    avisos.unshift(
      'Há mais de uma ANTT e não deu para saber qual é do cavalo e qual é da carreta. Confira o proprietário.'
    )

  const donoDoc = antt ? antt.r.doc : cavalo?.r.dono,
    donoOrigem = antt?.r.doc ? antt.origem : cavalo?.origem
  // CNH: junta frente, verso e tela do aplicativo da mesma pessoa e separa motorista de proprietario.
  const cnhs = de('CNH').filter(a => Object.keys(a.r).length),
    cpfsCnh = unicos(cnhs.map(a => a.r.cpf).filter(Boolean))
  const pessoas =
    cpfsCnh.length < 2
      ? cnhs.length
        ? [fundir(cnhs.sort((a, b) => !!b.r.cpf - !!a.r.cpf))]
        : []
      : cpfsCnh.map(c => fundir(cnhs.filter(a => a.r.cpf === c)))
  let cnh = pessoas[0],
    cnhDono
  if (pessoas.length > 1) {
    cnhDono =
      pessoas.find(a => /PROPRIET|\bDONO\b/.test(a.dica)) ??
      pessoas.find(a => a.r.cpf === donoDoc && !/MOTORISTA/.test(a.dica))
    const outros = pessoas.filter(a => a !== cnhDono)
    cnh = outros.find(a => /MOTORISTA/.test(a.dica)) ?? (cnhDono && outros.length === 1 ? outros[0] : undefined)
    avisos.unshift(
      cnh
        ? `Há duas CNHs. Usei ${cnh.r.nome ?? cnh.r.cpf} como motorista${cnhDono ? ` e ${cnhDono.r.nome ?? cnhDono.r.cpf} como proprietário` : ''}. Confirme.`
        : 'Há CNHs de pessoas diferentes e não deu para saber quem é o motorista. Marque só a CNH dele e leia de novo.'
    )
  }
  if (cnh?.r.validade && valorData(cnh.r.validade) < hojeNumero()) avisos.unshift(`CNH vencida em ${cnh.r.validade}.`)
  if (cnh?.r.filiacaoIncerta)
    avisos.push('Filiação da CNH: não deu para separar pai e mãe com certeza. Confira olhando o documento.')

  const pj = donoDoc && dig(donoDoc).length === 14,
    mesmo = !!donoDoc && donoDoc === cnh?.r.cpf
  const pessoa = mesmo ? cnh : cnhDono?.r.cpf === donoDoc ? cnhDono : null,
    moradia = mesmo ? casa : null
  const txt = semAcento(mensagens.join('\n'))
  const fone = numero
    ? {
        ...fixo(numero.replace(/^55(?=\d{10,11}$)/, ''), 'contato do WhatsApp, confira se é o do motorista'),
        leve: true
      }
    : fixo()
  if (antt?.r.doc && cavalo?.r.dono && antt.r.doc !== cavalo.r.dono)
    avisos.push('O dono da ANTT não é o mesmo do CRLV do cavalo. O manual manda usar o responsável da ANTT.')
  if (vpo?.r.placa && cavalo?.r.placa && vpo.r.placa !== cavalo.r.placa)
    avisos.push(`O recibo de VPO é da placa ${vpo.r.placa}, mas o CRLV é da ${cavalo.r.placa}.`)
  if (vpo?.r.doc && donoDoc && vpo.r.doc !== donoDoc)
    avisos.push('O contratado do recibo de VPO não é o proprietário dos outros documentos.')

  const secao = (titulo, campos) => ({ titulo, campos: campos.map(([nome, c]) => ({ nome, ...c })) })
  const antN = v([antt, 'rntrc'], [vpo?.r.doc && vpo.r.doc === donoDoc ? vpo : null, 'rntrc']),
    centro = fixo(CENTRO, 'padrão do manual')
  const secoes = [
    secao('1. Fornecedor / Proprietário', [
      ['Pessoa', fixo(donoDoc && (pj ? 'Jurídica' : 'Física'), donoOrigem)],
      [pj ? 'CNPJ' : 'CPF', fixo(donoDoc, donoOrigem)],
      [
        'Nome / Razão social',
        antt ? v([antt, 'nome']) : v([pessoa, 'nome'], [cavalo?.r.dono === donoDoc ? cavalo : null, 'donoNome'])
      ],
      ['ANTT', antN],
      ...(pj
        ? []
        : [
            ['Endereço', v([moradia, 'endereco'])],
            ['Bairro', v([moradia, 'bairro'])],
            ['Cidade', v([moradia, 'cidade'])],
            ['Estado', v([moradia, 'uf'])],
            ['CEP', v([moradia, 'cep'])],
            ['RG', v([pessoa, 'rg'])],
            ['Data expedição RG', v([mesmo ? rg : null, 'expedicao'])],
            ['Órgão expedidor RG', v([pessoa, 'orgao'])],
            ['Nº CNH', v([pessoa, 'registro'])],
            ['Vencimento CNH', v([pessoa, 'validade'])],
            ['Data expedição CNH', v([pessoa, 'emissao'])],
            ['Nascimento', v([pessoa, 'nascimento'])],
            ['PIS', v([pis, 'pis'])],
            ['WhatsApp', mesmo ? fone : fixo()]
          ]),
      ['Centro de custo', centro],
      ['Produtos/Serviços', fixo('Agregado/Transportador', 'padrão do manual')]
    ])
  ]
  if (anttCarreta)
    secoes.push(
      secao('1. Proprietário da carreta', [
        [dig(anttCarreta.r.doc ?? '').length === 11 ? 'CPF' : 'CNPJ', v([anttCarreta, 'doc'])],
        ['Nome / Razão social', v([anttCarreta, 'nome'])],
        ['ANTT', v([anttCarreta, 'rntrc'])],
        ['Centro de custo', centro]
      ])
    )
  for (const x of veiculos.length ? veiculos : [undefined])
    secoes.push(
      secao(`2. Veículo${x ? (x.r.carreta ? ' (carreta)' : ' (cavalo ou caminhão)') : ''}`, [
        ['Placa', v([x, 'placa'])],
        ['Modelo', v([x, 'modelo'])],
        ['Tipo', v([x, 'especie'])],
        ['Eixos', v([x, 'eixos'])],
        ['Cor predominante', v([x, 'cor'])],
        ['Cidade', v([x, 'cidade'])],
        ['Estado', v([x, 'uf'])],
        ['Ano fabricação', v([x, 'fabricacao'])],
        ['Ano modelo', v([x, 'anoModelo'])],
        ['Nº chassi', v([x, 'chassi'])],
        ['RENAVAM', v([x, 'renavam'])],
        ['ANTT', x?.r.carreta && anttCarreta ? v([anttCarreta, 'rntrc']) : antN],
        ['Proprietário no CRLV', v([x, 'donoNome'])],
        ['CPF/CNPJ no CRLV', v([x, 'dono'])],
        ['C. C. atual', centro]
      ])
    )
  secoes.push(
    secao('3. Motorista', [
      ['CPF', v([cnh, 'cpf'], [rg, 'cpf'])],
      ['Nome', v([cnh, 'nome'], [rg, 'nome'])],
      ['Endereço', v([casa, 'endereco'])],
      ['Bairro', v([casa, 'bairro'])],
      ['Cidade', v([casa, 'cidade'])],
      ['Estado', v([casa, 'uf'])],
      ['CEP', v([casa, 'cep'])],
      ['Centro de custo', centro],
      ['Nº registro CNH (Detran)', v([cnh, 'registro'])],
      ['Nº CNH (espelho)', v([cnh, 'espelho'])],
      ['Categoria CNH', v([cnh, 'categoria'])],
      ['Data 1ª habilitação', v([cnh, 'primeira'])],
      ['Data expedição CNH', v([cnh, 'emissao'])],
      ['UF Detran', v([cnh, 'uf'])],
      ['Expedidor CNH', fixo(cnh?.r.uf && 'DETRAN', cnh?.origem)],
      ['Vencimento CNH', v([cnh, 'validade'])],
      ['Nº RG', v([cnh, 'rg'], [rg, 'rg'])],
      ['Órgão expedidor RG', v([cnh, 'orgao'])],
      ['Data expedição RG', v([rg, 'expedicao'])],
      ['Data de nascimento', v([cnh, 'nascimento'], [rg, 'nascimento'])],
      ['WhatsApp', fone],
      ['Nome do pai', v([cnh, 'pai'])],
      ['Nome da mãe', v([cnh, 'mae'])],
      ['Nº Repom (código de barras)', fixo()]
    ])
  )

  const nfs = unicos([
    ...de('NF')
      .map(n => n.r.numero)
      .filter(Boolean),
    ...[
      ...txt.matchAll(
        /\b(?:NFS?|NFES?|NF-ES?|NOTAS?(?: FISCA(?:L|IS))?)\b\W{0,3}((?:\d{4,9}(?:\s*(?:,|\/|E|\n)\s*)?)+)/g
      )
    ].flatMap(m => m[1].match(/\d{4,9}/g))
  ])
  const tag = TAGS.find(([r]) => r.test(txt))?.[1]
  if (vpo || nfs.length || tag)
    secoes.push(
      secao('4. Vale-pedágio (PAMCARD)', [
        ['Documento do contratado', fixo(donoDoc ?? vpo?.r.doc, donoDoc ? donoOrigem : vpo?.origem)],
        ['Números das notas', nfs.length ? fixo(nfs.join('/'), 'mensagem ou nota fiscal') : v([vpo, 'notas'])],
        ['Placa do cavalo', v([cavalo, 'placa'], [vpo, 'placa'])],
        ['Emissor da TAG', fixo(tag, 'mensagem')],
        ['Número da TAG', v([vpo, 'tag'])],
        ['Nº vale-pedágio (Id viagem)', v([vpo, 'id'])],
        ['Protocolo VPO', v([vpo, 'protocolo'])],
        ['Valor pago', v([vpo, 'valor'])],
        [
          'Observação do CT-e',
          fixo(
            vpo?.r.protocolo && vpo.r.valor && `COMPROVANTE: ${vpo.r.protocolo} - VALOR R$ ${vpo.r.valor} /`,
            'montado no padrão da AGC, compare com o recibo'
          )
        ]
      ])
    )

  const faltam = [
    [!cnh, 'CNH do motorista'],
    [!casa, 'Comprovante de residência'],
    [!cavalo, 'CRLV do cavalo'],
    [!veiculos.some(x => x.r.carreta), 'CRLV da carreta (se houver)'],
    [!antt, 'ANTT'],
    [donoDoc && !pj && !de('PIS').length, 'PIS do proprietário (ANTT de pessoa física)']
  ]
    .filter(([f]) => f)
    .map(([, n]) => n)
  if (docs.length && documentos.every(d => d.tipo === NOMES.MANUAL))
    avisos.unshift(
      'Estes arquivos são instruções de trabalho, sem dados de motorista. Selecione os documentos: CNH, CRLV, ANTT e comprovante de residência.'
    )
  return { secoes, avisos: unicos(avisos), documentos, faltam }
}
