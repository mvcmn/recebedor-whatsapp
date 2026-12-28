// Partida: le a configuracao, monta as pecas e abre a tela.
import { availableParallelism, setPriority, totalmem } from 'node:os'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
process.env.TZ ??= 'America/Sao_Paulo'
process.umask(0o077)
try {
  setPriority(10)
} catch {} // ler foto pesa: os outros programas do computador passam na frente
const [
  { Assistente, lerConfiguracaoIa },
  { EntradaTeste, lerContasTeste },
  { lerConfiguracao },
  { Versoes },
  { Contas },
  { Portal },
  { criarPainel },
  { criarWhatsapp },
  { lerDocumento }
] = await Promise.all(
  [
    'ia/assistente',
    'contas/acesso',
    'armazenamento/nuvem',
    'whatsapp/saude',
    'contas/contas',
    'portal/portal',
    'tela/servidor',
    'whatsapp/conexao',
    'documentos/leitor'
  ].map(m => import(`./${m}.js`))
)

// ENDERECO (so o dominio) abre a tela para fora do computador. Exige contas proprias: o Portal local nao existe no servidor.
const endereco =
  process.env.ENDERECO?.trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .toLowerCase() || null
let contasTeste
try {
  contasTeste = lerContasTeste(process.env.CONTAS_TESTE)
  if (endereco && !contasTeste) throw new Error('Com ENDERECO, defina também CONTAS_TESTE.')
} catch (e) {
  console.error(e.message)
  process.exit(1)
}
const pasta = process.env.DADOS ?? join(fileURLToPath(new URL('..', import.meta.url)), 'dados')
const porta = Number(process.env.PORTA ?? 3010)
const avisar = texto => console.log(new Date().toLocaleTimeString('pt-BR'), texto)
mkdirSync(pasta, { recursive: true, mode: 0o700 })
const versoes = new Versoes(pasta, { avisar })
// Duas fotos ao mesmo tempo so em maquina com folga; LEITURAS manda mais.
const vagas = Number(process.env.LEITURAS) || (availableParallelism() >= 4 && totalmem() > 3.5e9 ? 2 : 1)
let nuvem = null
try {
  nuvem = lerConfiguracao(join(pasta, 's3.env'), process.env)
  if (nuvem)
    nuvem.testar().then(
      () => avisar(`S3 funcionando: ${nuvem.bucket}`),
      e => avisar(`S3 com problema: ${e.message}. Os documentos continuam no computador.`)
    )
} catch (e) {
  avisar(e.message)
}
const assistente = new Assistente(lerConfiguracaoIa(join(pasta, 'ia.env'), process.env), { avisar })
if (assistente.ouve)
  avisar(`Áudio (só se ligar na tela Automático): ${assistente.ouvidos.map(x => x.nome).join(', depois ')}`)
if (assistente.lista.length) avisar(`Assistente de mensagens: ${assistente.lista.map(x => x.nome).join(', depois ')}`)
const contas = new Contas(pasta, {
  versoes,
  nuvem,
  assistente,
  criarWhatsapp,
  lerDocumento,
  criarPortal: () => (contasTeste ? new EntradaTeste(contasTeste) : new Portal()),
  dias: Number(process.env.DIAS ?? 180),
  vagas,
  avisar,
  ligar: !process.env.SEM_WHATSAPP
})
criarPainel({ contas, porta, endereco, teste: !!contasTeste })
  .on('error', e => {
    console.error(`Não consegui abrir a porta ${porta}: ${e.message}`)
    process.exit(1)
  })
  .listen(porta, endereco ? '0.0.0.0' : '127.0.0.1', () => {
    avisar(
      `Painel em ${endereco ? `https://${endereco}` : `http://127.0.0.1:${porta}`}${contasTeste ? ' (teste, sem o Portal)' : ''}`
    )
    contas.retomar()
    if (!process.env.SEM_WHATSAPP) versoes.vigiar()
  })
if (nuvem) setInterval(() => contas.sincronizar(), 5 * 60_000).unref()
