// Por ultimo: abre a tela e comeca a acompanhar.
mostrarTela()
ver().then(() => {
  const t = document.body.dataset.tela
  if ($('main').hidden) return
  document.body.dataset.tela = ''
  mostrarTela()
  document.body.dataset.tela = t
})
setInterval(ver, 2000)
