// Tela Extrair documentos: contatos, periodo e o que foi extraido.
// Cada passo pode ser minimizado.
const dobrar = (alvo, b, f) => {
  alvo.classList.toggle('fechada', f)
  mudar(b, f ? 'abrir' : 'fechar', f ? 'Mostrar' : 'Minimizar')
  b.setAttribute('aria-expanded', String(!f))
}
$$('#s1,#s2,#s3,#s4').forEach(x => {
  const h = x.querySelector('h2'),
    b = bot('fechar', 'Minimizar', { className: 'mini' })
  x.prepend(el('div', { className: 'topo' }, h, b))
  b.onclick = () => dobrar(x, b, !x.classList.contains('fechada'))
  x.dobrar = f => dobrar(x, b, f)
  b.setAttribute('aria-expanded', 'true')
  b.setAttribute('aria-label', 'Minimizar ou mostrar: ' + h.textContent)
})
$('#ate').value = br(iso(new Date()))
$('#de').value = br(iso(new Date(Date.now() - 7 * 864e5)))
$$('#s2 .cx').forEach(x => {
  const [t, b, d] = x.children
  t.oninput = () => {
    const n = t.value.replace(/\D/g, '').slice(0, 8)
    if (t.selectionStart === t.value.length)
      t.value = [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/')
  }
  b.onclick = () => {
    d.value = paraIso(t.value)
    d.showPicker()
  }
  d.oninput = () => {
    if (d.value) {
      t.value = br(d.value)
      previa()
    }
  }
})

function listar() {
  const b = $('#busca').value.toLowerCase(),
    n = b.replace(/\D/g, ''),
    v = contatos.filter(
      c => (!$('#comMsg').checked || c.total) && (!b || c.nome.toLowerCase().includes(b) || (n && c.numero.includes(n)))
    )
  const topo = $('#lista').scrollTop
  $('#lista').replaceChildren(
    ...v.slice(0, 500).map(c =>
      el(
        'label',
        {},
        el('input', {
          type: 'checkbox',
          checked: escolhidos.has(c.id),
          onchange: e => {
            e.target.checked ? escolhidos.add(c.id) : escolhidos.delete(c.id)
            sel()
            previa()
          }
        }),
        el(
          'div',
          {},
          el('b', { textContent: c.nome || fone(c.numero) || 'Contato sem nome' }),
          el('div', { className: 'c', textContent: fone(c.numero) || 'Número oculto pelo WhatsApp' })
        ),
        el('span', {
          className: 'c',
          textContent: c.total ? `${c.total} mensagens · ${quando(c.ultima)}` : 'sem mensagens'
        })
      )
    )
  )
  if (!v.length)
    $('#lista').append(
      el('p', {
        className: 'c',
        style: 'padding:14px;margin:0',
        textContent: contatos.length ? 'Nenhum contato com esse filtro.' : 'Nenhum contato ainda.'
      })
    )
  if (v.length > 500)
    $('#lista').append(
      el('p', {
        className: 'c',
        style: 'padding:14px;margin:0',
        textContent: `Mostrando 500 de ${v.length}. Use a busca.`
      })
    )
  $('#lista').scrollTop = topo
  sel()
}
const sel = () =>
  ($('#sel').textContent = escolhidos.size
    ? `${escolhidos.size} escolhido(s): ${[...escolhidos].slice(0, 6).map(nomeDe).join(', ')}${escolhidos.size > 6 ? '…' : ''}`
    : 'Nenhum contato escolhido.')
const pedido = () => ({
  contatos: [...escolhidos],
  de: paraIso($('#de').value),
  ate: paraIso($('#ate').value),
  tipos: $$('[name=tipo]:checked').map(x => x.value),
  minhas: $('#minhas').checked
})
async function previa() {
  if (E.extracao?.rodando) return
  if (!escolhidos.size) {
    $('#previa').textContent = ''
    return
  }
  try {
    const r = await pedir('/previa', pedido())
    $('#previa').textContent =
      `${r.mensagem} mensagens, ${r.imagem} imagens e ${r.documento} documentos no período.` +
      (r.escondidas ? ` Há mais ${r.escondidas} enviados por você: marque "Incluir o que eu enviei" para usar.` : '')
  } catch (e) {
    $('#previa').textContent = e.message
  }
}
function mostrarItens(it) {
  $('#s3').hidden = false
  $('#s3').dobrar(false)
  const usados = H?.marcados && new Set(H.marcados)
  $('#aberta .c').textContent = H ? `Extração de ${quando(H.quando)}, período de ${br(H.de)} a ${br(H.ate)}.` : ''
  $('#itens').replaceChildren(
    ...[...Map.groupBy(it, i => i.contato)].map(([c, l]) => {
      const cx = () => $$('#itens input[data-c]').filter(x => x.dataset.c === c)
      const todos = el('input', {
        type: 'checkbox',
        checked: true,
        onchange: e =>
          cx().forEach(x => {
            x.checked = e.target.checked
          })
      })
      todos.setAttribute('aria-label', 'Marcar tudo de ' + nomeDe(c))
      return el(
        'div',
        { className: 'g' },
        el(
          'div',
          { className: 'cab' },
          todos,
          el('h3', { textContent: nomeDe(c) }),
          el('span', { className: 'c', textContent: l.length + ' itens' })
        ),
        ...l.map(i => {
          const k = el('input', { type: 'checkbox', checked: usados ? usados.has(i.id) : !i.erro, value: i.id })
          k.dataset.c = c
          k.setAttribute('aria-label', 'Usar este item')
          const m =
            i.arquivo &&
            el(
              'a',
              {
                href: '/arquivo/' + i.arquivo,
                target: '_blank',
                rel: 'noopener',
                className: i.ext === 'pdf' || i.ext === 'docx' ? 'pdf' : ''
              },
              i.ext === 'pdf'
                ? 'PDF'
                : i.ext === 'docx'
                  ? 'WORD'
                  : el('img', { src: '/arquivo/' + i.arquivo, alt: 'Imagem recebida', loading: 'lazy' })
            )
          return el(
            'div',
            { className: 'it' },
            k,
            ...(m ? [m] : []),
            el(
              'div',
              {},
              el('div', {
                className: 'c',
                textContent: quando(i.quando) + (i.minha ? ' · enviada por mim' : '') + (i.nome ? ' · ' + i.nome : '')
              }),
              i.texto || '',
              ...(i.erro ? [el('div', { className: 'erro', textContent: i.erro })] : [])
            )
          )
        })
      )
    })
  )
  if (!it.length) $('#itens').append(el('p', { textContent: 'Nada encontrado nesse período.' }))
  $('#pergunta').hidden = !it.length
}
$('#busca').oninput = $('#comMsg').onchange = listar
$('#limpar').onclick = () => {
  escolhidos.clear()
  listar()
  previa()
}
$$('#s2 input:not([type=date])').forEach(x => (x.onchange = previa))
$('#extrair').onclick = tentar(async () => {
  await guardar()
  await pedir('/extrair', pedido())
  H = null
  $('#s3').hidden = $('#s4').hidden = true
  rodava = true
  ver()
})
$('#nao').onclick = () => ($('#pergunta').hidden = true)
$('.ler').onclick = tentar(async () => {
  const itens = $$('#itens input[data-c]:checked').map(x => x.value)
  if (
    H?.fichas &&
    !(await perguntar('Montar as fichas de novo? O que você digitou ou confirmou nesta extração será refeito.'))
  )
    return
  if (
    H?.fichas?.some(f => f.enviada) &&
    !(await perguntar(
      'Há ficha já enviada ao Portal nesta extração. Se enviar de novo, ela vai aparecer repetida lá. Continuar?'
    ))
  )
    return
  ocupado = true
  $('.ler').disabled = true
  try {
    await guardar()
    await pedir('/ler', { itens })
    rodava = true
  } finally {
    ocupado = false
    ver()
  }
})
// Abre uma extracao guardada.
async function reabrir(id, rolar) {
  H = await pedir('/historico/abrir', { id })
  mostrarItens(H.itens)
  mostrarFichas()
  if (H.fichas) $('#s3').dobrar(true)
  if (rolar) $(H.fichas ? '#s4' : '#s3').scrollIntoView({ behavior: 'smooth' })
}
$('#nova').onclick = tentar(async () => {
  await guardar()
  await pedir('/historico/fechar', {})
  H = null
  $('#s3').hidden = $('#s4').hidden = true
  scrollTo({ top: 0, behavior: 'smooth' })
})
