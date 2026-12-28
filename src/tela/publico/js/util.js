// Pecas usadas por todas as telas: pedidos ao programa, janelas, botoes, icones e datas.
const $ = s => document.querySelector(s),
  $$ = s => [...document.querySelectorAll(s)],
  el = (t, p = {}, ...f) => {
    const e = Object.assign(document.createElement(t), p)
    e.append(...f)
    return e
  }
const pedir = async (u, c) => {
  const r = await fetch(
      u,
      c && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }
    ),
    j = await r.json()
  if (j?.entrar) porta(true, j.teste)
  if (!r.ok) throw Object.assign(Error(j?.erro), { entrar: j?.entrar })
  return j
}
const porta = (f, teste) => {
  if (teste) {
    $('#porta h2').textContent = 'Entre com a sua conta de teste'
    $('#porta input[name=email]').placeholder = 'E-mail'
  }
  $('#porta').hidden = !f
  $('main').hidden = f
  $('#menu').hidden = $('#faixa').hidden = f
  if (f) document.title = 'WhatsApp para o Portal'
  if (f) $('#usuario').textContent = $('#conta').textContent = ''
}
// Janela da propria pagina: as do navegador podem ser bloqueadas, e ai o clique nao faz nada.
const janela = (texto, botoes) =>
  new Promise(ok => {
    const d = el(
      'dialog',
      {},
      el('p', { textContent: texto }),
      el(
        'div',
        { className: 'opcoes' },
        ...botoes.map(([v, t, c, ajuda]) =>
          el(
            'button',
            { type: 'button', className: c || '', onclick: () => d.close(v) },
            el('b', { textContent: t }),
            ...(ajuda ? [el('small', { textContent: ajuda })] : [])
          )
        )
      )
    )
    d.onclose = () => {
      ok(d.returnValue)
      d.remove()
    }
    document.body.append(d)
    d.showModal()
  })
const perguntar = async t =>
    (await janela(t, [
      ['', 'Cancelar'],
      ['sim', 'Continuar', 'p']
    ])) === 'sim',
  mostrar = t => janela(t, [['', 'Entendi', 'p']])
const tentar = f => async e => {
  try {
    await f(e)
  } catch (x) {
    mostrar(x.message)
  }
}
const quando = n => new Date(n).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
  iso = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
// Icones em linha, desenhados aqui (nada vem de fora).
const IC = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  pontos: 'M5 12h.01M12 12h.01M19 12h.01',
  lado: 'M4 5h16v14H4zM10 5v14',
  balao: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  conversa: 'M12 3v3M5 9h14v10H5zM9 13v1M15 13v1M2 13v3M22 13v3',
  saude: 'M3 12h4l2-6 4 12 2.500-6H21',
  historico: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  girar: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6',
  lixo: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  sair: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  pessoa: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 20c1-4 4-5 8-5s7 1 8 5',
  calendario: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  arquivo: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  ver: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  mais: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  baixar: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  magica: 'M5 19L16 8M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 12l.7 1.3L21 14l-1.300.7L19 16l-.7-1.300L17 14l1.300-.7z',
  enviar: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  fora: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  fechar: 'M6 15l6-6 6 6',
  abrir: 'M6 9l6 6 6-6',
  certo: 'M5 12l5 5 9-10',
  caminhao: 'M2 6h11v10H2zM13 9h4l4 4v3h-8M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  casa: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  cartao: 'M3 5h18v14H3zM8 11a2 2 0 1 0 0-.1M5.500 16c.5-2 4.500-2 5 0M14 10h4M14 14h4',
  dinheiro: 'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  busca: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5'
}
const ic = n => {
  const x = 'http://www.w3.org/2000/svg',
    e = document.createElementNS(x, 'svg'),
    p = document.createElementNS(x, 'path')
  e.setAttribute('viewBox', '0 0 24 24')
  e.setAttribute('class', 'ic')
  e.setAttribute('aria-hidden', 'true')
  p.setAttribute('d', IC[n])
  e.append(p)
  return e
}
const bot = (n, t, p = {}) => {
  const b = el(
    p.href ? 'a' : 'button',
    { ...(p.href ? { className: 'bt' } : { type: 'button' }), ...p },
    ic(n),
    el('span', { textContent: t })
  )
  return b
}
const mudar = (b, n, t) => b.replaceChildren(ic(n), el('span', { textContent: t }))
const icDoc = t =>
  /CNH|RG|PIS/.test(t)
    ? 'cartao'
    : /CRLV/.test(t)
      ? 'caminhao'
      : /resid/i.test(t)
        ? 'casa'
        : /VPO|Nota/.test(t)
          ? 'dinheiro'
          : 'arquivo'
$$('[data-ic]').forEach(b => {
  const t = b.textContent
  b.replaceChildren(ic(b.dataset.ic), b.tagName === 'H2' ? t : el('span', { textContent: t }))
})
// Etiqueta de um item do menu: numero ou palavra.
const aviso = (id, t, classe = '', dica = '') => {
  const b = $(id),
    n = b.querySelector('.n')
  if (n?.textContent === String(t) && n.className === 'n ' + classe) return
  n?.remove()
  if (t) b.append(el('span', { className: 'n ' + classe, textContent: t, title: dica ? `${t} ${dica}` : '' }))
}
// Acoes pouco usadas ficam dentro de "Mais".
const menuzinho = (...b) => {
  const s = el('summary', {}, 'Mais'),
    d = el('details', { className: 'menuzinho' }, s, el('div', {}, ...b))
  b.forEach(x =>
    x.addEventListener(
      'click',
      () => {
        d.open = false
      },
      true
    )
  )
  return d
}
const lembrar = (c, v) => {
  try {
    if (v === undefined) return localStorage.getItem(c)
    localStorage.setItem(c, v)
  } catch {
    return null
  }
}
// 5512999999999 -> +55 (12) 99999-9999. Numero de outro pais ou incompleto fica como veio.
const fone = n => {
  const m = /^55(\d\d)(\d{4,5})(\d{4})$/.exec(n || '')
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : /^\d{8,15}$/.test(n || '') ? '+' + n : n || ''
}
// O calendario do navegador segue o idioma dele (as vezes mes/dia). O campo de texto mostra sempre dia/mes/ano.
const br = s => s.split('-').reverse().join('/')
const paraIso = s => {
  const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(s)
  if (!m) return ''
  const d = new Date(+m[3], m[2] - 1, +m[1])
  return d.getDate() === +m[1] && d.getMonth() === m[2] - 1 ? `${m[3]}-${m[2]}-${m[1]}` : ''
}
