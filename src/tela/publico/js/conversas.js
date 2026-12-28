// Tela Conversas.
// Conversas
let conv = null,
  convUlt = 0,
  convAntes = '',
  convDia = '',
  convEstado = '',
  convIndo = false
const RESUMO = { imagem: '📷 Foto', documento: '📄 Documento', audio: '🎤 Áudio' }
// *negrito* do WhatsApp, sempre como texto.
const rico = t =>
  t.split(/(\*[^*\n]+\*)/).map(p => (/^\*[^*]+\*$/.test(p) ? el('b', { textContent: p.slice(1, -1) }) : p))
const balao = m => {
  const u = '/midia?contato=' + encodeURIComponent(conv) + '&id=' + encodeURIComponent(m.id),
    d = el('div', { className: 'msg' + (m.minha ? ' eu' : '') })
  if (m.tipo === 'imagem') {
    const i = el('img', {
        alt: 'Foto recebida',
        loading: 'lazy',
        src: u,
        onclick: () => open(u, '_blank', 'noopener'),
        onload: () => {
          if (c.scrollHeight - c.scrollTop - c.clientHeight < i.clientHeight + 80) c.scrollTop = c.scrollHeight
        },
        onerror: () => i.replaceWith(el('span', { className: 'c', textContent: '📷 Não consegui baixar a foto.' }))
      }),
      c = $('#convMsgs')
    d.append(i)
  } else if (m.tipo === 'documento')
    d.append(el('a', { href: u, target: '_blank', rel: 'noopener', textContent: '📄 ' + (m.nome || 'Documento') }))
  else if (m.tipo === 'audio') d.append(el('audio', { controls: true, preload: 'none', src: u }))
  d.dataset.id = m.id
  if (m.tipo === 'audio' && m.texto) d.dataset.ouvido = 1
  if (m.texto) d.append(...rico(m.texto))
  d.append(el('small', { textContent: new Date(m.quando).toLocaleTimeString('pt-BR', { timeStyle: 'short' }) }))
  return d
}
const comDias = (l, dia) => {
  const r = []
  for (const m of l) {
    const d = new Date(m.quando).toLocaleDateString('pt-BR')
    if (d !== dia) {
      r.push(el('div', { className: 'dia', textContent: d }))
      dia = d
    }
    r.push(balao(m))
  }
  return [r, dia]
}
const listarConv = async () => {
  const b = $('#convBusca').value.toLowerCase(),
    n = b.replace(/\D/g, ''),
    l = (await pedir('/conversas')).filter(c => !b || c.nome.toLowerCase().includes(b) || (n && c.numero.includes(n))),
    t = JSON.stringify([l, conv])
  if (t === convAntes) return
  convAntes = t
  const hoje = new Date().toLocaleDateString('pt-BR')
  $('#convLista').replaceChildren(
    ...l.map(c => {
      const d = new Date(c.quando),
        e = el(
          'button',
          { type: 'button', onclick: tentar(() => abrirConv(c)) },
          el('b', { textContent: c.nome || fone(c.numero) || 'Contato sem nome' }),
          el('span', {
            className: 'c',
            textContent:
              d.toLocaleDateString('pt-BR') === hoje
                ? d.toLocaleTimeString('pt-BR', { timeStyle: 'short' })
                : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
          }),
          el('span', {
            className: 'c',
            textContent:
              (c.minha ? 'Você: ' : '') + (RESUMO[c.tipo] ?? '') + (RESUMO[c.tipo] && c.texto ? ' ' : '') + c.texto
          }),
          c.novas && c.id !== conv ? el('span', { className: 'n', textContent: c.novas }) : ''
        )
      e.setAttribute('aria-current', String(c.id === conv))
      return e
    })
  )
  if (!l.length)
    $('#convLista').append(el('p', { className: 'c', style: 'padding:12px', textContent: 'Nenhuma conversa.' }))
}
const mostrarEstado = a => {
  const t = JSON.stringify([a, E.auto?.ligado])
  if (t === convEstado) return
  convEstado = t
  const id = conv,
    faz = acao =>
      tentar(async () => {
        await pedir('/auto/contato', { contato: id, acao })
        convEstado = ''
        await novasMsgs()
      })
  $('#convAuto').textContent = !E.auto?.ligado
    ? 'Assistente automático desligado'
    : !a
      ? 'Assistente ligado'
      : a.estado === 'humano'
        ? 'Com a equipe' + (a.motivo ? ': ' + a.motivo : '')
        : a.chama
          ? 'Pergunta para a equipe: ' + a.chama
          : a.responde
            ? 'Assistente respondendo · ' + (ESTADO[a.estado]?.[1] ?? '')
            : 'O assistente não responde este contato'
  $('#convAcoes').replaceChildren(
    ...(a?.temFicha
      ? [
          bot('ver', 'Abrir ficha', {
            onclick: tentar(async () => {
              await guardar()
              ir('extrair')
              await reabrir(a.extracao, true)
            })
          })
        ]
      : []),
    ...(a && E.auto?.ligado
      ? [
          a.estado === 'humano' || a.estado === 'pronto'
            ? bot('girar', a.estado === 'pronto' ? 'Verificar de novo' : 'Devolver ao assistente', {
                onclick: faz('retomar')
              })
            : bot('pessoa', 'Assumir', { onclick: faz('assumir') }),
          bot('historico', 'Começar do zero', { onclick: faz('zerar') })
        ]
      : [])
  )
}
const novasMsgs = async () => {
  if (!conv || convIndo) return
  convIndo = true
  const id = conv
  try {
    const r = await pedir('/conversa?contato=' + encodeURIComponent(id) + (convUlt ? '&depois=' + convUlt : ''))
    if (id !== conv) return
    const c = $('#convMsgs'),
      fim = !convUlt || c.scrollHeight - c.scrollTop - c.clientHeight < 90
    mostrarEstado(r.auto)
    for (const o of r.ouvidos) {
      const d = [...c.children].find(x => x.dataset.id === o.id)
      if (d && !d.dataset.ouvido) {
        d.dataset.ouvido = 1
        d.lastChild.before(o.texto)
      }
    }
    if (!r.mensagens.length) return
    if (!convUlt && r.mensagens.length >= 60) c.append(maisAntigas(r.mensagens[0].linha))
    const [e, d] = comDias(r.mensagens, convDia)
    convDia = d
    c.append(...e)
    convUlt = Math.max(convUlt, ...r.mensagens.map(m => m.linha))
    if (fim) c.scrollTop = c.scrollHeight
    if (!document.hidden) await pedir('/conversa/lida', { contato: id })
  } finally {
    convIndo = false
  }
}
const maisAntigas = linha => {
  const b = bot('historico', 'Mostrar anteriores', {
    className: 'mini',
    onclick: tentar(async () => {
      const c = $('#convMsgs'),
        h = c.scrollHeight,
        r = await pedir('/conversa?contato=' + encodeURIComponent(conv) + '&antes=' + linha),
        [e] = comDias(r.mensagens, '')
      b.replaceWith(...(r.mensagens.length >= 60 ? [maisAntigas(r.mensagens[0].linha)] : []), ...e)
      c.scrollTop += c.scrollHeight - h
    })
  })
  b.style.alignSelf = 'center'
  return b
}
const abrirConv = async c => {
  conv = c.id
  convUlt = 0
  convDia = ''
  convEstado = ''
  convIndo = false
  $('#convMsgs').replaceChildren()
  $('#convNome').textContent =
    (c.nome || fone(c.numero) || 'Contato sem nome') + (c.nome && c.numero ? ' · ' + fone(c.numero) : '')
  $('#convChat').hidden = false
  $('#convVazio').hidden = true
  $('.conv').classList.add('aberta')
  await novasMsgs()
  await listarConv()
  if (innerWidth > 760) $('#convTexto').focus()
}
const crescer = () => {
  const t = $('#convTexto')
  t.style.height = 'auto'
  t.style.height = Math.min(140, t.scrollHeight + 2) + 'px'
}
$('#convTexto').oninput = crescer
$('#convTexto').onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && innerWidth > 760) {
    e.preventDefault()
    $('#convForm').requestSubmit()
  }
}
$('#convForm').onsubmit = tentar(async e => {
  e.preventDefault()
  const t = $('#convTexto'),
    b = $('#convForm button'),
    x = t.value.trim()
  if (!x || b.disabled) return
  b.disabled = true
  try {
    await pedir('/conversa/enviar', { contato: conv, texto: x })
    t.value = ''
    crescer()
    $('#convMsgs').scrollTop = 1e9
    convEstado = ''
    await novasMsgs()
    await listarConv()
  } finally {
    b.disabled = false
    t.focus()
  }
})
$('#convBusca').oninput = () => listarConv().catch(() => {})
$('#convVolta').onclick = () => {
  conv = null
  convAntes = ''
  $('.conv').classList.remove('aberta')
  listarConv().catch(() => {})
}
const fecharConv = () => {
  conv = null
  $('.conv').classList.remove('aberta')
  $('#convChat').hidden = true
  $('#convVazio').hidden = false
}
