// O que a tela sabe agora (E) e a extracao aberta (H). ver() pergunta ao programa a cada 2 segundos.
const FASES = {
  ESPERANDO: 'Iniciando',
  INICIANDO: 'Iniciando',
  QR: 'Aguardando leitura do QR',
  CONECTADO: 'Conectado',
  DESCONECTADO: 'Reconectando',
  PARADO: 'Parado'
}
let primeira = true,
  ocupado = false,
  contatos = [],
  escolhidos = new Set(),
  assinatura = '',
  E = {},
  rodava = false
let H = null
const nomeDe = id => {
  const c = contatos.find(x => x.id === id)
  return c?.nome || fone(c?.numero) || H?.contatos.find(x => x.id === id)?.nome || 'Contato sem nome'
}
async function ver() {
  try {
    E = await pedir('/estado')
  } catch (x) {
    if (x.entrar) return
    $('#fase').hidden = false
    $('#fase').textContent = 'Programa desligado'
    $('#fase').className = 'ruim'
    $('#faixaBola').className = 'bola ruim'
    return
  }
  porta(false)
  $('#usuario').textContent = E.portal
  $('#antiga').hidden = !E.antiga
  $('#fase').hidden = false
  $('#fase').textContent = FASES[E.fase] || E.fase
  $('#fase').className = E.fase === 'CONECTADO' ? 'ok' : E.fase === 'PARADO' ? 'ruim' : ''
  $('#faixaBola').className = 'bola ' + $('#fase').className
  $('#faixaBola').title = $('#fase').textContent
  const on = E.fase === 'CONECTADO'
  $('#conta').textContent = on && E.conta ? 'Número ' + fone(E.conta) : ''
  $('#qr').hidden = !E.qr
  if (E.qr && $('#qr img').src !== E.qr) $('#qr img').src = E.qr
  $('#erro').hidden = !E.erro
  $('#erro').textContent = E.erro || ''
  $('#hist').hidden = !on || E.temHistorico
  $('#linhaRecon').hidden = !on
  $('#resumo').textContent = E.contatos
    ? `${E.contatos} contatos e ${E.mensagens} mensagens guardadas${E.desde ? ', desde ' + new Date(E.desde).toLocaleDateString('pt-BR') : ''}.` +
      (E.progresso != null && E.progresso < 100 ? ` Recebendo histórico: ${E.progresso}%.` : '')
    : 'Os contatos aparecem aqui depois de conectar. Pode levar alguns minutos.'
  mostrarSaude(E.saude)
  const a = E.contatos + '/' + E.mensagens
  if (a !== assinatura) {
    assinatura = a
    contatos = await pedir('/contatos')
    listar()
    previa()
  }
  const x = E.extracao
  $('#prog').hidden = !x.rodando
  $('#prog').max = x.total || 1
  $('#prog').value = x.feitos
  $('#extrair').disabled = x.rodando
  if (x.rodando) $('#previa').textContent = `Extraindo ${x.feitos} de ${x.total}…`
  const d = E.adiantados
  $('#adiantados').hidden = !d
  if (d)
    $('#adiantados').textContent =
      `Já estou lendo os documentos: ${d.prontos} de ${d.total} prontos. Pode clicar quando quiser.`
  const l = E.leitura
  $('#lendo').hidden = !l
  $('.ler').disabled = !!l
  $('#falha').hidden = !E.erroLeitura || !!l
  $('#falha').textContent = E.erroLeitura ? 'Não consegui terminar a leitura: ' + E.erroLeitura : ''
  if (l) {
    $('#lendo p').textContent = l.total
      ? `Lendo ${Math.min(l.feitos + 1, l.total)} de ${l.total} documentos.` +
        (l.outros
          ? ` Há mais ${l.outros === 1 ? '1 pessoa' : l.outros + ' pessoas'} na fila; os documentos se alternam.`
          : '') +
        (l.segundos
          ? ` Falta ${l.segundos < 60 ? 'menos de 1 minuto' : 'cerca de ' + Math.ceil(l.segundos / 60) + ' min'}. Pode sair desta página: a leitura continua.`
          : '')
      : 'Lendo as mensagens…'
    $('#lendo progress').max = l.total || 1
    $('#lendo progress').value = l.feitos
  }
  aviso('#verConv', E.novas || '', '', 'mensagens novas')
  if (!$('#sConv').hidden) {
    novasMsgs().catch(() => {})
    listarConv().catch(() => {})
  }
  if (E.auto) {
    aviso(
      '#verAuto',
      E.auto.chamando || (E.auto.ligado ? 'ligado' : 'desligado'),
      E.auto.chamando ? 'duv' : E.auto.ligado ? 'ok' : 'sem',
      E.auto.chamando ? 'esperando a equipe' : ''
    )
    if (!$('#sAuto').hidden) verAuto().catch(() => {})
  }
  // Volta para onde estava depois de atualizar a pagina, e quando a extracao ou a leitura termina.
  if (!x.rodando && !l && !ocupado && (primeira || rodava)) {
    const era = primeira
    primeira = false
    if (E.atual && (era || H?.id !== E.atual || rodava)) await reabrir(E.atual, !era)
    else if (rodava) mostrarItens([])
    previa()
  }
  rodava = x.rodando || !!l
}
