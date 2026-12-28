// Tela Situacao.
// Situacao da ligacao: abre sozinha quando para de funcionar.
const NIVEL = { ok: ['ok', 'Certo'], aviso: ['', 'Aviso'], atencao: ['duv', 'Atenção'], parado: ['ruim', 'Parado'] }
let saudeAntes = ''
function mostrarSaude(s) {
  const j = JSON.stringify(s)
  if (j === saudeAntes) return
  saudeAntes = j
  aviso(
    '#verSaude',
    s.nivel === 'parado' ? 'parado' : s.nivel === 'atencao' ? 'atenção' : '',
    s.nivel === 'parado' ? '' : 'duv'
  )
  $('#parado').dataset.sim = s.nivel === 'parado' ? 1 : ''
  $('#parado').hidden = s.nivel !== 'parado' || document.body.dataset.tela === 'situacao'
  document.title = (s.nivel === 'parado' ? '⚠ ' : '') + 'WhatsApp para o Portal'
  $('#checagens').replaceChildren(
    ...s.itens.map(i =>
      el(
        'div',
        { className: 'linha' },
        el('span', { className: 'selo ' + NIVEL[i.nivel][0], textContent: NIVEL[i.nivel][1] }),
        el('div', {}, el('b', { textContent: i.nome }), el('div', { className: 'c', textContent: i.texto }))
      )
    )
  )
  $('#quandoTeste').textContent = [
    s.ultimaMensagem && 'Última mensagem recebida: ' + quando(s.ultimaMensagem),
    s.ultimoTeste && 'Último teste: ' + quando(s.ultimoTeste)
  ]
    .filter(Boolean)
    .join(' · ')
}
$('#testar').onclick = tentar(async () => {
  const b = $('#testar')
  b.disabled = true
  mudar(b, 'girar', 'Testando…')
  try {
    const r = await pedir('/testar', {})
    await ver()
    mudar(b, r.ok ? 'certo' : 'girar', r.ok ? 'Funcionando' : 'Não respondeu')
  } finally {
    b.disabled = false
    setTimeout(() => mudar(b, 'girar', 'Testar agora'), 4000)
  }
})
