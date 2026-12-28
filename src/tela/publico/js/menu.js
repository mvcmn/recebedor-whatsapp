// Menu lateral.
// Menu lateral: uma tela por vez, com o endereco (#conversas) para o botao voltar do navegador funcionar.
const TELAS = {
  extrair: ['baixar', 'Extrair documentos'],
  conversas: ['balao', 'Conversas'],
  automatico: ['conversa', 'Automático'],
  historico: ['historico', 'Histórico'],
  situacao: ['saude', 'Situação']
}
const mostrarTela = () => {
  const t = TELAS[location.hash.slice(1)] ? location.hash.slice(1) : 'extrair',
    antes = document.body.dataset.tela
  fecharMenu()
  if (t === antes) return
  document.body.dataset.tela = t
  $$('#menu [data-tela]').forEach(b =>
    b.dataset.tela === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')
  )
  $('#faixaTitulo').textContent = TELAS[t][1]
  $('#s0').hidden = t !== 'historico'
  $('#sConv').hidden = t !== 'conversas'
  $('#sAuto').hidden = $('#sAtend').hidden = t !== 'automatico'
  $('#saude').hidden = $('#cuidar').hidden = t !== 'situacao'
  $('#parado').hidden = !$('#parado').dataset.sim || t === 'situacao'
  if (antes === 'conversas') fecharConv()
  scrollTo(0, 0)
  if ($('main').hidden) return
  const falhou = x => {
    if (!x.entrar) mostrar(x.message)
  }
  if (t === 'conversas') {
    convAntes = ''
    listarConv().catch(falhou)
  }
  if (t === 'automatico') {
    autoAntes = ''
    verAuto().catch(falhou)
  }
  if (t === 'historico') listarHistorico().catch(falhou)
}
const ir = t => {
  history.pushState(null, '', '#' + t)
  mostrarTela()
}
const fecharMenu = () => {
  document.body.classList.remove('menuAberto')
  $('#fundo').hidden = true
  $('#abreMenu').setAttribute('aria-expanded', 'false')
}
$$('#menu [data-tela]').forEach(b => {
  const [i, t] = TELAS[b.dataset.tela]
  b.prepend(ic(i), el('span', { textContent: t }))
  b.title = t
  b.onclick = () => ir(b.dataset.tela)
})
$('#abreMenu').append(ic('menu'))
$('#abreMenu').onclick = () => {
  document.body.classList.add('menuAberto')
  $('#fundo').hidden = false
  $('#abreMenu').setAttribute('aria-expanded', 'true')
  $('#menu [aria-current]')?.focus()
}
$('#fundo').onclick = fecharMenu
addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (document.body.classList.contains('menuAberto')) {
      fecharMenu()
      $('#abreMenu').focus()
    }
    $$('.menuzinho[open]').forEach(d => {
      d.open = false
    })
  }
})
addEventListener('click', e =>
  $$('.menuzinho[open]').forEach(d => {
    if (!d.contains(e.target)) d.open = false
  })
)
const encolher = f => {
  document.body.classList.toggle('menor', f)
  const t = f ? 'Mostrar os nomes do menu' : 'Encolher o menu'
  $('#encolher').title = t
  $('#encolher').setAttribute('aria-label', t)
}
$('#encolher').append(ic('lado'))
encolher(lembrar('menu') === 'menor')
$('#encolher').onclick = () => {
  const f = !document.body.classList.contains('menor')
  encolher(f)
  lembrar('menu', f ? 'menor' : '')
}
mudar($('#sair'), 'sair', 'Sair')
$('#sair').title = 'Sair'
$('#parado button').onclick = () => ir('situacao')
addEventListener('popstate', mostrarTela)
addEventListener('hashchange', mostrarTela)
