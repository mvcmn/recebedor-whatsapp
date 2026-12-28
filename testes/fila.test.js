import test from 'node:test'
import assert from 'node:assert/strict'
import { Fila } from '../src/extracao/fila.js'
const dormir = ms => new Promise(r => setTimeout(r, ms))

test('20 contas ao mesmo tempo: nunca passa do limite, ninguém se perde e quem tem 1 foto não espera quem tem 30', async () => {
  for (const vagas of [1, 2]) {
    const f = new Fila(vagas)
    let agora = 0,
      pico = 0
    const fim = [],
      ordem = []
    const conta = async (n, fotos) => {
      for (let i = 0; i < fotos; i++)
        await f.pedir(
          async () => {
            pico = Math.max(pico, ++agora)
            await dormir(1)
            agora--
            ordem.push(n)
          },
          { conta: n }
        )
      fim.push(n)
    }
    await Promise.all(Array.from({ length: 20 }, (_, n) => conta(n, n === 0 ? 30 : 1)))
    assert.equal(pico, vagas)
    assert.equal(ordem.length, 49)
    assert.equal(fim.at(-1), 0)
    assert.ok(ordem.indexOf(19) <= 20)
  }
})
test('erro ou demora numa foto não para a fila, e a espera não conta no limite', async () => {
  const f = new Fila(1)
  let abrir
  const presa = f.pedir(
      () =>
        new Promise(r => {
          abrir = r
        }),
      { limite: 0.02 }
    ),
    depois = f.pedir(async () => 'ok', { limite: 0.02 })
  await assert.rejects(presa, /demorou/)
  assert.equal(f.ativas, 1, 'a vaga continua ocupada enquanto o trabalho não para')
  await dormir(40)
  abrir()
  assert.equal(await depois, 'ok')
  await assert.rejects(
    f.pedir(() => {
      throw new Error('ruim')
    }),
    /ruim/
  )
  assert.equal(await f.pedir(async () => 1), 1)
  assert.equal(f.ativas, 0)
})
test('previsão considera as outras contas', () => {
  const f = new Fila(1)
  assert.equal(f.previsao(6, []), 48)
  assert.equal(f.previsao(1, [60, 60]), 24)
  assert.equal(new Fila(2).previsao(6, [6]), 48)
  assert.equal(new Fila(99).vagas, 4)
})
test('tudo na fila de uma vez: as contas se alternam, e o pedido passa na frente do adiantado', async () => {
  const f = new Fila(1),
    ordem = [],
    por = (conta, urgente) =>
      f.pedir(
        async () => {
          await dormir(1)
          ordem.push(conta)
        },
        { conta, urgente }
      )
  const t = [
    por('a', false),
    por('a', false),
    por('a', false),
    por('b', true),
    por('a', true),
    por('b', true),
    por('a', true)
  ]
  const promovida = por('c', false)
  promovida.tarefa.urgente = true
  await Promise.all([...t, promovida])
  assert.deepEqual(ordem, ['a', 'b', 'c', 'a', 'b', 'a', 'a', 'a'])
})
