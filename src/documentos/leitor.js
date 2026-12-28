// Le o texto de foto, PDF e Word neste computador (Tesseract). Nada e enviado para fora.
// Devolve paginas; cada pagina e uma lista de leituras do mesmo conteudo, da melhor para a reserva.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { unzipSync } from 'fflate'
import sharp from 'sharp'
import { createWorker } from 'tesseract.js'
import { extractImages, extractText, getDocumentProxy } from 'unpdf'
import { faltaLer } from './leitura-campos.js'
import { ehManual, palavrasTipicas } from './tipos.js'

const MAX_PAGINAS = 10,
  MAX_ABERTO = 40 * 1024 * 1024
sharp.concurrency(1) // um nucleo so
let motores = [],
  lendo = 0,
  folga
const criar = () =>
  createWorker('por', 1, {
    langPath: join(
      dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/por/package.json')),
      '4.0.0_best_int'
    ),
    gzip: true,
    cacheMethod: 'none'
  })
// Cada leitura pega um motor livre e devolve. So existem tantos motores quantas leituras ao mesmo tempo.
async function comMotor(f) {
  const m = motores.pop() ?? (await criar())
  try {
    return await f(m)
  } finally {
    motores.push(m)
  }
}
const MAX_ZOOM = 3.2 // foto pequena esticada demais so fica mais lenta
async function reconhecer(imagem, giro, lado) {
  const { width, height } = await imagem.metadata()
  lado = Math.round(Math.min(lado, Math.max(width, height) * MAX_ZOOM))
  const b = await imagem
    .clone()
    .rotate(giro)
    .resize({ width: lado, height: lado, fit: 'inside' })
    .png({ compressionLevel: 1 })
    .toBuffer()
  const { text, confidence, blocks } = (await comMotor(m => m.recognize(b, {}, { text: true, blocks: true }))).data
  return { texto: text.trim(), confianca: confidence, blocks, b }
}
// Numero do espelho da CNH: dez digitos na vertical, na margem esquerda.
async function lerEspelho(imagem, giro) {
  const { data, info } = await imagem.clone().rotate(giro).png().toBuffer({ resolveWithObject: true })
  const faixa = await sharp(data)
    .extract({ left: 0, top: 0, width: Math.round(info.width * 0.16), height: info.height })
    .png()
    .toBuffer()
  return /(?<!\d)\d{10}(?!\d)/.exec((await reconhecer(sharp(faixa), 90, 1600)).texto)?.[0]
}
// Sombra e luz desigual: divide a foto pelo fundo dela borrado. O papel fica branco e a letra continua escura.
async function semSombra(png) {
  const { width, height } = await sharp(png).metadata()
  const fundo = await sharp(
    await sharp(png)
      .resize({ width: Math.max(8, Math.round(width / 16)) })
      .median(5)
      .blur(12)
      .png()
      .toBuffer()
  )
    .resize(width, height, { fit: 'fill' })
    .negate()
    .png()
    .toBuffer()
  return sharp(png)
    .composite([{ input: fundo, blend: 'colour-dodge' }])
    .grayscale()
    .png({ compressionLevel: 1 })
    .toBuffer()
}
// Onde esta o texto na foto, em fracoes da imagem. Serve para dar zoom so no documento.
async function areaDoTexto({ blocks, b }) {
  const { width, height } = await sharp(b).metadata()
  const p = (blocks ?? [])
    .flatMap(x => x.paragraphs)
    .flatMap(x => x.lines)
    .flatMap(x => x.words)
    .filter(w => w.confidence > 45 && /[A-Za-z0-9]{3}/.test(w.text))
    .map(w => w.bbox)
  if (p.length < 6) return null
  const q = (l, f) => l.sort((x, y) => x - y)[Math.round((l.length - 1) * f)]
  const x0 =
      q(
        p.map(r => r.x0),
        0.03
      ) /
        width -
      0.06,
    x1 =
      q(
        p.map(r => r.x1),
        0.97
      ) /
        width +
      0.06,
    y0 =
      q(
        p.map(r => r.y0),
        0.03
      ) /
        height -
      0.08,
    y1 =
      q(
        p.map(r => r.y1),
        0.97
      ) /
        height +
      0.08
  return { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(1, x1), y1: Math.min(1, y1) }
}
// Faltou dado: tira a sombra, da zoom no documento e, se ainda faltar, le de perto em tres faixas.
async function reforcar(imagem, giro, melhor, leituras) {
  const cheia = await imagem.clone().rotate(giro).png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true }),
    { width: W, height: H } = cheia.info
  const a = (await areaDoTexto(melhor).catch(() => null)) ?? { x0: 0, y0: 0, x1: 1, y1: 1 }
  const w = Math.round((a.x1 - a.x0) * W),
    h = Math.round((a.y1 - a.y0) * H)
  const perto = await semSombra(
    w > 200 && h > 150
      ? await sharp(cheia.data)
          .extract({
            left: Math.floor(a.x0 * W),
            top: Math.floor(a.y0 * H),
            width: Math.min(w, W - Math.floor(a.x0 * W)),
            height: Math.min(h, H - Math.floor(a.y0 * H))
          })
          .png({ compressionLevel: 1 })
          .toBuffer()
      : cheia.data
  )
  const zoom = await reconhecer(sharp(perto), 0, 3000)
  if (zoom.texto) leituras.push(zoom.texto)
  if (!faltaLer(leituras) || !/[A-Za-z]{4}/.test(leituras.join(' '))) return
  const m = await sharp(perto).metadata(),
    faixa = Math.round(m.height * 0.42),
    textos = []
  for (const f of [0, 0.29, 0.58]) {
    const top = Math.min(Math.round(m.height * f), m.height - faixa)
    if (faixa < 80) break
    textos.push(
      (
        await reconhecer(
          sharp(
            await sharp(perto)
              .extract({ left: 0, top, width: m.width, height: faixa })
              .png({ compressionLevel: 1 })
              .toBuffer()
          ),
          0,
          Math.min(3600, Math.max(2600, (m.width * 1.5) | 0))
        )
      ).texto
    )
  }
  if (textos.join('').trim()) leituras.push(textos.join('\n'))
}
async function lerImagem(entrada, opcoes) {
  const base = sharp(entrada, { limitInputPixels: 60e6, ...opcoes }).rotate() // giro que a camera gravou
  const { data, info } = await base
    .flatten({ background: '#fff' })
    .grayscale()
    .normalise()
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true })
  let imagem = sharp(data)
  const pe = info.height > info.width
  // Duas ampliacoes: letra miuda (placa, chassi) as vezes so sai certa em uma delas.
  let giro = 0,
    leitura = await reconhecer(imagem, 0, pe ? 3400 : 2600)
  if (leitura.confianca < 55) {
    // pode estar deitada ou de ponta-cabeca
    // Imagem limpa com pouco texto: o realce de contraste vira ruido em cima das letras. Tenta sem ele antes de girar.
    const crua = sharp(
      await sharp(entrada, { limitInputPixels: 60e6, ...opcoes })
        .rotate()
        .flatten({ background: '#fff' })
        .grayscale()
        .png()
        .toBuffer()
    )
    const semRealce = await reconhecer(crua, 0, 1800)
    if (semRealce.confianca > leitura.confianca + 8) {
      imagem = crua
      leitura = semRealce
    }
    // So procura outro lado se em pe nao aparece palavra de documento. A busca e em tamanho pequeno; a leitura boa vem depois.
    if (leitura.confianca < 55 && palavrasTipicas(leitura.texto) < 3) {
      const nota = l => l.confianca + 12 * palavrasTipicas(l.texto),
        limpa = sharp(await semSombra(await crua.png({ compressionLevel: 1 }).toBuffer()))
      let melhor = nota(leitura) + 8
      for (const g of [90, 270, 180]) {
        const l = await reconhecer(limpa, g, 1500)
        if (nota(l) > Math.max(40, melhor)) {
          melhor = nota(l)
          giro = g
          if (palavrasTipicas(l.texto) >= 4 || l.confianca > 80) break
        }
      }
    }
    if (giro) leitura = await reconhecer(imagem, giro, 3000)
  }
  // A segunda tem de ser em outro tamanho: duas leituras iguais pareceriam uma confirmacao.
  const maior = Math.max(info.width, info.height) * MAX_ZOOM,
    segunda = await reconhecer(imagem, giro, Math.min(pe ? 2400 : 1800, maior * 0.72)),
    leituras = [leitura.texto, segunda.texto]
  if (palavrasTipicas(leituras.join(' ')) && faltaLer(leituras))
    await reforcar(imagem, giro, leitura.confianca >= segunda.confianca ? leitura : segunda, leituras)
  const espelho = /HABILITA[CÇ]|OBSERVA[CÇ][OÕ]ES/i.test(leituras.join()) && (await lerEspelho(imagem, giro))
  return espelho ? [`${leituras[0]}\nESPELHO ${espelho}`, ...leituras.slice(1)] : leituras
}
async function lerPdf(conteudo) {
  const pdf = await getDocumentProxy(new Uint8Array(conteudo))
  try {
    const { text } = await extractText(pdf, { mergePages: false }),
      paginas = []
    if (ehManual(text.join('\n'))) return [[text.join('\n').trim()]] // instrucoes: nao ha o que ler nas telas
    for (let p = 1; p <= Math.min(pdf.numPages, MAX_PAGINAS); p++) {
      const digital = text[p - 1]?.trim() ?? '',
        leituras = digital ? [digital] : []
      // Pouco texto, ou texto curto sem nenhuma data nem CPF/CNPJ (CNH digital: os dados estao so na imagem).
      const semDados =
        digital.length < 1500 &&
        !/\d{2}\/\d{2}\/\d{4}|\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/.test(digital)
      if (digital.length < 250 || semDados)
        for (const i of await extractImages(pdf, p)) {
          if (i.width > 300 && i.height > 180)
            leituras.push(
              ...(await lerImagem(Buffer.from(i.data.buffer, i.data.byteOffset, i.data.byteLength), {
                raw: { width: i.width, height: i.height, channels: i.channels }
              }))
            )
        }
      if (leituras.length) paginas.push(leituras)
    }
    return paginas
  } finally {
    await pdf.destroy?.()
  }
}
async function lerDocx(conteudo) {
  let aberto = 0
  const z = unzipSync(new Uint8Array(conteudo), {
    filter: f =>
      (f.name === 'word/document.xml' || /^word\/media\/.+\.(png|jpe?g)$/i.test(f.name)) &&
      (aberto += f.originalSize) < MAX_ABERTO
  })
  const texto = new TextDecoder()
    .decode(z['word/document.xml'] ?? new Uint8Array())
    .replace(/<\/w:p>|<w:br[^>]*>/g, '\n')
    .replace(/<w:tab\/>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
  if (texto.length > 250) return [[texto]]
  const paginas = texto ? [[texto]] : []
  for (const [n, b] of Object.entries(z))
    if (n.startsWith('word/media/') && paginas.length < MAX_PAGINAS) paginas.push(await lerImagem(Buffer.from(b)))
  return paginas
}
// O leitor ocupa uns 400 MB: depois de dois minutos parado, devolve a memoria.
async function descansar() {
  if (lendo) return
  const parados = motores
  motores = []
  for (const m of parados) await m.terminate().catch(() => {})
}
export async function lerDocumento(conteudo, ext) {
  lendo++
  clearTimeout(folga)
  try {
    return await ler(conteudo, ext)
  } finally {
    if (!--lendo) {
      folga = setTimeout(descansar, 120_000)
      folga.unref()
    }
  }
}
async function ler(conteudo, ext) {
  const paginas =
    ext === 'pdf' ? await lerPdf(conteudo) : ext === 'docx' ? await lerDocx(conteudo) : [await lerImagem(conteudo)]
  return paginas.map(p => p.filter(Boolean)).filter(p => p.length)
}
