// Numeros, datas e placas: acha no texto, confere o digito verificador e formata. Nao depende de mais nada.
export const digitos = s => String(s).replace(/\D/g, '')
export function cpfValido(s) {
  const d = digitos(s)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const dv = n => {
    let t = 0
    for (let i = 0; i < n; i++) t += d[i] * (n + 1 - i)
    return ((t * 10) % 11) % 10
  }
  return dv(9) === +d[9] && dv(10) === +d[10]
}
export function dataValida(s) {
  const m = /\b(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})\b/.exec(s)
  if (!m) return null
  const [d, mes, a] = [+m[1], +m[2], +m[3]],
    x = new Date(a, mes - 1, d)
  return a >= 1900 && a <= 2100 && x.getMonth() === mes - 1 && x.getDate() === d
    ? `${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${a}`
    : null
}
export const semAcento = s =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
export const dig = s => String(s).replace(/\D/g, '')
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')
export const UF = `(?:${UFS.join('|')})`
const soma = (d, pesos) => pesos.reduce((t, p, i) => t + d[i] * p, 0)
export function cnpjValido(s) {
  const d = dig(s)
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const dv = p => {
      const r = soma(d, p) % 11
      return r < 2 ? 0 : 11 - r
    },
    b = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  return dv(b) === +d[12] && dv([6, ...b]) === +d[13]
}
export function pisValido(s) {
  const d = dig(s)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const r = 11 - (soma(d, [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) % 11)
  return (r > 9 ? 0 : r) === +d[10]
}
export function renavamValido(s) {
  const d = dig(s).padStart(11, '0')
  if (d.length !== 11 || /^0+$/.test(d)) return false
  return ((soma(d, [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) * 10) % 11) % 10 === +d[10]
}
export function cnhValida(s) {
  const d = dig(s)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  let desc = 0,
    a = soma(d, [9, 8, 7, 6, 5, 4, 3, 2, 1]) % 11
  if (a >= 10) {
    a = 0
    desc = 2
  }
  let b = soma(d, [1, 2, 3, 4, 5, 6, 7, 8, 9]) % 11
  b = b >= 10 ? 0 : b - desc
  if (b < 0) b += 11
  return a === +d[9] && b === +d[10]
}
export const fCpf = s => dig(s).replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, '$1.$2.$3-$4')
export const fCnpj = s => dig(s).replace(/(\d\d)(\d{3})(\d{3})(\d{4})(\d\d)/, '$1.$2.$3/$4-$5')
export const unicos = a => [...new Set(a)]
export const cpfs = t =>
  unicos(
    [...t.matchAll(/(?<![\d.])\d{3}\s?[.,]?\s?\d{3}\s?[.,]?\s?\d{3}\s?[-./]?\s?\d{2}(?!\d)/g)]
      .map(m => dig(m[0]))
      .filter(cpfValido)
  )
export const cnpjs = t =>
  unicos(
    [...t.matchAll(/(?<!\d)\d{2}\s?[.,]?\s?\d{3}\s?[.,]?\s?\d{3}\s?\/?\s?\d{4}\s?-?\s?\d{2}(?!\d)/g)]
      .map(m => dig(m[0]))
      .filter(cnpjValido)
  )
export const onze = t => unicos([...t.matchAll(/(?<!\d)\d{11}(?!\d)/g)].map(m => m[0]))
export const datas = t =>
  unicos([...t.matchAll(/(?<!\d)\d{2}[/.-]\d{2}[/.-]\d{4}(?!\d)/g)].map(m => dataValida(m[0])).filter(Boolean))
export const valorData = s => +s.split('/').reverse().join('')
export const placas = t =>
  unicos([...t.matchAll(/(?<![A-Z0-9])([A-Z]{3})[- ]?(\d[A-Z0-9]\d{2})(?![A-Z0-9])/g)].map(m => m[1] + m[2]))
export const hojeNumero = () =>
  +new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10).replace(/-/g, '')
export const linhasDe = t =>
  semAcento(t)
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
