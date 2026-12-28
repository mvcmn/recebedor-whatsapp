// Entrar, sair, conectar de novo e apagar dados.
$('#login').onsubmit = async e => {
  e.preventDefault()
  const f = e.target
  f.querySelector('.erro').textContent = ''
  try {
    await pedir('/entrar', { email: f.email.value, senha: f.senha.value })
    location.reload()
  } catch (x) {
    f.querySelector('.erro').textContent = x.message
  }
}
const recon = tentar(async () => {
  if (await perguntar('O programa vai sair da conta e mostrar um QR novo. Continuar?')) {
    await pedir('/reconectar', {})
    ver()
  }
})
$('#reconectar').onclick = recon
$('#hist button').onclick = recon
$('#sair').onclick = tentar(async () => {
  await pedir('/sair', {})
  location.reload()
})
$('#antiga button').onclick = tentar(async () => {
  if (!(await perguntar('Passar o WhatsApp que já estava conectado, com as conversas dele, para a sua conta?'))) return
  await pedir('/assumir', {})
  location.reload()
})
$('#apagar').onclick = tentar(async () => {
  const o = await janela(
    'O que você quer apagar da sua conta? Não dá para desfazer. Nada é apagado no WhatsApp nem no Portal.',
    [
      [
        'extraido',
        'Só o que foi extraído',
        '',
        'Histórico, fichas, fotos e PDFs, aqui e no S3. Os contatos e as conversas continuam.'
      ],
      [
        'tudo',
        'Tudo, com contatos e conversas',
        '',
        'Para ver os contatos de novo, será preciso clicar em Conectar de novo e ler o QR.'
      ],
      ['', 'Cancelar']
    ]
  )
  if (!o) return
  clearTimeout(espera)
  sujas.clear()
  const r = await pedir('/apagar', { tudo: o === 'tudo' })
  H = null
  $('#s3').hidden = $('#s4').hidden = true
  $('#fichas').replaceChildren()
  $('#itens').replaceChildren()
  if (o === 'tudo') {
    escolhidos.clear()
    contatos = []
    assinatura = ''
  }
  ver()
  await mostrar(
    `Pronto. Apaguei ${r.extracoes} extração(ões) e ${r.documentos} documento(s)${o === 'tudo' ? ', além dos contatos e das conversas' : '. Os contatos continuam aqui'}.`
  )
})
