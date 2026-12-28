// Ligacao com o WhatsApp pelo Baileys (nao oficial). So manda mensagem por enviar(), chamado so em envio.js.
import { mkdirSync, rmSync } from 'node:fs'
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  normalizeMessageContent,
  proto,
  useMultiFileAuthState
} from 'baileys'
import pino from 'pino'
import { conteudoDe } from './conversas.js'

// Paradas em que insistir piora a situacao ou nao adianta.
const PARADAS = {
  [DisconnectReason.forbidden]:
    'O WhatsApp recusou este número (403). Pode ser bloqueio. Confira no celular antes de tentar de novo.',
  [DisconnectReason.connectionReplaced]: 'Outro programa abriu esta mesma sessão. Feche o outro e reinicie.',
  [DisconnectReason.multideviceMismatch]: 'A conta não aceita aparelhos conectados. Atualize o WhatsApp do celular.'
}
// Liga os avisos da biblioteca ao banco. Separado para poder ser testado sem WhatsApp.
export function escutar(ev, { conversas, estado, avisar, sinais, aoChegar }) {
  const seguro = f => d => {
    try {
      conversas.emLote(() => f(d))
    } catch (e) {
      avisar(`Falha ao guardar conversas: ${e.message}`)
    }
  }
  ev.on(
    'messaging-history.set',
    seguro(({ contacts = [], messages = [], lidPnMappings = [], progress }) => {
      for (const m of lidPnMappings) conversas.ligarLid(m.lid, m.pn)
      contacts.forEach(c => conversas.receberContato(c))
      messages.forEach(m => conversas.receberMensagem(m))
      conversas.gravarInfo('historico', '1')
      estado.historico = progress ?? estado.historico
    })
  )
  ev.on(
    'contacts.upsert',
    seguro(cs => cs.forEach(c => conversas.receberContato(c)))
  )
  ev.on(
    'contacts.update',
    seguro(cs => cs.forEach(c => c.id && conversas.receberContato(c)))
  )
  ev.on(
    'lid-mapping.update',
    seguro(m => conversas.ligarLid(m.lid, m.pn))
  )
  let novas = []
  ev.on(
    'messages.upsert',
    seguro(({ messages, type }) =>
      messages.forEach(m => {
        // Mensagem que chegou mas nao abriu: sinal de que o WhatsApp mudou ou de que a sessao estragou.
        if (m.message) {
          if (type === 'notify') sinais?.mensagem(m.key?.id, true)
        } else if (m.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT) sinais?.mensagem(m.key?.id, false)
        conversas.receberMensagem(m)
        if (type === 'notify' || m.key?.fromMe) novas.push(m)
      })
    )
  )
  // Depois de guardar: avisa o atendimento automatico. Falha dele nao atrapalha o recebimento.
  ev.on('messages.upsert', () => {
    const l = novas
    novas = []
    if (aoChegar)
      for (const m of l)
        try {
          const c = m.message && normalizeMessageContent(m.message),
            dado = conteudoDe(m.message),
            tipo = c?.audioMessage ? 'audio' : dado?.tipo
          if (tipo)
            aoChegar({
              contato: conversas.idDe(m.key.remoteJid, m.key.remoteJidAlt),
              id: m.key.id,
              minha: !!m.key.fromMe,
              tipo,
              texto: dado?.texto ?? '',
              quando: Number(m.messageTimestamp ?? 0) * 1000
            })
        } catch (e) {
          avisar(`Atendimento automático: ${e.message}`)
        }
  })
  ev.on(
    'messages.update',
    seguro(us => us.forEach(u => u.update?.message === null && conversas.apagarMensagem(u.key)))
  )
}
export function criarWhatsapp({
  pastaSessao,
  conversas,
  estado,
  avisar,
  sinais,
  versoes,
  aoChegar,
  temAlguem = () => true,
  criarSocket = makeWASocket,
  esperas = { versao: 30 * 60_000, teste: 60 * 60_000 }
}) {
  const logger = pino({ level: 'silent' }) // o log da biblioteca traz conteudo de mensagem
  let falhas = 0,
    sock = null,
    parado = false,
    espera = null,
    recusas = 0,
    falhouTeste = 0
  const RECUSADA =
    'O WhatsApp recusou a versão deste programa. Ele deve ter sido atualizado. Continuo tentando a cada 30 minutos, mas pode ser preciso atualizar a biblioteca.'

  const conectar = async () => {
    mkdirSync(pastaSessao, { recursive: true, mode: 0o700 })
    const { state, saveCreds } = await useMultiFileAuthState(pastaSessao)
    if (parado) return
    sock = criarSocket({
      ...(versoes?.web && { version: versoes.web }),
      auth: state,
      logger,
      browser: Browsers.ubuntu('Recebedor JBG'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => true,
      shouldIgnoreJid: j => /@(g\.us|broadcast|newsletter)$/.test(j) // grupos nao sao abertos
    })
    const repetir = () => {
      espera = setTimeout(
        () =>
          conectar().catch(e => {
            avisar(`Falha ao conectar: ${e.message}`)
            repetir()
          }),
        Math.min(60000, 2000 * 2 ** falhas++)
      )
    }
    sock.ev.on(
      'creds.update',
      () => parado || Promise.resolve(saveCreds()).catch(e => avisar(`Falha ao guardar a sessão: ${e.message}`))
    )
    escutar(sock.ev, { conversas, estado, avisar, sinais, aoChegar })
    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (parado) return
      if (connection && estado.fase !== (connection === 'open' ? 'CONECTADO' : 'DESCONECTADO')) sinais?.fase()
      if (qr) {
        recusas = 0
        Object.assign(estado, { fase: 'QR', qr, erro: null })
      }
      if (connection === 'open') {
        falhas = recusas = falhouTeste = 0
        sinais?.teste(true)
        const conta = sock.user?.id?.split(/[:@]/)[0]
        // Outro numero conectado: as conversas do anterior nao se misturam com as dele.
        if (conversas.info('conta') && conversas.info('conta') !== conta) conversas.apagarTudo()
        conversas.gravarInfo('conta', conta)
        Object.assign(estado, { fase: 'CONECTADO', qr: null, erro: null, conta })
        avisar('WhatsApp conectado')
      }
      if (connection !== 'close') return
      const codigo = lastDisconnect?.error?.output?.statusCode
      Object.assign(estado, { fase: 'DESCONECTADO', qr: null })
      if (codigo === 405) {
        recusas++
        const tentar = () =>
          conectar().catch(e => {
            avisar(`Falha ao conectar: ${e.message}`)
            repetir()
          })
        Promise.resolve(versoes?.renovar()).then(mudou => {
          if (parado) return
          if (mudou || recusas === 1) {
            espera = setTimeout(tentar, 2000)
            return
          }
          Object.assign(estado, { fase: 'PARADO', erro: RECUSADA })
          avisar(RECUSADA)
          espera = setTimeout(tentar, esperas.versao)
          espera.unref?.()
        })
        return
      }
      if (PARADAS[codigo]) {
        Object.assign(estado, { fase: 'PARADO', erro: PARADAS[codigo] })
        return avisar(PARADAS[codigo])
      }
      if (codigo === DisconnectReason.loggedOut) {
        rmSync(pastaSessao, { recursive: true, force: true })
        falhas = 0
        avisar('Sessão encerrada. Leia o QR para conectar.')
      }
      // Ninguem leu o QR e ninguem esta olhando: para de pedir ate alguem abrir a tela.
      if (!sock.user && !temAlguem()) {
        falhas = 0
        estado.fase = 'ESPERANDO'
        return
      }
      repetir()
    })
  }

  // Pergunta ao servidor pelo proprio numero. Nao manda mensagem para ninguem.
  const testar = async () => {
    if (estado.fase !== 'CONECTADO') throw new Error('O WhatsApp não está conectado.')
    let t
    const s = sock
    const ok = await Promise.race([
      s.onWhatsApp(estado.conta).then(r => !!r?.length),
      new Promise(r => {
        t = setTimeout(() => r(false), 20_000)
      })
    ])
      .catch(() => false)
      .finally(() => clearTimeout(t))
    if (parado || s !== sock) return ok
    sinais?.teste(ok)
    falhouTeste = ok ? 0 : falhouTeste + 1
    // Conectado so na aparencia: derruba e conecta de novo, sem perder a sessao.
    if (falhouTeste >= 2) {
      falhouTeste = 0
      avisar('O WhatsApp parou de responder. Vou reconectar.')
      s.end(new Error('sem resposta'))
    }
    return ok
  }
  const vigia = setInterval(() => {
    if (!parado && estado.fase === 'CONECTADO')
      testar()
        .then(ok => ok || setTimeout(() => testar().catch(() => {}), 60_000).unref())
        .catch(() => {})
  }, esperas.teste)
  vigia.unref()

  return {
    conectar,
    testar,
    parar: async () => {
      parado = true
      clearTimeout(espera)
      clearInterval(vigia)
      try {
        await sock?.end()
      } catch {}
      await new Promise(r => setTimeout(r, 300))
    }, // deixa terminar o que ja estava gravando
    enviar: async (jid, texto, messageId) => {
      if (estado.fase !== 'CONECTADO') throw new Error('O WhatsApp não está conectado.')
      let t
      const s = sock
      // Passou do prazo: pode ter ido. Quem chamou nao deve tentar de novo sozinho.
      const demorou = new Promise((_, r) => {
        t = setTimeout(
          () =>
            r(
              Object.assign(
                new Error(
                  'O WhatsApp não confirmou o envio. Veja no celular se a mensagem foi antes de tentar de novo.'
                ),
                { talvez: true }
              )
            ),
          esperas.envio ?? 20_000
        )
      })
      try {
        await Promise.race([
          Promise.resolve(s.sendMessage(jid, { text: texto }, messageId ? { messageId } : {})).catch(e => {
            throw new Error(`Não consegui enviar: ${e.message}`)
          }),
          demorou
        ])
      } finally {
        clearTimeout(t)
      }
    },
    digitando: async jid => {
      if (estado.fase === 'CONECTADO') await sock.sendPresenceUpdate('composing', jid)
    },
    baixar: msg => {
      if (estado.fase !== 'CONECTADO') throw new Error('o WhatsApp não está conectado')
      // Arquivo antigo pode ter saido do servidor: nesse caso a biblioteca pede ao celular para subir de novo.
      return downloadMediaMessage(msg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
    },
    // Sai da conta; a queda (loggedOut) apaga a sessao e gera um QR novo, que traz o historico.
    reconectar: () => {
      if (estado.fase !== 'CONECTADO') throw new Error('O WhatsApp não está conectado.')
      return sock.logout()
    }
  }
}
