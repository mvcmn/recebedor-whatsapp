// O que pedir ao motorista: compara a ficha com o que cada documento deveria trazer. Nunca leva valor de campo, so o nome dele.
const semTitulo = t => s => s.titulo.startsWith(t)
// documento: [secao da ficha, { campo da ficha: como chamar na mensagem }]. So o que o cadastro precisa.
const PEDIR = {
  CNH: [semTitulo('3.'), { CPF: 'CPF', Nome: 'nome', 'Nº registro CNH (Detran)': 'número de registro', 'Categoria CNH': 'categoria', 'Data 1ª habilitação': 'data da 1ª habilitação', 'Data expedição CNH': 'data de emissão', 'Vencimento CNH': 'validade', 'Data de nascimento': 'data de nascimento', 'Nome da mãe': 'nome da mãe', 'Nome do pai': 'nome do pai', 'Nº RG': 'número do RG', 'Órgão expedidor RG': 'órgão emissor do RG', 'UF Detran': 'estado de emissão da CNH', 'Nº CNH (espelho)': 'número do espelho (os 10 números na lateral)' }],
  'Comprovante de residência': [semTitulo('3.'), { Endereço: 'endereço', Bairro: 'bairro', Cidade: 'cidade', Estado: 'estado', CEP: 'CEP' }],
  ANTT: [semTitulo('1. Fornecedor'), { CPF: 'CPF', CNPJ: 'CNPJ', 'Nome / Razão social': 'nome do transportador', ANTT: 'número da ANTT (RNTRC)' }],
  PIS: [semTitulo('1. Fornecedor'), { PIS: 'número do PIS' }]
}
const CRLV = { Placa: 'placa', Modelo: 'modelo', 'Nº chassi': 'chassi', RENAVAM: 'RENAVAM', 'Ano fabricação': 'ano de fabricação', 'Ano modelo': 'ano do modelo', Tipo: 'tipo do veículo', Eixos: 'número de eixos', 'Cor predominante': 'cor', Cidade: 'cidade do veículo', Estado: 'estado do veículo', 'Proprietário no CRLV': 'nome do proprietário', 'CPF/CNPJ no CRLV': 'CPF ou CNPJ do proprietário' }
const DESCONHECIDOS = ['Nada legível', 'Não reconhecido']
const ORDEM = ['borrada', 'escura', 'pequena']

// velhos: arquivos de um pedido anterior; o motivo vem dos novos, quando ha.
// motivos: Map arquivo -> 'borrada' | 'escura' | 'pequena' | null
export function oQueFalta(ficha, motivos = new Map(), velhos = new Set()) {
  const doTipo = t => ficha.documentos.filter(d => d.tipo.split(' + ').includes(t))
  const motivoDe = todos => { const n = todos.filter(d => !velhos.has(d.arquivo)), docs = n.length ? n : todos; return ORDEM.find(m => docs.some(d => motivos.get(d.arquivo) === m)) ?? null }
  // Vazio ou em duvida: pede. Duvida que nao vem da foto (de quem e o documento, dois na mesma foto) fica para a equipe.
  const daEquipe = c => ficha.documentos.some(d => (d.incerto || d.tipo.includes(' + ')) && c.origem?.endsWith(` · ${d.origem}`))
  const faltando = (secao, nomes) => (secao?.campos ?? []).filter(c => nomes[c.nome] && (!c.valor.trim() || (c.conferir && !c.conferido && c.origem !== 'digitado pelo motorista' && !daEquipe(c)))).map(c => nomes[c.nome])
  const pedidos = [], por = (documento, docs, secao, nomes) => { const motivo = motivoDe(docs), campos = faltando(secao, nomes); if (campos.length) pedidos.push({ documento, campos, motivo }) }
  for (const [tipo, [acha, nomes]] of Object.entries(PEDIR)) { const docs = doTipo(tipo); if (docs.length) por(tipo, docs, ficha.secoes.find(acha), nomes) }
  const crlvs = doTipo('CRLV'), veiculos = ficha.secoes.filter(semTitulo('2.')), deQuem = c => crlvs.filter(d => c.origem?.endsWith(` · ${d.origem}`))
  if (crlvs.length) for (const s of veiculos) {
    const meus = [...new Set(s.campos.flatMap(deQuem))], velho = l => l.length && l.every(d => velhos.has(d.arquivo))
    // CRLV ruim de antes, sem placa, e ja chegou outro: nao cobra o antigo.
    if (velho(meus) && !s.campos.find(c => c.nome === 'Placa')?.valor && veiculos.some(o => o !== s && !velho(o.campos.flatMap(deQuem)))) continue
    por(veiculos.length > 1 ? `CRLV ${s.titulo.includes('carreta') ? 'da carreta' : 'do cavalo'}` : 'CRLV', meus.length ? meus : crlvs, s, CRLV)
  }
  const ilegiveis = ficha.documentos.filter(d => DESCONHECIDOS.includes(d.tipo) && !velhos.has(d.arquivo)); if (ilegiveis.length) pedidos.push({ documento: '', quantos: ilegiveis.length, campos: [], motivo: motivoDe(ilegiveis) })
  // Documento que nao chegou, a menos que o colaborador ja tenha preenchido tudo a mao.
  const vazio = (acha, nomes) => { const s = ficha.secoes.find(acha); return !s || faltando(s, nomes).length > 0 }, precisa = n => n.startsWith('CNH') ? vazio(...PEDIR.CNH) : n.startsWith('Comprovante') ? vazio(...PEDIR['Comprovante de residência']) : n.startsWith('CRLV do cavalo') ? vazio(semTitulo('2.'), CRLV) : n === 'ANTT' ? vazio(...PEDIR.ANTT) : n.startsWith('PIS') ? vazio(...PEDIR.PIS) : !n.includes('se houver')
  return { pedidos, naoVieram: ficha.faltam.filter(precisa).map(n => n.replace(/ \(ANTT de pessoa física\)/, '')) }
}

// O que sobra para a equipe olhar: vazio ou em duvida, sem repetir. WhatsApp vem sempre em duvida, pelo contato.
export function pendentes(ficha) {
  const l = ficha.secoes.filter(s => /^[123]\./.test(s.titulo)).flatMap(s => s.campos).filter(c => c.nome !== 'WhatsApp' && (!c.valor.trim() || (c.conferir && !c.conferido))).map(c => c.nome)
  return [...new Set(l)]
}

const juntar = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`
const PORQUE = { borrada: 'a foto saiu borrada', escura: 'a foto ficou escura', pequena: 'a foto chegou pequena demais' }
const DICA = { borrada: 'com o celular parado e a letra nítida', escura: 'em um lugar mais claro', pequena: 'mais de perto, ou o arquivo original' }

// Mensagem pronta: funciona sem IA nenhuma.
export function textoPronto({ pedidos, naoVieram }) {
  const l = ['Olá! Recebi seus documentos, obrigado.']
  if (pedidos.length) {
    l.push('Não consegui ler bem estes dados:')
    for (const p of pedidos) l.push(p.documento ? `• ${p.documento}: ${juntar(p.campos)}${p.motivo ? ` (${PORQUE[p.motivo]})` : ''}` : `• ${p.quantos > 1 ? `${p.quantos} fotos que não deu para reconhecer` : 'Uma foto que não deu para reconhecer'}${p.motivo ? ` (${PORQUE[p.motivo]})` : ''}`)
    const m = ORDEM.filter(x => pedidos.some(p => p.motivo === x))
    l.push(`Pode mandar outra foto, ${m.length ? juntar(m.map(x => DICA[x])) : 'com o documento inteiro, bem de perto e sem reflexo'}? Se preferir, digite os dados aqui.`)
  }
  if (naoVieram.length) l.push(`${pedidos.length ? 'Também falta' : 'Só falta'} enviar: ${juntar(naoVieram)}.`)
  return l.join('\n')
}

// Tudo que tem numero ou contato sai do texto do motorista antes de ir para a IA.
export const esconder = t => String(t).replace(/https?:\/\/\S+|www\.\S+/gi, '[link]').replace(/\S+@\S+/g, '[e-mail]').replace(/\b[A-Z]{3}[\s-]?\d[A-Z0-9]\d{2}\b/gi, '[placa]').replace(/\d(?:[\s./-]?\d){2,}/g, '[número]').slice(0, 300)

const CHAVE = d => d.startsWith('CNH') ? /CNH|habilita/i : d.startsWith('CRLV') ? /CRLV|documento d[oa] (caminh|cavalo|carreta|ve[ií]culo)/i : d.startsWith('Comprovante') ? /resid[eê]ncia|endere[cç]o/i : d.startsWith('PIS') ? /PIS/i : /ANTT|RNTRC/i
// A resposta da IA so passa se pede tudo e nao inventa: sem link, numero comprido, dinheiro ou promessa.
export function serve(texto, { pedidos, naoVieram }) {
  const t = String(texto ?? '').trim()
  const sem = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), limpa = sem(t)
  return pedidos.every(p => p.campos.every(c => limpa.includes(sem(c.replace(/ \(.*\)$/, '').split(' ').at(-1))))) && t.length >= 40 && t.length <= 900 && !/https?:|www\.|R\$|\d{4,}|\baprovad|\bpagamento|\bfrete\b/i.test(t) && [...pedidos.map(p => p.documento).filter(Boolean), ...naoVieram].every(d => CHAVE(d).test(t))
}
