// Gera o .xlsx minimo que a importacao do Portal le.
const TABELA = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
export function crc32(b) {
  let c = ~0
  for (const x of b) c = TABELA[(c ^ x) & 255] ^ (c >>> 8)
  return ~c >>> 0
}
function zip(arquivos) {
  const corpo = [],
    indice = []
  let pos = 0
  for (const [nome, texto] of arquivos) {
    const n = Buffer.from(nome),
      d = Buffer.from(texto),
      h = Buffer.alloc(26)
    h.writeUInt16LE(20, 0)
    h.writeUInt16LE(0x800, 2)
    h.writeUInt16LE(0x21, 8) // 01/01/1980, sem compressao
    h.writeUInt32LE(crc32(d), 10)
    h.writeUInt32LE(d.length, 14)
    h.writeUInt32LE(d.length, 18)
    h.writeUInt16LE(n.length, 22)
    corpo.push(Buffer.from('PK\x03\x04', 'latin1'), h, n, d)
    const f = Buffer.alloc(14)
    f.writeUInt32LE(pos, 10)
    indice.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, f.subarray(0, 14), n)
    pos += 30 + n.length + d.length
  }
  const i = Buffer.concat(indice),
    fim = Buffer.alloc(18)
  fim.writeUInt16LE(arquivos.length, 4)
  fim.writeUInt16LE(arquivos.length, 6)
  fim.writeUInt32LE(i.length, 8)
  fim.writeUInt32LE(pos, 12)
  return Buffer.concat([...corpo, i, Buffer.from('PK\x05\x06', 'latin1'), fim])
}
const xml = s =>
  String(s)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const coluna = i => (i > 25 ? coluna(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
export function gerarXlsx(cabecalhos, linhas) {
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    o = 'http://schemas.openxmlformats.org/'
  const dados = [cabecalhos, ...linhas]
    .map(
      (l, r) =>
        `<row r="${r + 1}">${l.map((v, c) => `<c r="${coluna(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(v ?? '')}</t></is></c>`).join('')}</row>`
    )
    .join('')
  return zip([
    [
      '[Content_Types].xml',
      `${x}<Types xmlns="${o}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
    ],
    [
      '_rels/.rels',
      `${x}<Relationships xmlns="${o}package/2006/relationships"><Relationship Id="rId1" Type="${o}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
    ],
    [
      'xl/workbook.xml',
      `${x}<workbook xmlns="${o}spreadsheetml/2006/main" xmlns:r="${o}officeDocument/2006/relationships"><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>`
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${x}<Relationships xmlns="${o}package/2006/relationships"><Relationship Id="rId1" Type="${o}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
    ],
    [
      'xl/worksheets/sheet1.xml',
      `${x}<worksheet xmlns="${o}spreadsheetml/2006/main"><sheetData>${dados}</sheetData></worksheet>`
    ]
  ])
}
