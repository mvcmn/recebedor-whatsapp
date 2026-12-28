// Um contato pode mandar documentos de varias pessoas. Aqui cada documento vai para a pessoa certa antes de montar as fichas.
// Ordem das pistas: CPF, nome, placa, proprietario. A ordem de envio so entra quando nao ha outra pista, e fica marcada para conferir.
import { analisarDoc } from './ficha.js'
import { cpfs, dig, placas, semAcento } from './validadores.js'

const LIGACAO = /^(D[AEO]S?|E)$/
const partes = n =>
  semAcento(n ?? '')
    .replace(/[^A-Z ]/g, ' ')
    .split(/\s+/)
    .filter(p => p.length > 1 && !LIGACAO.test(p))
// Uma letra trocada pela leitura da foto ainda e a mesma palavra.
function parecida(a, b) {
  if (a === b) return true
  if (a.length < 5 || a.length !== b.length) return false
  let dif = 0
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++dif > 1) return false
  return true
}
// Irmaos e pai e filho tem o mesmo sobrenome: o primeiro nome tem de bater, e quase todo o resto.
const contido = (nome, palavras) => {
  const n = partes(nome)
  if (n.length < 2) return false
  const i = palavras.findIndex(p => parecida(p, n[0]))
  if (i < 0) return false
  const resto = n.slice(1),
    achou = resto.filter(x => palavras.slice(i + 1).some(p => parecida(p, x))).length
  return achou >= 1 && achou / resto.length >= 0.75
}
const FIM = /^(FILHO|JUNIOR|JR|NETO|SOBRINHO)$/
const fim = n => partes(n).find(p => FIM.test(p))
export const mesmoNome = (a, b) => (contido(a, partes(b)) || contido(b, partes(a))) && fim(a) === fim(b)
const linhaTemNome = (texto, nome) =>
  texto.split('\n').some(l => {
    const p = partes(l)
    return p.length < 16 && contido(nome, p) && p.find(x => FIM.test(x)) === fim(nome)
  })
const TIPO_CAVALO = a => a.tipo === 'CRLV' && !a.r.carreta && /TRATOR|CAMINHAO/.test(a.r.especie ?? '')
// Um PDF com CNHs de pessoas diferentes e dividido por pagina.
function dividir(d) {
  const porPagina = d.paginas.map(
    p => analisarDoc({ ...d, paginas: [p] }).achados.find(a => a.tipo === 'CNH' && a.r.cpf)?.r.cpf
  )
  if (new Set(porPagina.filter(Boolean)).size < 2) return [d]
  const blocos = []
  let atual
  porPagina.forEach((cpf, i) => {
    if (!blocos.length || (cpf && atual && cpf !== atual)) blocos.push({ inicio: i, paginas: [] })
    atual = cpf ?? atual
    blocos.at(-1).paginas.push(d.paginas[i])
  })
  return blocos.map(b => ({
    ...d,
    paginas: b.paginas,
    chave: `${d.chave}#${b.inicio + 1}`,
    pagina: b.inicio + 1,
    origem: `${d.origem} (pág. ${b.inicio + 1})`
  }))
}
function preparar(d, ordem) {
  const { achados } = analisarDoc(d),
    texto = semAcento(d.paginas.map(p => p.join('\n')).join('\n')),
    dica = semAcento(`${d.origem} ${d.dica ?? ''}`).replace(/[_]/g, ' ')
  const id = {}
  for (const a of achados)
    if (a.tipo === 'CNH' || a.tipo === 'RG') for (const k of ['cpf', 'nome', 'registro']) id[k] ??= a.r[k]
  return {
    d,
    ordem,
    achados,
    texto,
    dica,
    id,
    tipos: new Set(achados.map(a => a.tipo)),
    quando: d.quando ?? 0,
    cnh: achados.some(a => a.tipo === 'CNH'),
    rg: achados.some(a => a.tipo === 'RG'),
    cavalo: achados.some(TIPO_CAVALO),
    placas: new Set([...achados.flatMap(a => [a.r.placa, ...(a.r.placas ?? [])]), ...placas(dica)].filter(Boolean)),
    veiculos: achados.filter(a => a.tipo === 'CRLV'),
    donos: new Set(
      achados
        .flatMap(a => [a.r.dono, a.r.doc])
        .filter(Boolean)
        .map(dig)
    ),
    cpfs: new Set([
      ...cpfs(texto),
      ...achados
        .flatMap(a => [a.r.cpf, a.r.dono, a.r.doc])
        .filter(Boolean)
        .map(dig)
    ])
  }
}
// docs: [{ chave, origem, dica, paginas, quando }]. Devolve grupos: [[{ ...doc, por, incerto }]].
export function separar(docs) {
  const nos = docs
    .map(d => ({ chave: d.arquivo ?? d.origem, ...d }))
    .flatMap(dividir)
    .map(preparar)
  if (!nos.length) return []
  // 1. Pessoas: cada CNH (ou RG) com CPF ou nome diferente.
  const pessoas = [],
    semNinguem = []
  const eDela = (n, p) =>
    n.id.cpf && p.cpf
      ? n.id.cpf === p.cpf
      : (n.id.registro && n.id.registro === p.registro) || (n.id.nome && p.nome && mesmoNome(n.id.nome, p.nome))
  const peso = n => (n.cnh ? 0 : 10) + (n.id.cpf ? 0 : 1) + (n.id.nome ? 0 : 1)
  for (const n of nos.filter(x => x.cnh || x.rg).sort((a, b) => peso(a) - peso(b) || a.ordem - b.ordem)) {
    if (!n.id.cpf && !n.id.nome) {
      semNinguem.push(n)
      continue
    }
    let p = pessoas.find(x => eDela(n, x))
    if (!p) pessoas.push((p = { nos: [] }))
    p.nos.push(n)
    for (const k of ['cpf', 'nome', 'registro']) p[k] ??= n.id[k]
  }
  // 2. CNH de proprietario nao e outro motorista.
  const outros = nos.filter(n => !n.cnh && !n.rg),
    cavalos = new Set(nos.flatMap(n => n.achados.filter(TIPO_CAVALO).map(a => a.r.placa ?? n.ordem)))
  const ehDono = new Set(pessoas.filter(p => p.nos.some(n => /PROPRIET|\bDONO\b/.test(n.dica))))
  if (
    pessoas.length === 2 &&
    !ehDono.size &&
    cavalos.size === 1 &&
    outros.filter(n => n.tipos.has('RESIDENCIA')).length < 2
  ) {
    const temVeiculo = p => p.cpf && nos.some(n => n.donos.has(dig(p.cpf)))
    const [a, b] = pessoas,
      temOutro = p => outros.some(n => n.cpfs.has(dig(p.cpf ?? 'x')) || (p.nome && linhaTemNome(n.texto, p.nome)))
    for (const [x, y] of [
      [a, b],
      [b, a]
    ])
      if (temVeiculo(x) && !temVeiculo(y) && !temOutro(y)) ehDono.add(x)
  }
  if (ehDono.size === pessoas.length) ehDono.clear()

  const grupos = [],
    onde = new Map(),
    novo = p => {
      const g = { pessoa: p, nos: [] }
      grupos.push(g)
      return g
    }
  const por = (n, g, motivo, incerto = false) => {
    if (g.nos.some(x => x.n === n)) return
    g.nos.push({ n, motivo, incerto })
    onde.set(n, true)
  }
  for (const p of pessoas)
    if (!ehDono.has(p)) {
      const g = novo(p)
      p.nos.forEach(n => por(n, g, 'documento da própria pessoa'))
    }
  const livres = () => nos.filter(n => !onde.has(n))

  // 3. CPF ou nome da pessoa escrito no documento.
  const pista = (n, g) => {
    const p = g.pessoa
    if (!p) return null
    if (p.cpf && n.cpfs.has(dig(p.cpf))) return 'CPF'
    if (
      p.nome &&
      (linhaTemNome(n.texto, p.nome) ||
        n.achados.some(a => [a.r.nome, a.r.donoNome].some(x => x && mesmoNome(x, p.nome))))
    )
      return 'nome'
    const primeiro = partes(p.nome)[0]
    if (
      primeiro?.length > 2 &&
      partes(n.dica).includes(primeiro) &&
      grupos.filter(o => partes(o.pessoa?.nome)[0] === primeiro).length === 1
    )
      return 'nome do arquivo'
    return null
  }
  const donosSoltos = new Set([...ehDono].flatMap(p => p.nos))
  for (const n of livres()) {
    if (donosSoltos.has(n) || (n.cnh && semNinguem.includes(n))) continue
    const c = grupos.map(g => [g, pista(n, g)]).filter(([, m]) => m)
    for (const forte of ['CPF', 'nome', 'nome do arquivo']) {
      const f = c.filter(([, m]) => m === forte)
      if (f.length === 1) {
        por(n, f[0][0], forte)
        break
      }
      if (f.length) break
    }
  }
  // 4. Mesma placa, ou dono do veiculo que ja esta no grupo. A ANTT de uma empresa pode servir a mais de um motorista.
  // Dono: primeiro os veiculos (nivel 1), e os papeis do dono (nivel 2) so com todos os veiculos no lugar.
  const encadear = nivel => {
    for (let mudou = true; mudou; ) {
      mudou = false
      for (const n of livres()) {
        const porPlaca = grupos.filter(g =>
          g.nos.some(
            x =>
              x.n.veiculos.some(v => n.placas.has(v.r.placa)) ||
              (n.cavalo || n.veiculos.length ? n.veiculos.some(v => x.n.placas.has(v.r.placa)) : false)
          )
        )
        if (porPlaca.length === 1) {
          por(n, porPlaca[0], 'placa')
          mudou = true
          continue
        }
        if (n.cavalo || nivel < (n.veiculos.length ? 1 : 2)) continue
        const docsDele = n.veiculos.length ? n.donos : new Set([...n.donos, ...n.cpfs])
        const porDono = grupos.filter(g =>
          g.nos.some(x => x.n.veiculos.some(v => v.r.dono && docsDele.has(dig(v.r.dono))))
        )
        if (porDono.length === 1 || (porDono.length && !n.veiculos.length)) {
          porDono.forEach(g => por(n, g, 'proprietário do veículo'))
          mudou = true
        }
      }
    }
  }
  encadear(0)
  // 5. Sem pista: o vizinho mais proximo na ordem de envio, de preferencia quem ainda nao tem aquele documento.
  const distancia = (n, g) =>
    Math.min(
      ...g.nos.map(
        ({ n: o }) =>
          Math.abs(o.ordem - n.ordem) +
          Math.min(Math.abs(o.quando - n.quando) / 60000, 50) +
          (o.ordem > n.ordem ? 0.5 : 0)
      )
    )
  const perto = (n, gs) => gs.reduce((m, g) => (distancia(n, g) < distancia(n, m) ? g : m))
  const tem = (g, f) => g.nos.some(x => f(x.n))
  for (const n of livres().filter(x => x.cavalo)) {
    if (onde.has(n)) continue
    const vagos = grupos.filter(g => !tem(g, x => x.cavalo))
    if (vagos.length) por(n, perto(n, vagos), 'ordem de envio', true)
    else por(n, novo(null), 'veículo sem CNH')
    encadear(0)
  }
  // Sinais de que ha mais gente do que os nomes que deu para ler: nunca juntar calado.
  const contar = f => new Set(nos.filter(f).map(n => n.d.chave)).size
  const suspeita =
    semNinguem.length >= 2 || contar(n => n.tipos.has('RESIDENCIA')) >= 2 || (!pessoas.length && nos.length >= 4)
  if (!grupos.length) return [nos.map(n => ({ ...n.d, por: '', incerto: suspeita }))]
  const etapas = [
    x => x.cnh,
    x => x.veiculos.length > 0,
    x => x.tipos.has('ANTT'),
    x => x.tipos.has('RESIDENCIA'),
    x => x.tipos.has('PIS'),
    () => true
  ]
  for (const [i, etapa] of etapas.entries()) {
    const nivel = i < 2 ? 1 : 2
    encadear(nivel)
    for (const n of livres().filter(etapa)) {
      if (onde.has(n)) continue
      const vagos = n.achados.length ? grupos.filter(g => !tem(g, etapa)) : grupos
      por(n, perto(n, vagos.length ? vagos : grupos), 'ordem de envio', true)
      encadear(nivel)
    }
  }
  const um = grupos.length === 1 && !suspeita,
    primeira = g => Math.min(...g.nos.map(x => x.n.ordem))
  return grupos
    .sort((a, b) => primeira(a) - primeira(b))
    .map(g =>
      g.nos
        .sort((a, b) => a.n.ordem - b.n.ordem)
        .map(({ n, motivo, incerto }) => ({ ...n.d, por: um ? '' : motivo, incerto: !um && incerto }))
    )
}
// Aplica a separacao corrigida pela pessoa na tela. grupos: [[chave]].
export function agrupar(docs, grupos) {
  const nos = new Map(
    docs
      .map(d => ({ chave: d.arquivo ?? d.origem, ...d }))
      .flatMap(d => [d, ...dividir(d)])
      .map(d => [d.chave, d])
  )
  return grupos
    .map(g =>
      [...new Set(g)]
        .map(k => nos.get(k))
        .filter(Boolean)
        .map(d => ({ ...d, por: 'escolha sua', incerto: false }))
    )
    .filter(g => g.length)
}
