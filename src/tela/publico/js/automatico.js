// Tela Automatico.
// Atendimento automatico
let autoAntes = ''
const ESTADO = {
  novo: ['', 'Começando'],
  perguntou: ['', 'Perguntei se é motorista'],
  esperando: ['', 'Esperando o motorista'],
  perguntando: ['', 'Perguntando os dados'],
  retomado: ['', 'Retomando'],
  pronto: ['ok', 'Documentos completos'],
  humano: ['duv', 'Com a equipe']
}
const mostrarAuto = a => {
  if ($('.menuzinho[open]')) return
  const t = JSON.stringify([a, escolhidos.size])
  if (t === autoAntes) return
  autoAntes = t
  $('#autoSelo').textContent = a.ligado ? 'Ligado' : 'Desligado'
  $('#autoSelo').className = 'selo' + (a.ligado ? ' ok' : '')
  const b = $('#autoLiga')
  b.textContent = a.ligado ? 'Desligar' : 'Ligar'
  b.className = a.ligado ? '' : 'p'
  b.onclick = tentar(async () => {
    if (
      !a.ligado &&
      !(await perguntar(
        a.modo === 'todos'
          ? `O assistente vai responder sozinho TODAS as pessoas que escreverem para ${E.conta ? fone(E.conta) : 'este número'}, inclusive clientes e fornecedores. A conexão não é oficial: responder automaticamente aumenta o risco de o WhatsApp bloquear o número. Ligar?`
          : `O assistente vai responder sozinho os ${a.marcados} contato(s) escolhidos. A conexão não é oficial: responder automaticamente aumenta o risco de o WhatsApp bloquear o número. Ligar?`
      ))
    )
      return
    mostrarAuto(await pedir('/auto/config', { ligado: !a.ligado }))
  })
  $$('[name=autoModo]').forEach(r => {
    r.checked = r.value === a.modo
    r.onchange = tentar(async () => mostrarAuto(await pedir('/auto/config', { modo: r.value })))
  })
  const ia = $('#autoIa select')
  $('#autoIa').hidden = a.ias.length < 2
  ia.value = a.conversa
  ia.onchange = tentar(async () => mostrarAuto(await pedir('/auto/config', { conversa: ia.value })))
  const sb = $('#autoSaber'),
    tx = sb.querySelector('textarea')
  sb.hidden = !a.ias.length
  if (tx.dataset.salvo === undefined || tx.value === tx.dataset.salvo) tx.value = a.saber
  tx.dataset.salvo = a.saber
  sb.querySelector('button').onclick = tentar(async () => {
    const v = await pedir('/auto/config', { saber: tx.value })
    tx.value = tx.dataset.salvo = v.saber
    mostrarAuto(v)
    sb.querySelector('span').textContent = 'Salvo. Já vale na próxima resposta.'
  })
  tx.oninput = () => {
    sb.querySelector('span').textContent = ''
  }
  const au = $('#autoAudio input')
  $('#autoAudio').hidden = !a.podeOuvir
  au.checked = !!a.audio
  au.onchange = tentar(async () => {
    if (
      au.checked &&
      !(await perguntar(
        'Os áudios que os motoristas mandarem vão para a Groq ou a OpenAI, fora do Brasil, para virar texto. Se falarem CPF, nome ou endereço, isso vai junto. Só ligue se a JBG concordar. Ligar?'
      ))
    ) {
      au.checked = false
      return
    }
    mostrarAuto(await pedir('/auto/config', { audio: au.checked }))
  })
  const m = $('#autoMarca')
  m.hidden = a.modo !== 'marcados'
  mudar(
    m,
    'mais',
    escolhidos.size
      ? `Incluir ${escolhidos.size} contato(s) marcado(s)`
      : `${a.marcados} incluído(s) · escolher contatos`
  )
  m.onclick = tentar(async () =>
    !escolhidos.size
      ? ir('extrair')
      : mostrarAuto(await pedir('/auto/contato', { contato: [...escolhidos], acao: 'permitir' }))
  )
  const faz = (x, acao) => tentar(async () => mostrarAuto(await pedir('/auto/contato', { contato: x.contato, acao })))
  $('#autoLista').replaceChildren(
    ...a.lista.map(x => {
      const [c, n] =
        x.chama && x.estado !== 'humano'
          ? ['duv', 'Quer falar com a equipe']
          : x.estado === 'pronto' && x.motivo
            ? ['duv', 'Falta você conferir']
            : (ESTADO[x.estado] ?? ['', x.estado])
      return el(
        'div',
        { className: 'linha' },
        el(
          'div',
          {},
          el('b', { textContent: x.nome || fone(x.numero) || 'Contato sem nome' }),
          el('div', {
            className: 'c',
            textContent: [
              x.chama && 'Pergunta para a equipe: ' + x.chama,
              x.motivo,
              x.estado === 'esperando' && x.tentativas && `pedido ${x.tentativas} de 3`,
              quando(x.atualizado)
            ]
              .filter(Boolean)
              .join(' · ')
          })
        ),
        el('span', {
          className: 'selo ' + c,
          textContent: x.lendo && x.estado !== 'humano' ? 'Lendo ou respondendo' : n
        }),
        bot('balao', 'Conversa', {
          onclick: tentar(async () => {
            ir('conversas')
            await abrirConv({ id: x.contato, nome: x.nome, numero: x.numero })
          })
        }),
        ...(x.temFicha
          ? [
              bot('ver', 'Abrir ficha', {
                onclick: tentar(async () => {
                  await guardar()
                  ir('extrair')
                  await reabrir(x.extracao, true)
                })
              })
            ]
          : []),
        x.estado === 'humano' || x.estado === 'pronto'
          ? bot('girar', x.estado === 'pronto' ? 'Verificar de novo' : 'Devolver ao assistente', {
              onclick: faz(x, 'retomar')
            })
          : bot('pessoa', 'Assumir', { onclick: faz(x, 'assumir') }),
        menuzinho(
          bot('historico', 'Começar do zero', {
            title: 'Na próxima mensagem, trata como contato novo. A ficha continua no Histórico.',
            onclick: faz(x, 'zerar')
          }),
          x.responder === 0
            ? bot('conversa', 'Voltar a responder', { onclick: faz(x, 'permitir') })
            : bot('pessoa', 'Não responder', { onclick: faz(x, 'ignorar') })
        )
      )
    })
  )
  if (!a.lista.length) $('#autoLista').append(el('p', { className: 'c', textContent: 'Nenhum atendimento ainda.' }))
}
const verAuto = async () => mostrarAuto(await pedir('/auto'))
