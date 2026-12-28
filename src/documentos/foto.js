// Por que a foto nao deu leitura: borrada, escura ou pequena. So afirma quando e bem claro; na duvida, null.
import sharp from 'sharp'

const BORRADA = 0.2,
  ESCURA = 40,
  PEQUENA = 700,
  BLOCO = 40
export async function problemaDaFoto(conteudo) {
  const { width = 0, height = 0 } = await sharp(conteudo, { limitInputPixels: 60e6 }).metadata()
  const {
    data: d,
    info: { width: w, height: h }
  } = await sharp(conteudo, { limitInputPixels: 60e6 })
    .rotate()
    .flatten({ background: '#fff' })
    .grayscale()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })
  let soma = 0
  for (const v of d) soma += v
  if (soma / d.length < ESCURA) return 'escura'
  // Borda das letras em cada pedaco com contraste: letra nitida muda de tom de um ponto para o outro; borrada, aos poucos.
  const notas = []
  for (let y = 1; y + BLOCO < h; y += BLOCO)
    for (let x = 1; x + BLOCO < w; x += BLOCO) {
      let s = 0,
        s2 = 0,
        l2 = 0
      for (let j = y; j < y + BLOCO; j++)
        for (let p = j * w + x, f = p + BLOCO; p < f; p++) {
          const v = d[p],
            l = 4 * v - d[p - 1] - d[p + 1] - d[p - w] - d[p + w]
          s += v
          s2 += v * v
          l2 += l * l
        }
      const n = BLOCO * BLOCO,
        contraste = s2 / n - (s / n) ** 2
      if (contraste > 60) notas.push(l2 / n / contraste)
    }
  if (notas.length >= 12 && notas.sort((a, b) => a - b)[Math.floor(notas.length * 0.7)] < BORRADA) return 'borrada'
  return Math.max(width, height) < PEQUENA ? 'pequena' : null
}
