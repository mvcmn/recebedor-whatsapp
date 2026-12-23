import { availableParallelism, setPriority, totalmem } from 'node:os'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
process.env.TZ ??= 'America/Sao_Paulo'
process.umask(0o077)
try { setPriority(10) } catch {} // ler foto pesa: os outros programas do computador passam na frente
const [{ lerConfiguracao }, { Versoes }, { Contas }, { Portal }, { criarPainel }, { criarWhatsapp }, { lerDocumento }] = await Promise.all(
  ['nuvem', 'saude', 'contas', 'portal', 'painel', 'whatsapp', 'leitor'].map(m => import(`./${m}.js`)))

const pasta = process.env.DADOS ?? join(fileURLToPath(new URL('..', import.meta.url)), 'dados')
const porta = Number(process.env.PORTA ?? 3010)
const avisar = texto => console.log(new Date().toLocaleTimeString('pt-BR'), texto)
mkdirSync(pasta, { recursive: true, mode: 0o700 })
const versoes = new Versoes(pasta, { avisar })
// Duas fotos ao mesmo tempo so em maquina com folga; LEITURAS manda mais.
const vagas = Number(process.env.LEITURAS) || (availableParallelism() >= 4 && totalmem() > 3.5e9 ? 2 : 1)
let nuvem = null
try {
  nuvem = lerConfiguracao(join(pasta, 's3.env'))
  if (nuvem) nuvem.testar().then(() => avisar(`S3 funcionando: ${nuvem.bucket}`), e => avisar(`S3 com problema: ${e.message}. Os documentos continuam no computador.`))
} catch (e) { avisar(e.message) }
const contas = new Contas(pasta, { versoes, nuvem, criarWhatsapp, lerDocumento, criarPortal: () => new Portal(), dias: Number(process.env.DIAS ?? 180), vagas, avisar, ligar: !process.env.SEM_WHATSAPP })
criarPainel({ contas, porta })
  .on('error', e => { console.error(`Não consegui abrir a porta ${porta}: ${e.message}`); process.exit(1) })
  .listen(porta, '127.0.0.1', () => { avisar(`Painel em http://127.0.0.1:${porta}`); contas.retomar(); if (!process.env.SEM_WHATSAPP) versoes.vigiar() })
if (nuvem) setInterval(() => contas.sincronizar(), 5 * 60_000).unref()
