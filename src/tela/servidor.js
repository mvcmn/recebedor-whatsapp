// Tela local, ou em servidor atras de um proxy com HTTPS (endereco). Cada conta de admin do Portal so enxerga o proprio WhatsApp.
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import QRCode from 'qrcode'
import { LIMITE_BYTES, tipoDoConteudo } from '../armazenamento/armazem.js'
import { Freio } from '../contas/acesso.js'
import { CAMPOS, OBRIGATORIOS } from '../portal/campos.js'
import { gerarXlsx } from '../portal/planilha.js'
import { criarRotas } from './rotas.js'

// Os arquivos da tela ficam na memoria desde a partida: so sai o que esta nesta lista.
const PUBLICO = new URL('./publico/', import.meta.url)
const TIPOS = { html: 'text/html', css: 'text/css', js: 'text/javascript' }
const ARQUIVOS = new Map(
  readdirSync(PUBLICO, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile())
    .map(f => {
      const caminho = `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^.*\/publico\/+/, '')
      return [
        caminho === 'index.html' ? '/' : `/${caminho}`,
        { corpo: readFileSync(new URL(caminho, PUBLICO)), tipo: `${TIPOS[caminho.split('.').at(-1)]}; charset=utf-8` }
      ]
    })
)
const REGRAS =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'"
const BISCOITO = 'recebedor_sessao'
export function criarPainel({ contas, porta, endereco = null, teste = false }) {
  const freio = new Freio()
  const hosts = () => {
    const p = srv.address()?.port ?? porta
    return endereco ? [endereco] : [`127.0.0.1:${p}`, `localhost:${p}`]
  }
  const acoes = criarRotas(contas)
  const biscoito = (res, sid) =>
    res.setHeader(
      'Set-Cookie',
      `${BISCOITO}=${sid}; Path=/; HttpOnly; SameSite=Strict${endereco ? '; Secure' : ''}${sid ? '' : '; Max-Age=0'}`
    )
  const srv = createServer(async (req, res) => {
    const json = (dados, codigo = 200) => {
      res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(dados))
    }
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
        const pagina = ARQUIVOS.get(pathname)
        if (pagina) {
          res.writeHead(200, { 'Content-Type': pagina.tipo, 'Content-Security-Policy': REGRAS })
          return res.end(pagina.corpo)
        }
        const s = await contas.sessao(sid, pathname !== '/estado')
        if (!s) return json({ erro: 'Entre com a sua conta do Portal.', entrar: true, teste }, 401)
        const { conversas, armazem, extracao, estado } = s.ctx
        if (pathname === '/estado') {
          contas.visto(s.ctx)
          return json({
            fase: estado.fase,
            erro: estado.erro,
            conta: estado.conta,
            progresso: estado.historico ?? null,
            aviso: estado.avisos.at(-1)?.texto ?? '',
            qr: estado.qr ? await QRCode.toDataURL(estado.qr, { width: 280, margin: 2 }) : null,
            ...conversas.resumo(),
            temHistorico: !!conversas.info('historico'),
            portal: s.portal.usuario,
            teste,
            antiga: contas.temAntiga() && estado.fase !== 'CONECTADO' && !conversas.resumo().contatos,
            extracao: { rodando: extracao.rodando, total: extracao.total, feitos: extracao.feitos },
            leitura: contas.andamento(s.ctx),
            erroLeitura: extracao.erroLeitura,
            adiantados: extracao.leitura ? null : extracao.adiantados(),
            saude: s.ctx.sinais.resumo(
              estado,
              contas.versoes,
              Date.now(),
              armazem.situacao(),
              contas.assistente.situacao()
            ),
            atual: extracao.atual,
            auto: s.ctx.robo.resumo(),
            novas: conversas.abertas().reduce((n, c) => n + c.novas, 0)
          })
        }
        if (pathname === '/contatos') return json(conversas.contatos())
        if (pathname === '/itens') return json(extracao.itens.map(({ lido, ...i }) => i))
        if (pathname === '/historico') return json(extracao.historico.listar())
        if (pathname === '/conversas') return json(conversas.abertas())
        if (pathname === '/conversa') {
          const c = q.get('contato') ?? ''
          return json({
            mensagens: conversas.conversa(c, {
              depois: Number(q.get('depois')) || 0,
              antes: Number(q.get('antes')) || 0
            }),
            auto: s.ctx.robo.de(c) ?? null,
            ouvidos: conversas.ouvidos(c)
          })
        }
        // Foto, PDF ou audio da conversa: do disco se ja foi extraido; senao, baixa do WhatsApp so para mostrar, sem guardar.
        if (pathname === '/midia') {
          const m = conversas.mensagem(q.get('contato') ?? '', q.get('id') ?? '')
          if (!m?.bruto) return json({ erro: 'não encontrado' }, 404)
          if (m.tamanho > LIMITE_BYTES) return json({ erro: 'Arquivo maior que 10 MB: abra no celular.' }, 413)
          const guardado = m.tipo !== 'audio' && armazem.deMensagem(m.contato, m.quando),
            b = guardado ? await armazem.conteudo(guardado) : await s.ctx.whatsapp.baixar(conversas.original(m)),
            t = m.tipo === 'audio' ? { ext: 'ogg', mime: 'audio/ogg' } : tipoDoConteudo(b)
          if (!t) return json({ erro: 'Este tipo de arquivo não abre aqui.' }, 415)
          res.setHeader('Cache-Control', 'private, max-age=3600')
          res.writeHead(200, {
            'Content-Type': t.mime,
            'Content-Length': b.length,
            'Content-Disposition': `${t.ext === 'docx' ? 'attachment' : 'inline'}; filename="arquivo.${t.ext}"`
          })
          return res.end(b)
        }
        if (pathname === '/auto') return json(s.ctx.robo.situacao())
        if (pathname === '/copia') return json(s.ctx.copia.situacao())
        if (pathname === '/campos') return json({ campos: CAMPOS, obrigatorios: OBRIGATORIOS })
        const d = armazem.obter(pathname.match(/^\/arquivo\/([0-9a-f-]{36})$/)?.[1])
        if (!d) return json({ erro: 'não encontrado' }, 404)
        const conteudo = await armazem.conteudo(d)
        res.writeHead(200, {
          'Content-Type': d.mime,
          'Content-Disposition': `${d.ext === 'docx' ? 'attachment' : 'inline'}; filename="${d.id}.${d.ext}"`
        })
        return res.end(conteudo)
      }
      if (
        req.method !== 'POST' ||
        (!['/planilha', '/entrar', '/sair'].includes(pathname) && !Object.hasOwn(acoes, pathname))
      )
        return json({ erro: 'não encontrado' }, 404)
      if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return json({ erro: 'formato' }, 415)
      const o = req.headers.origin
      if (o && !hosts().some(h => o === `${endereco ? 'https' : 'http'}://${h}`)) return json({ erro: 'origem' }, 403)
      const partes = []
      let n = 0
      for await (const p of req) {
        partes.push(p)
        if ((n += p.length) > 1e6) return json({ erro: 'grande demais' }, 413)
      }
      const corpo = JSON.parse(Buffer.concat(partes).toString() || '{}')
      if (pathname === '/entrar') {
        // Atras do proxy, o ultimo da lista e quem o proxy viu; os anteriores qualquer um inventa.
        const ip = (endereco && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress,
          email = String(corpo.email ?? ''),
          chaves = [`ip ${ip}`, `email ${email.trim().toLowerCase()}`]
        freio.conferir(chaves)
        freio.errou(chaves) // conta antes: varias ao mesmo tempo nao furam o limite
        const novo = await contas.entrar(email, String(corpo.senha ?? ''))
        freio.acertou(chaves)
        if (sid) await contas.sair(sid)
        biscoito(res, novo)
        return json({})
      }
      if (pathname === '/sair') {
        await contas.sair(sid)
        biscoito(res, '')
        return json({})
      }
      const s = await contas.sessao(sid)
      if (!s) return json({ erro: 'Entre com a sua conta do Portal.', entrar: true, teste }, 401)
      if (pathname === '/planilha') {
        res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
        return res.end(
          gerarXlsx(
            ['Etapa', 'Campo', 'Valor'],
            (corpo.linhas ?? []).map(l => l.slice(0, 3).map(String))
          )
        )
      }
      json(await acoes[pathname](corpo, s.ctx, s.portal))
    } catch (e) {
      if (!res.headersSent) json({ erro: e.message }, e.codigo ?? 400)
      else res.destroy()
    }
  })
  return srv
}
