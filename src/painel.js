// Tela local, ou em servidor atras de um proxy com HTTPS (endereco). Cada conta de admin do Portal so enxerga o proprio WhatsApp.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import QRCode from 'qrcode'
import { gerarXlsx } from './planilha.js'
import { Freio } from './acesso.js'
import { LIMITE_BYTES, tipoDoConteudo } from './armazem.js'
import { oQueFalta } from './pedido.js'
import { problemaDaFoto } from './foto.js'
import { CAMPOS, OBRIGATORIOS } from './campos.js'

const HTML = readFileSync(new URL('./painel.html', import.meta.url))

const BISCOITO = 'recebedor_sessao'

export function criarPainel({ contas, porta, endereco = null, teste = false }) {
  const freio = new Freio()
  const hosts = () => { const p = srv.address()?.port ?? porta; return endereco ? [endereco] : [`127.0.0.1:${p}`, `localhost:${p}`] }
  const acoes = {
    '/previa': (c, { conversas }) => { const r = conversas.buscar(c), escondidas = c.minhas ? 0 : conversas.buscar({ ...c, minhas: true }).length - r.length, n = t => r.filter(m => m.tipo === t).length; return { mensagem: n('mensagem'), imagem: n('imagem'), documento: n('documento'), escondidas } },
    '/extrair': (c, { extracao }) => ({ total: extracao.iniciar(c) }),
    '/historico/abrir': (c, { extracao }) => extracao.abrir(c.id),
    '/historico/fechar': (_, { extracao }) => { extracao.fechar(); return {} },
    '/historico/apagar': (c, { extracao }) => { extracao.apagar(c.id); return {} },
    '/copia/agora': async (_, { copia }) => ({ feita: await copia.fazer({ jaja: true }) }),
    '/copia/recuperar': async (_, { copia }) => copia.recuperar(),
    '/separar': (c, { extracao }) => extracao.separar(c),
    '/documento/apagar': (c, { extracao }) => extracao.apagarDocumento(c),
    '/ficha/salvar': (c, { extracao }) => { extracao.salvar(c); return {} },
    '/ler': async (c, { extracao }) => { await extracao.comecarLeitura(c.itens ?? []); return {} },
    '/portal/enviar': (c, _, portal) => portal.enviar(c.fichas ?? []),
    '/portal/motorista': async (c, { conversas, armazem, extracao }, portal) => {
      if (extracao.ficha(c.versao, c.indice).enviada) throw new Error('Esta ficha já foi enviada ao Portal.')
      const quem = conversas.contatos().find(x => x.id === c.contato)
      const r = await portal.enviarMotorista({ secoes: c.secoes, avisos: c.avisos, documentos: c.documentos, contatoNome: quem?.nome, contatoNumero: quem?.numero }, armazem)
      extracao.enviada(c.versao, c.indice, r)
      return r
    },
    // Escreve o pedido ao motorista. Nao envia nada.
    '/motorista/mensagem': async (c, { conversas, armazem, extracao, envio }) => {
      const f = extracao.ficha(c.versao, c.indice), motivos = new Map()
      for (const d of f.documentos) {
        const a = armazem.obter(d.arquivo); if (!a || motivos.has(d.arquivo) || !/^(jpg|png)$/.test(a.ext)) continue
        motivos.set(d.arquivo, await armazem.conteudo(a).then(problemaDaFoto).catch(() => null))
      }
      const falta = oQueFalta(f, motivos), quem = conversas.contatos().find(x => x.id === f.contato), para = { nome: quem?.nome ?? '', numero: quem?.numero ?? '' }
      if (!falta.pedidos.length && !falta.naoVieram.length) return { nada: true, para }
      const r = await contas.assistente.escrever(falta, conversas.ehMinha(f.contato) ? [] : envio.recentes(f.contato))
      // Mesmo contato com varias pessoas: diz de quem sao. O nome entra aqui, nunca vai para a IA.
      if (extracao.fichasDe(f.contato) > 1) r.texto = `Sobre os documentos de ${f.titulo}:\n${r.texto}`
      return { ...r, para, ...envio.situacao(f.contato) }
    },
    // O destino vem da ficha, nunca da tela.
    '/motorista/enviar': async (c, { extracao, envio }) => envio.mandar(extracao.ficha(c.versao, c.indice).contato, c.texto),
    '/auto/config': (c, { robo }) => { robo.configurar(c); return robo.situacao() },
    '/auto/contato': (c, { robo }) => { for (const x of [c.contato ?? []].flat().slice(0, 500)) robo.acao(String(x), c.acao); return robo.situacao() },
    '/conversa/lida': (c, { conversas }) => { conversas.marcarLida(String(c.contato)); return {} },
    // A equipe escreveu pela tela: o assistente para neste contato antes de a mensagem sair.
    '/conversa/enviar': async (c, { conversas, envio, robo }) => { const x = String(c.contato); robo.equipeEscreveu(x); await envio.mandar(x, c.texto, { chat: true }); conversas.marcarLida(x); return {} },
    '/testar': async (_, { whatsapp }) => ({ ok: await whatsapp.testar() }),
    '/reconectar': async (_, { whatsapp }) => { await whatsapp.reconectar(); return {} },
    '/assumir': async (_, ctx) => { await contas.assumirAntiga(ctx); return {} },
    // tudo=false: so o que foi extraido. Contatos e conversas ficam, porque so voltam lendo o QR de novo.
    '/apagar': (c, { conversas, armazem, extracao, copia }) => {
      const r = { extracoes: extracao.historico.listar().length, documentos: armazem.documentos.length }
      extracao.apagarTudo(); copia.apagarTudo(); armazem.apagarTudo()
      if (c.tudo) conversas.apagarTudo(); else conversas.compactar()
      return r
    }
  }
  const biscoito = (res, sid) => res.setHeader('Set-Cookie', `${BISCOITO}=${sid}; Path=/; HttpOnly; SameSite=Strict${endereco ? '; Secure' : ''}${sid ? '' : '; Max-Age=0'}`)
  const srv = createServer(async (req, res) => {
    const json = (dados, codigo = 200) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(dados)) }
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Referrer-Policy', 'no-referrer')
      if (req.url === '/vivo') return json({ ok: true }) // para o servidor saber que o programa esta de pe
      if (endereco) res.setHeader('Strict-Transport-Security', 'max-age=31536000')
      if (!hosts().includes(req.headers.host)) return json({ erro: 'endereço recusado' }, 403) // outro site apontando para ca
      const { pathname, searchParams: q } = new URL(req.url, 'http://x')
      const sid = (req.headers.cookie ?? '').match(/(?:^|;\s*)recebedor_sessao=([0-9a-f]{64})(?:;|$)/)?.[1]
      if (req.method === 'GET') {
        if (pathname === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'" })
          return res.end(HTML)
        }
        const s = await contas.sessao(sid, pathname !== '/estado')
        if (!s) return json({ erro: 'Entre com a sua conta do Portal.', entrar: true, teste }, 401)
        const { conversas, armazem, extracao, estado } = s.ctx
        if (pathname === '/estado') {
          contas.visto(s.ctx)
          return json({
            fase: estado.fase, erro: estado.erro, conta: estado.conta, progresso: estado.historico ?? null, aviso: estado.avisos.at(-1)?.texto ?? '',
            qr: estado.qr ? await QRCode.toDataURL(estado.qr, { width: 280, margin: 2 }) : null, ...conversas.resumo(),
            temHistorico: !!conversas.info('historico'), portal: s.portal.usuario, teste, antiga: contas.temAntiga() && estado.fase !== 'CONECTADO' && !conversas.resumo().contatos, extracao: { rodando: extracao.rodando, total: extracao.total, feitos: extracao.feitos }, leitura: contas.andamento(s.ctx), erroLeitura: extracao.erroLeitura, adiantados: extracao.leitura ? null : extracao.adiantados(), saude: s.ctx.sinais.resumo(estado, contas.versoes, Date.now(), armazem.situacao(), contas.assistente.situacao()), atual: extracao.atual, auto: s.ctx.robo.resumo(), novas: conversas.abertas().reduce((n, c) => n + c.novas, 0)
          })
        }
        if (pathname === '/contatos') return json(conversas.contatos())
        if (pathname === '/itens') return json(extracao.itens.map(({ lido, ...i }) => i))
        if (pathname === '/historico') return json(extracao.historico.listar())
        if (pathname === '/conversas') return json(conversas.abertas())
        if (pathname === '/conversa') { const c = q.get('contato') ?? ''; return json({ mensagens: conversas.conversa(c, { depois: Number(q.get('depois')) || 0, antes: Number(q.get('antes')) || 0 }), auto: s.ctx.robo.de(c) ?? null, ouvidos: conversas.ouvidos(c) }) }
        // Foto, PDF ou audio da conversa: do disco se ja foi extraido; senao, baixa do WhatsApp so para mostrar, sem guardar.
        if (pathname === '/midia') {
          const m = conversas.mensagem(q.get('contato') ?? '', q.get('id') ?? ''); if (!m?.bruto) return json({ erro: 'não encontrado' }, 404)
          if (m.tamanho > LIMITE_BYTES) return json({ erro: 'Arquivo maior que 10 MB: abra no celular.' }, 413)
          const guardado = m.tipo !== 'audio' && armazem.deMensagem(m.contato, m.quando), b = guardado ? await armazem.conteudo(guardado) : await s.ctx.whatsapp.baixar(conversas.original(m)), t = m.tipo === 'audio' ? { ext: 'ogg', mime: 'audio/ogg' } : tipoDoConteudo(b)
          if (!t) return json({ erro: 'Este tipo de arquivo não abre aqui.' }, 415)
          res.setHeader('Cache-Control', 'private, max-age=3600')
          res.writeHead(200, { 'Content-Type': t.mime, 'Content-Length': b.length, 'Content-Disposition': `${t.ext === 'docx' ? 'attachment' : 'inline'}; filename="arquivo.${t.ext}"` }); return res.end(b)
        }
        if (pathname === '/auto') return json(s.ctx.robo.situacao())
        if (pathname === '/copia') return json(s.ctx.copia.situacao())
        if (pathname === '/campos') return json({ campos: CAMPOS, obrigatorios: OBRIGATORIOS })
        const d = armazem.obter(pathname.match(/^\/arquivo\/([0-9a-f-]{36})$/)?.[1])
        if (!d) return json({ erro: 'não encontrado' }, 404)
        const conteudo = await armazem.conteudo(d)
        res.writeHead(200, { 'Content-Type': d.mime, 'Content-Disposition': `${d.ext === 'docx' ? 'attachment' : 'inline'}; filename="${d.id}.${d.ext}"` })
        return res.end(conteudo)
      }
      if (req.method !== 'POST' || (!['/planilha', '/entrar', '/sair'].includes(pathname) && !Object.hasOwn(acoes, pathname))) return json({ erro: 'não encontrado' }, 404)
      if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return json({ erro: 'formato' }, 415)
      const o = req.headers.origin
      if (o && !hosts().some(h => o === `${endereco ? 'https' : 'http'}://${h}`)) return json({ erro: 'origem' }, 403)
      const partes = []; let n = 0
      for await (const p of req) { partes.push(p); if ((n += p.length) > 1e6) return json({ erro: 'grande demais' }, 413) }
      const corpo = JSON.parse(Buffer.concat(partes).toString() || '{}')
      if (pathname === '/entrar') {
        // Atras do proxy, o ultimo da lista e quem o proxy viu; os anteriores qualquer um inventa.
        const ip = (endereco && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress, email = String(corpo.email ?? ''), chaves = [`ip ${ip}`, `email ${email.trim().toLowerCase()}`]
        freio.conferir(chaves); freio.errou(chaves) // conta antes: varias ao mesmo tempo nao furam o limite
        const novo = await contas.entrar(email, String(corpo.senha ?? ''))
        freio.acertou(chaves)
        if (sid) await contas.sair(sid)
        biscoito(res, novo)
        return json({})
      }
      if (pathname === '/sair') { await contas.sair(sid); biscoito(res, ''); return json({}) }
      const s = await contas.sessao(sid)
      if (!s) return json({ erro: 'Entre com a sua conta do Portal.', entrar: true, teste }, 401)
      if (pathname === '/planilha') {
        res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
        return res.end(gerarXlsx(['Etapa', 'Campo', 'Valor'], (corpo.linhas ?? []).map(l => l.slice(0, 3).map(String))))
      }
      json(await acoes[pathname](corpo, s.ctx, s.portal))
    } catch (e) { if (!res.headersSent) json({ erro: e.message }, e.codigo ?? 400); else res.destroy() }
  })
  return srv
}
