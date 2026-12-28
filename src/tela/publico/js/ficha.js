// Conferencia: separar os documentos por pessoa, ver a foto ao lado e corrigir os campos.
function mostrarFichas() {
  $('#s4').hidden = !H.fichas
  $('#fichas').replaceChildren()
  if (!H.fichas) return
  const por = Map.groupBy(H.fichas, f => f.contato)
  for (const [c, fs] of por) {
    if (fs.some(f => f.documentos.length)) $('#fichas').append(separacao(c, fs))
    $('#fichas').append(...fs.map(f => fichaMotorista(f, H.fichas.indexOf(f), H.fichas.length)))
  }
}
// Tira um documento da extracao. O que foi digitado ou conferido continua.
const apagarDoc = (contato, d) =>
  tentar(async () => {
    if (
      !(await perguntar(
        `Apagar "${d.origem}" desta extração? Os dados que vieram só dele saem da ficha. O que você digitou continua. Não apaga nada no WhatsApp.`
      ))
    )
      return
    await guardar()
    H = await pedir('/documento/apagar', { contato, versao: H.versao, arquivo: d.arquivo })
    const f = $('#s3').classList.contains('fechada'),
      y = scrollY
    mostrarItens(H.itens)
    $('#s3').dobrar(f)
    mostrarFichas()
    scrollTo(0, y)
  })()
const lixo = (contato, d) => {
  const b = el(
    'button',
    { type: 'button', className: 'mini lixo', title: 'Apagar este documento', onclick: () => apagarDoc(contato, d) },
    ic('lixo')
  )
  b.setAttribute('aria-label', 'Apagar ' + d.origem)
  return b
}
// Quem e dono de cada documento, com opcao de corrigir.
function separacao(contato, fs) {
  const fora = (H.ignorados || []).filter(d => d.contato === contato)
  const varias = fs.length > 1,
    duv = fs.flatMap(f => f.documentos).filter(d => d.incerto).length
  const mover = (de, chave, para) =>
    tentar(async () => {
      const g = fs.map(f => [...f.chaves])
      let ig = fora.map(d => d.chave).filter(k => k !== chave)
      if (de !== 'fora') g[de] = g[de].filter(k => k !== chave)
      if (para === 'nova') g.push([chave])
      else if (para === 'fora') ig.push(chave.split('#')[0])
      else g[para].push(chave)
      if (
        de !== 'fora' &&
        !g[de].length &&
        fs[de].secoes.some(s => s.campos.some(x => x.mexido || x.conferido)) &&
        !(await perguntar(
          `A ficha de ${fs[de].titulo} fica sem documento e some, com o que você digitou ou confirmou nela. Continuar?`
        ))
      )
        return mostrarFichas()
      try {
        await guardar()
        H = await pedir('/separar', { contato, versao: H.versao, grupos: g, ignorados: ig })
      } finally {
        mostrarFichas()
      }
    })()
  return el(
    'div',
    { className: 'g' },
    el(
      'div',
      { className: 'cab' },
      el(
        'h3',
        {},
        ic('pessoa'),
        varias ? `${fs.length} pessoas nos documentos de ${nomeDe(contato)}` : `Documentos de ${nomeDe(contato)}`
      ),
      ...(duv ? [el('span', { className: 'selo duv', textContent: `${duv} para confirmar` })] : [])
    ),
    el('p', {
      className: 'c',
      style: 'margin:8px 0 0',
      textContent: varias
        ? 'Confira se cada documento está na pessoa certa. Se algum estiver errado, troque aqui: as fichas são refeitas.'
        : duv
          ? 'Pode haver documentos de mais de uma pessoa aqui, mas não consegui ler o nome em todos. Abra cada um marcado e, se for de outra pessoa, separe na lista.'
          : 'Parece ser tudo de uma pessoa. Se houver documento de outra, separe aqui.'
    }),
    el(
      'div',
      { className: 'pessoas' },
      ...fs.map((f, i) =>
        el(
          'div',
          { className: 'pessoa' },
          el('b', { textContent: `${i + 1}. ${f.titulo}` }),
          f.enviada ? el('span', { className: 'selo ok', style: 'margin-left:8px', textContent: 'Enviada' }) : '',
          el(
            'ul',
            {},
            ...f.documentos.map(d => {
              const s = el(
                'select',
                { disabled: !!f.enviada, onchange: () => mover(i, d.chave, isNaN(s.value) ? s.value : +s.value) },
                ...fs.map((o, j) =>
                  el('option', {
                    value: j,
                    textContent: `${j + 1}. ${o.titulo}`,
                    selected: j === i,
                    disabled: !!o.enviada
                  })
                ),
                ...(f.documentos.length > 1
                  ? [
                      el('option', { value: 'nova', textContent: 'É de outra pessoa (nova ficha)' }),
                      el('option', { value: 'fora', textContent: 'Não é documento (não usar)' })
                    ]
                  : [])
              )
              s.setAttribute('aria-label', 'De quem é ' + d.origem)
              return el(
                'li',
                {},
                ic(icDoc(d.tipo)),
                el(
                  'div',
                  {},
                  el('b', { textContent: d.tipo }),
                  el('div', { className: 'c', textContent: d.origem }),
                  d.incerto
                    ? el('span', {
                        className: 'selo duv',
                        textContent: varias ? 'Pela ordem de envio: confirme' : 'Não li de quem é: confirme'
                      })
                    : d.por
                      ? el('span', { className: 'c', textContent: 'Separado por: ' + d.por })
                      : ''
                ),
                f.enviada ? '' : lixo(contato, d),
                s
              )
            })
          )
        )
      ),
      ...(fora.length
        ? [
            el(
              'div',
              { className: 'pessoa' },
              el('b', { textContent: 'Fotos não usadas' }),
              el('div', {
                className: 'c',
                textContent:
                  'Não achei documento nelas. Não entram na ficha nem vão para o Portal. Se alguma for documento, escolha de quem é.'
              }),
              el(
                'ul',
                {},
                ...fora.map(d => {
                  const s = el(
                    'select',
                    {
                      onchange: () => s.value !== '' && mover('fora', d.chave, s.value === 'nova' ? 'nova' : +s.value)
                    },
                    el('option', { value: '', textContent: 'Não usar' }),
                    ...fs.map((o, j) =>
                      el('option', { value: j, textContent: `${j + 1}. ${o.titulo}`, disabled: !!o.enviada })
                    ),
                    el('option', { value: 'nova', textContent: 'Outra pessoa (nova ficha)' })
                  )
                  s.setAttribute('aria-label', 'O que fazer com ' + d.origem)
                  return el(
                    'li',
                    {},
                    ic('arquivo'),
                    el(
                      'div',
                      {},
                      el('a', {
                        href: '/arquivo/' + d.arquivo,
                        target: '_blank',
                        rel: 'noopener',
                        textContent: d.origem
                      })
                    ),
                    lixo(contato, d),
                    s
                  )
                })
              )
            )
          ]
        : [])
    )
  )
}
// Guarda o que foi digitado um segundo depois de parar.
let espera,
  sujas = new Set(),
  fila = Promise.resolve()
const guardar = () => {
  clearTimeout(espera)
  const l = [...sujas]
  sujas.clear()
  for (const x of l)
    fila = fila
      .then(() => pedir('/ficha/salvar', { versao: x.versao, indice: x.indice, valores: x.valores() }))
      .then(() => {
        x.selo.textContent = 'Salvo'
      })
      .catch(e => {
        x.selo.textContent = 'Não salvou: ' + e.message
      })
  return fila
}
const sujar = x => {
  sujas.add(x)
  x.selo.textContent = 'Salvando…'
  clearTimeout(espera)
  espera = setTimeout(guardar, 900)
}
addEventListener('visibilitychange', () => {
  if (document.hidden) guardar()
})
// Documento ao lado dos campos, para conferir sem abrir o WhatsApp.
const visor = (docs, apagar) => {
  let atual,
    img,
    zoom = 100,
    giro = 0
  const tela = el('div', { className: 'tela', tabIndex: 0 }),
    abrir = bot('fora', 'Abrir em outra aba', { href: '#', className: 'bt fim', target: '_blank', rel: 'noopener' }),
    abas = el('div', { className: 'abas' })
  const desenhar = () => {
    const de = giro % 180 !== 0,
      c = el('canvas'),
      k = c.getContext('2d'),
      w = img.naturalWidth,
      h = img.naturalHeight
    c.width = de ? h : w
    c.height = de ? w : h
    k.translate(c.width / 2, c.height / 2)
    k.rotate((giro * Math.PI) / 180)
    k.drawImage(img, -w / 2, -h / 2)
    c.style.width = zoom + '%'
    c.setAttribute('role', 'img')
    c.setAttribute('aria-label', atual.origem)
    tela.replaceChildren(c)
  }
  const bt = (n, t, r, f) => {
    const b = el('button', {
      type: 'button',
      onclick: () => {
        f()
      }
    })
    b.append(ic(n), ...(t ? [el('span', { textContent: t })] : []))
    b.setAttribute('aria-label', r)
    b.title = r
    return b
  }
  // Arrastar com o mouse ou o dedo; a roda aproxima no ponto onde o mouse esta.
  const zoomEm = (novo, x, y) => {
    novo = Math.min(600, Math.max(50, novo))
    if (novo === zoom || !img) return
    const r = tela.getBoundingClientRect(),
      px = x - r.left,
      py = y - r.top,
      k = novo / zoom,
      sx = tela.scrollLeft + px,
      sy = tela.scrollTop + py
    zoom = novo
    tela.firstChild.style.width = zoom + '%'
    tela.scrollLeft = sx * k - px
    tela.scrollTop = sy * k - py
  }
  const meio = () => {
    const r = tela.getBoundingClientRect()
    return [r.left + r.width / 2, r.top + r.height / 2]
  }
  let pega = null
  tela.addEventListener(
    'wheel',
    e => {
      if (!img) return
      e.preventDefault()
      zoomEm(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY)
    },
    { passive: false }
  )
  tela.onpointerdown = e => {
    if (!img || e.button) return
    pega = { x: e.clientX, y: e.clientY, l: tela.scrollLeft, t: tela.scrollTop }
    tela.setPointerCapture(e.pointerId)
    tela.classList.add('pegando')
  }
  tela.onpointermove = e => {
    if (pega) {
      tela.scrollLeft = pega.l - (e.clientX - pega.x)
      tela.scrollTop = pega.t - (e.clientY - pega.y)
    }
  }
  tela.onpointerup = tela.onpointercancel = () => {
    pega = null
    tela.classList.remove('pegando')
  }
  tela.ondblclick = e => zoomEm(zoom > 100 ? 100 : 250, e.clientX, e.clientY)
  const deImagem = [
    bt('menos', '', 'Diminuir', () => zoomEm(zoom / 1.4, ...meio())),
    bt('mais', '', 'Aumentar', () => zoomEm(zoom * 1.4, ...meio())),
    bt('girar', 'Girar', 'Girar o documento', () => {
      giro = (giro + 90) % 360
      desenhar()
    })
  ]
  const mini = bot('fechar', 'Minimizar', { className: 'mini' }),
    dobra = f => {
      caixa.parentElement?.classList.toggle('semdoc', f)
      mudar(mini, f ? 'ver' : 'fechar', f ? 'Mostrar documento' : 'Minimizar')
      mini.setAttribute('aria-expanded', String(!f))
    }
  mini.onclick = () => {
    const f = !caixa.parentElement.classList.contains('semdoc')
    lembrar('semdoc', f ? '1' : '')
    dobra(f)
  }
  const caixa = el(
    'aside',
    { className: 'visor' },
    el('div', { className: 'topo' }, el('h3', { style: 'flex:1' }, ic('arquivo'), 'Documento'), mini),
    abas,
    el(
      'div',
      { className: 'barra' },
      ...deImagem,
      ...(apagar
        ? [
            bot('lixo', 'Apagar', {
              className: 'lixo',
              title: 'Apagar este documento da extração',
              onclick: () => apagar(atual)
            })
          ]
        : []),
      abrir
    ),
    el('p', {
      className: 'c',
      style: 'margin:6px 0 0',
      textContent: 'Na foto: arraste para mover, use a roda do mouse para aproximar e clique duas vezes para ampliar.'
    }),
    tela
  )
  const mostrar = d => {
    if (d !== atual) {
      atual = d
      zoom = 100
      giro = 0
      img = null
      const u = '/arquivo/' + d.arquivo + (d.pagina ? '#page=' + d.pagina : '')
      abrir.href = u
      ;[...abas.children].forEach((b, i) => b.setAttribute('aria-pressed', docs[i] === d))
      tela.classList.remove('imagem')
      const falha = () => {
        if (atual === d)
          tela.replaceChildren(el('p', { className: 'erro', textContent: 'Não consegui abrir este documento.' }))
      }
      tela.replaceChildren(el('p', { className: 'c', textContent: 'Abrindo…' }))
      deImagem.forEach(b => (b.hidden = true))
      fetch(u, { method: 'GET' })
        .then(async r => {
          if (!r.ok) throw 0
          const m = r.headers.get('content-type')
          if (!m.startsWith('image/')) {
            r.body?.cancel()
            if (atual !== d) return
            return tela.replaceChildren(
              m === 'application/pdf'
                ? el('iframe', { src: u, title: d.origem })
                : el('p', { textContent: 'Arquivo do Word não abre aqui. Use "Abrir em outra aba" para baixar.' })
            )
          }
          const i = new Image()
          i.onerror = falha
          i.onload = () => {
            if (atual !== d) return
            img = i
            deImagem.forEach(b => (b.hidden = false))
            tela.classList.add('imagem')
            desenhar()
          }
          i.src = u
        })
        .catch(falha)
    }
  }
  abas.append(
    ...docs.map(d =>
      bot(icDoc(d.tipo), d.tipo && d.tipo !== 'Nada legível' ? d.tipo + ' · ' + d.origem : d.origem, {
        onclick: () => mostrar(d)
      })
    )
  )
  mostrar(docs[0])
  // origem do campo: "CNH · foto.jpg", "foto.jpg" ou "mensagem"
  const achar = o => o && docs.find(d => o === d.origem || o.endsWith(' · ' + d.origem))
  return {
    caixa,
    iniciar: () => dobra(lembrar('semdoc') === '1'),
    botao: o => {
      const d = achar(o)
      if (!d) return []
      const b = el('button', {
        type: 'button',
        title: 'Ver o documento: ' + d.origem,
        onclick: () => {
          dobra(false)
          mostrar(d)
          const r = caixa.getBoundingClientRect()
          if (r.top < 0 || r.top > innerHeight / 2) caixa.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      })
      b.append(ic('ver'))
      b.setAttribute('aria-label', 'Ver o documento: ' + d.origem)
      return [b]
    }
  }
}
const icSecao = t => (/^2/.test(t) ? 'caminhao' : /^4/.test(t) ? 'dinheiro' : /^3/.test(t) ? 'pessoa' : 'cartao')
function fichaMotorista(f, indice, total) {
  const v = f.documentos.length ? visor(f.documentos, f.enviada ? null : d => apagarDoc(f.contato, d)) : null,
    campos = f.secoes.map(() => []),
    selo = el('span', { className: 'c' }),
    aviso = el('p', { className: 'erro' })
  aviso.setAttribute('role', 'alert')
  const eu = {
    versao: H.versao,
    indice,
    selo,
    valores: () =>
      campos.map(l => l.map(i => ({ valor: i.value, conferido: !!i.campo.conferido, marcado: !!i.campo.marcado })))
  }
  const andamento = el('span', { className: 'selo' }),
    contar = () => {
      const l = campos.flat().filter(i => i.value.trim()),
        n = l.filter(i => i.dataset.ok === '1').length
      andamento.textContent = `${n} de ${l.length} confirmados`
      andamento.className = 'selo' + (l.length && n === l.length ? ' ok' : '')
    }
  const secoes = f.secoes.map((s, a) =>
    el(
      'fieldset',
      {},
      el('legend', {}, ic(icSecao(s.titulo)), s.titulo),
      el(
        'div',
        { className: 'campos' },
        ...s.campos.map(c => {
          const i = el('input', { value: c.valor })
          campos[a].push(i)
          i.dataset.etapa = s.titulo
          i.dataset.campo = c.nome
          i.setAttribute('aria-label', s.titulo + ': ' + c.nome)
          const b = el(
            'button',
            {
              type: 'button',
              title: 'Copiar',
              onclick: async () => {
                await navigator.clipboard.writeText(i.value)
                b.replaceChildren(ic('certo'))
                setTimeout(() => b.replaceChildren(ic('copiar')), 1200)
              }
            },
            ic('copiar')
          )
          b.setAttribute('aria-label', 'Copiar ' + c.nome)
          const sim = el('button', { type: 'button', className: 'sim' }, ic('certo')),
            nota = el('small', { className: 'nota' }),
            de = el('small', { textContent: c.origem && !c.mexido ? 'de: ' + c.origem : '' }),
            d = el(
              'div',
              {},
              el('span', { textContent: c.nome }),
              el('div', { className: 'cx' }, i, ...(v ? v.botao(c.origem) : []), b, sim),
              nota,
              de
            )
          // Lido sem duvida ou digitado ja vale como confirmado; so o amarelo espera o clique.
          const pintar = () => {
            const cheio = !!i.value.trim(),
              ok = cheio && (c.conferido || !c.conferir)
            i.dataset.ok = ok ? '1' : ''
            i.dataset.estado = ok ? '' : !cheio ? 'manual' : c.conferir ? 'conferir' : ''
            d.className = ok ? 'feito' : !cheio ? '' : 'achou duvida'
            sim.disabled = !cheio
            sim.title = ok ? 'Confirmado. Clique para marcar em dúvida' : 'Confirmar este dado'
            sim.setAttribute('aria-label', sim.title + ': ' + c.nome)
            sim.setAttribute('aria-pressed', String(!!ok))
            nota.textContent = ok
              ? c.leve && !c.conferido
                ? 'Confirmado (leitura com menos certeza)'
                : 'Confirmado'
              : !cheio
                ? 'Preencha à mão'
                : 'Em dúvida: confira com o documento'
            if (c.mexido) de.textContent = ''
            contar()
          }
          const marcar = q => {
            if (!i.value.trim() || i.readOnly) return
            c.conferido = q
            c.marcado = !q
            if (!q) c.conferir = true
            pintar()
            sujar(eu)
          }
          sim.onclick = () => marcar(i.dataset.ok !== '1')
          // Enter confirma e vai para o proximo campo.
          i.onkeydown = e => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            marcar(true)
            const l = campos.flat()
            l[l.indexOf(i) + 1]?.focus()
          }
          i.oninput = () => {
            c.valor = i.value
            c.conferir = c.conferido = c.marcado = c.leve = false
            c.mexido = true
            pintar()
            sujar(eu)
          }
          i.pintar = pintar
          i.marcar = marcar
          i.campo = c
          pintar()
          return d
        })
      )
    )
  )
  const tudo = el('div', {}, ...secoes),
    corpo = v ? el('div', { className: 'comdoc' }, v.caixa, tudo) : tudo
  v?.iniciar()
  const enviar = bot('enviar', 'Enviar ao Portal', { className: 'p' }),
    feito = () => {
      enviar.disabled = true
      mudar(enviar, 'certo', 'Enviada ao Portal')
      x.querySelectorAll('.sim').forEach(b => (b.hidden = true))
      campos.flat().forEach(i => (i.readOnly = true))
      aviso.replaceWith(
        el(
          'div',
          { className: 'aviso' },
          el(
            'p',
            {},
            `Enviada em ${quando(f.enviada.quando)}, com ${f.enviada.documentos} documento(s). Para conferir e aprovar, abra Transportes › Documentos recebidos. `,
            bot('fora', 'Abrir o Portal', {
              href: 'http://127.0.0.1:3000/portal_rh/',
              target: '_blank',
              rel: 'noopener'
            })
          )
        )
      )
    }
  if (E.teste) {
    enviar.disabled = true
    mudar(enviar, 'enviar', 'Envio desligado no teste')
  }
  enviar.onclick = async () => {
    const duv = campos.flat().filter(i => i.dataset.estado === 'conferir').length
    if (
      duv &&
      !(await perguntar(
        `Há ${duv} dado(s) em dúvida, em amarelo, que você ainda não confirmou. Eles vão para o Portal marcados para conferir. Enviar assim mesmo?`
      ))
    )
      return
    enviar.disabled = true
    aviso.textContent = ''
    try {
      await guardar()
      const r = await pedir('/portal/motorista', {
        versao: H.versao,
        indice,
        contato: f.contato,
        avisos: [...f.avisos, ...(f.faltam.length ? ['Ainda não recebi: ' + f.faltam.join(', ') + '.'] : [])],
        documentos: f.documentos,
        secoes: f.secoes.map((s, a) => ({
          titulo: s.titulo,
          campos: Object.fromEntries(campos[a].map(i => [i.dataset.campo, i.value])),
          estado: Object.fromEntries(
            campos[a].filter(i => i.dataset.estado).map(i => [i.dataset.campo, i.dataset.estado])
          )
        }))
      })
      f.enviada = { quando: Date.now(), documentos: r.documentos }
      feito()
      if (r.fora.length) await mostrar('Arquivo Word não vai para o Portal: ' + r.fora.join(', '))
    } catch (x) {
      enviar.disabled = false
      aviso.textContent = x.message
    }
  }
  // Pedir ao motorista: mostra o texto, da para mudar, e so vai com o clique em Enviar.
  const pedido = el('div', { className: 'pedido', hidden: true }),
    pedirFoto = bot('conversa', 'Pedir ao motorista', {
      onclick: tentar(async () => {
        pedirFoto.disabled = true
        mudar(pedirFoto, 'conversa', 'Escrevendo…')
        try {
          await guardar()
          const r = await pedir('/motorista/mensagem', { versao: H.versao, indice })
          if (r.nada) {
            pedido.hidden = true
            return await mostrar('Não falta nada para pedir: a ficha tem os dados principais.')
          }
          const quem = r.para.nome || (r.para.numero ? fone(r.para.numero) : 'este contato'),
            t = el('textarea', { value: r.texto, rows: Math.min(14, r.texto.split('\n').length + 3) }),
            ok = el('p', { className: 'c' })
          t.setAttribute('aria-label', 'Mensagem para o motorista')
          ok.setAttribute('role', 'status')
          const mandar = bot('enviar', 'Enviar pelo WhatsApp', {
            className: 'p',
            onclick: tentar(async () => {
              mandar.disabled = true
              try {
                await pedir('/motorista/enviar', { versao: H.versao, indice, texto: t.value })
                t.readOnly = true
                mudar(mandar, 'certo', 'Enviada')
                ok.textContent = `Enviada para ${quem} às ${new Date().toLocaleTimeString('pt-BR', { timeStyle: 'short' })}. Quando ele responder, faça uma nova extração.`
              } catch (x) {
                mandar.disabled = false
                throw x
              }
            })
          })
          pedido.replaceChildren(
            el('b', { textContent: `Para: ${quem}${r.para.nome && r.para.numero ? ' · ' + fone(r.para.numero) : ''}` }),
            ...(r.vezes
              ? [
                  el('p', {
                    className: 'erro',
                    textContent: `Já enviei ${r.vezes} mensagem(ns) para ele nos últimos 7 dias. A última foi em ${quando(r.ultimo)}.${r.vezes > 1 ? ' Talvez seja melhor ligar.' : ''}`
                  })
                ]
              : []),
            t,
            el('p', {
              className: 'c',
              textContent: `${r.fonte === 'pronto' ? 'Mensagem pronta, sem IA.' : 'Escrita com IA (' + r.fonte + ').'} Confira e mude o que quiser. Só é enviada quando você clicar.`
            }),
            el(
              'div',
              { className: 'barra' },
              mandar,
              bot('fechar', 'Fechar', {
                onclick: () => {
                  pedido.hidden = true
                }
              })
            ),
            ok
          )
          pedido.hidden = false
          t.focus()
        } finally {
          pedirFoto.disabled = false
          mudar(pedirFoto, 'conversa', 'Pedir ao motorista')
        }
      })
    })
  const planilha = bot('baixar', 'Baixar planilha', {
    onclick: tentar(async () => {
      const r = await fetch('/planilha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linhas: campos.flat().map(i => [i.dataset.etapa, i.dataset.campo, i.value]) })
      })
      if (!r.ok) throw Error('Não foi possível gerar a planilha.')
      const a = el('a', { href: URL.createObjectURL(await r.blob()), download: 'ficha-motorista.xlsx' })
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    })
  })
  const mini = bot('fechar', 'Minimizar', { className: 'mini' })
  const x = el(
    'form',
    { className: 'ficha', onsubmit: e => e.preventDefault() },
    el(
      'div',
      { className: 'cab' },
      el('h3', {}, ic('pessoa'), (total > 1 ? `Ficha ${indice + 1} de ${total}: ` : 'Ficha: ') + f.titulo),
      andamento,
      ...(f.enviada ? [el('span', { className: 'selo ok', textContent: 'Enviada' })] : []),
      selo,
      mini
    ),
    ...(f.avisos.length || f.faltam.length
      ? [
          el(
            'div',
            { className: 'aviso' },
            ...f.avisos.map(t => el('p', { textContent: t })),
            ...(f.faltam.length ? [el('p', { textContent: 'Ainda não recebi: ' + f.faltam.join(', ') + '.' })] : [])
          )
        ]
      : []),
    corpo,
    el(
      'details',
      {},
      el('summary', { textContent: 'Texto lido' }),
      el('pre', { textContent: f.textos.map(t => '[' + t.origem + ']\n' + t.texto).join('\n\n') })
    ),
    el('div', { className: 'barra' }, enviar, pedirFoto, planilha),
    pedido,
    aviso
  )
  mini.onclick = () => dobrar(x, mini, !x.classList.contains('fechada'))
  if (f.enviada) feito()
  return x
}
