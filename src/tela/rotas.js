// O que cada botao da tela pede ao programa (POST). Recebe: o que a tela mandou, as pecas da conta e o Portal.
import { oQueFalta } from '../atendimento/pedido.js'
import { problemaDaFoto } from '../documentos/foto.js'

export const criarRotas = contas => ({
  '/previa': (c, { conversas }) => {
    const r = conversas.buscar(c),
      escondidas = c.minhas ? 0 : conversas.buscar({ ...c, minhas: true }).length - r.length,
      n = t => r.filter(m => m.tipo === t).length
    return { mensagem: n('mensagem'), imagem: n('imagem'), documento: n('documento'), escondidas }
  },
  '/extrair': (c, { extracao }) => ({ total: extracao.iniciar(c) }),
  '/historico/abrir': (c, { extracao }) => extracao.abrir(c.id),
  '/historico/fechar': (_, { extracao }) => {
    extracao.fechar()
    return {}
  },
  '/historico/apagar': (c, { extracao }) => {
    extracao.apagar(c.id)
    return {}
  },
  '/copia/agora': async (_, { copia }) => ({ feita: await copia.fazer({ jaja: true }) }),
  '/copia/recuperar': async (_, { copia }) => copia.recuperar(),
  '/separar': (c, { extracao }) => extracao.separar(c),
  '/documento/apagar': (c, { extracao }) => extracao.apagarDocumento(c),
  '/ficha/salvar': (c, { extracao }) => {
    extracao.salvar(c)
    return {}
  },
  '/ler': async (c, { extracao }) => {
    await extracao.comecarLeitura(c.itens ?? [])
    return {}
  },
  '/portal/enviar': (c, _, portal) => portal.enviar(c.fichas ?? []),
  '/portal/motorista': async (c, { conversas, armazem, extracao }, portal) => {
    if (extracao.ficha(c.versao, c.indice).enviada) throw new Error('Esta ficha já foi enviada ao Portal.')
    const quem = conversas.contatos().find(x => x.id === c.contato)
    const r = await portal.enviarMotorista(
      {
        secoes: c.secoes,
        avisos: c.avisos,
        documentos: c.documentos,
        contatoNome: quem?.nome,
        contatoNumero: quem?.numero
      },
      armazem
    )
    extracao.enviada(c.versao, c.indice, r)
    return r
  },
  // Escreve o pedido ao motorista. Nao envia nada.
  '/motorista/mensagem': async (c, { conversas, armazem, extracao, envio }) => {
    const f = extracao.ficha(c.versao, c.indice),
      motivos = new Map()
    for (const d of f.documentos) {
      const a = armazem.obter(d.arquivo)
      if (!a || motivos.has(d.arquivo) || !/^(jpg|png)$/.test(a.ext)) continue
      motivos.set(
        d.arquivo,
        await armazem
          .conteudo(a)
          .then(problemaDaFoto)
          .catch(() => null)
      )
    }
    const falta = oQueFalta(f, motivos),
      quem = conversas.contatos().find(x => x.id === f.contato),
      para = { nome: quem?.nome ?? '', numero: quem?.numero ?? '' }
    if (!falta.pedidos.length && !falta.naoVieram.length) return { nada: true, para }
    const r = await contas.assistente.escrever(falta, conversas.ehMinha(f.contato) ? [] : envio.recentes(f.contato))
    // Mesmo contato com varias pessoas: diz de quem sao. O nome entra aqui, nunca vai para a IA.
    if (extracao.fichasDe(f.contato) > 1) r.texto = `Sobre os documentos de ${f.titulo}:\n${r.texto}`
    return { ...r, para, ...envio.situacao(f.contato) }
  },
  // O destino vem da ficha, nunca da tela.
  '/motorista/enviar': async (c, { extracao, envio }) =>
    envio.mandar(extracao.ficha(c.versao, c.indice).contato, c.texto),
  '/auto/config': (c, { robo }) => {
    robo.configurar(c)
    return robo.situacao()
  },
  '/auto/contato': (c, { robo }) => {
    for (const x of [c.contato ?? []].flat().slice(0, 500)) robo.acao(String(x), c.acao)
    return robo.situacao()
  },
  '/conversa/lida': (c, { conversas }) => {
    conversas.marcarLida(String(c.contato))
    return {}
  },
  // A equipe escreveu pela tela: o assistente para neste contato antes de a mensagem sair.
  '/conversa/enviar': async (c, { conversas, envio, robo }) => {
    const x = String(c.contato)
    robo.equipeEscreveu(x)
    await envio.mandar(x, c.texto, { chat: true })
    conversas.marcarLida(x)
    return {}
  },
  '/testar': async (_, { whatsapp }) => ({ ok: await whatsapp.testar() }),
  '/reconectar': async (_, { whatsapp }) => {
    await whatsapp.reconectar()
    return {}
  },
  '/assumir': async (_, ctx) => {
    await contas.assumirAntiga(ctx)
    return {}
  },
  // tudo=false: so o que foi extraido. Contatos e conversas ficam, porque so voltam lendo o QR de novo.
  '/apagar': (c, { conversas, armazem, extracao, copia }) => {
    const r = { extracoes: extracao.historico.listar().length, documentos: armazem.documentos.length }
    extracao.apagarTudo()
    copia.apagarTudo()
    armazem.apagarTudo()
    if (c.tudo) conversas.apagarTudo()
    else conversas.compactar()
    return r
  }
})
