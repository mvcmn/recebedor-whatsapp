// Tela Historico.
// Historico
async function verCopia() {
  const c = await pedir('/copia')
  $('#copia').hidden = !c
  if (c)
    $('#copia .c').textContent = c.erro
      ? 'A cópia de segurança no S3 falhou: ' + c.erro + '. Tento de novo sozinho.'
      : c.quando
        ? `Última cópia no S3: ${quando(c.quando)}, com ${c.extracoes} extração(ões). É refeita sozinha quando algo muda.`
        : 'Ainda não há cópia no S3. Ela começa na próxima extração.'
}
const naCopia = (id, f) =>
  ($(id).onclick = tentar(async () => {
    const b = $(id)
    b.disabled = true
    try {
      await guardar()
      await f()
    } finally {
      b.disabled = false
      listarHistorico()
    }
  }))
naCopia('#copiarJa', async () => {
  const r = await pedir('/copia/agora', {})
  if (!r.feita) await mostrar('Nada mudou desde a última cópia.')
})
naCopia('#recuperar', async () => {
  if (!(await perguntar('Trazer do S3 as extrações que não estão aqui? Nada do que já está aqui será trocado.'))) return
  const r = await pedir('/copia/recuperar', {})
  await mostrar(
    r.recuperadas
      ? `${r.recuperadas} extração(ões) recuperada(s), da cópia de ${quando(r.copiaDe)}.`
      : 'Tudo o que está na cópia já está aqui.'
  )
})
async function listarHistorico() {
  verCopia()
  const l = await pedir('/historico')
  $('#historico').replaceChildren(
    ...l.map(h => {
      const env = h.fichas.filter(f => f.enviada).length
      return el(
        'div',
        { className: 'linha' },
        el(
          'div',
          {},
          el('b', {
            textContent:
              h.contatos
                .slice(0, 3)
                .map(n => (/^\d+$/.test(n) ? fone(n) : n))
                .join(', ') + (h.contatos.length > 3 ? ` e mais ${h.contatos.length - 3}` : '')
          }),
          ...(H?.id === h.id ? [' ', el('span', { className: 'selo', textContent: 'Aberta agora' })] : []),
          el('div', {
            className: 'c',
            textContent: `Extraído em ${quando(h.quando)} · período de ${br(h.de)} a ${br(h.ate)} · ${h.itens} itens`
          }),
          el('div', {
            className: 'c',
            textContent: h.fichas.length ? 'Fichas: ' + h.fichas.map(f => f.titulo).join(', ') : 'Ainda sem ficha'
          })
        ),
        h.fichas.length
          ? el('span', {
              className: 'selo' + (env === h.fichas.length ? ' ok' : ''),
              textContent: env ? `${env} de ${h.fichas.length} enviada(s)` : `${h.fichas.length} para enviar`
            })
          : '',
        bot('ver', 'Abrir', {
          onclick: tentar(async () => {
            await guardar()
            ir('extrair')
            await reabrir(h.id, true)
          })
        }),
        bot('lixo', 'Apagar', {
          onclick: tentar(async () => {
            if (
              !(await perguntar(
                'Apagar esta extração, com as fichas e os arquivos dela? Não apaga nada no WhatsApp nem no Portal.'
              ))
            )
              return
            await guardar()
            await pedir('/historico/apagar', { id: h.id })
            if (H?.id === h.id) {
              H = null
              $('#s3').hidden = $('#s4').hidden = true
            }
            listarHistorico()
          })
        })
      )
    })
  )
  if (!l.length) $('#historico').append(el('p', { className: 'c', textContent: 'Nenhuma extração ainda.' }))
}
