import test from 'node:test'
import assert from 'node:assert/strict'
import { Vec3 } from 'vec3'
import { request, delivery, handOver } from './tasks.js'

const position = new Vec3(0, 64, 0)
test('bounded, local requests and exact delivery', async () => {
  const task = request('cariin gw 10 iron', 'Steve', position)
  assert.equal(task.item, 'iron_ingot')
  assert.equal(request('cari 65 iron', 'Steve', position), undefined)
  const entity = { position, isValid: true }
  const bot = { entity, inventory: { items: () => [{ name: 'iron_ingot', count: 14, type: 5 }] },
    players: {}, lookAt: async () => {}, toss: (...args) => assert.deepEqual(args, [5, null, 10]) }
  assert.equal(delivery(bot, task).kind, 'rest')
  bot.players.Steve = { entity }
  const job = delivery(bot, task)
  await handOver(bot, job, new AbortController().signal)
  entity.isValid = false
  await assert.rejects(handOver(bot, job, new AbortController().signal))
})
