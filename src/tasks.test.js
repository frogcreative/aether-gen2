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

import { route, safeCut, organize } from './mining.js'
test('staircase, opposite branches and hazard rejection', () => {
  const path = route(position, 10)
  assert.equal(path[10].y, 54)
  assert.ok(path.some(p => p.z === 6) && path.some(p => p.z === -6))
  const bot = { entity: { position }, blockAt: () => ({ name: 'lava' }) }
  assert.equal(safeCut(bot, path[1]), false)
  bot.blockAt = () => ({ name: 'stone' })
  assert.equal(safeCut(bot, path[1]), true)
  assert.equal(safeCut(bot, position.offset(0, -1, 0)), false)
})
test('hotbar prioritizes intact pickaxe', () => {
  const tools = [36, 37].map(slot => ({ name: 'iron_pickaxe', slot, maxDurability: 250, durabilityUsed: slot === 37 ? 249 : 0 }))
  assert.equal(organize({ QUICK_BAR_START: 36 }, tools, false).item.slot, 36)
})

import { cooldown, duel } from './combat.js'
test('weapon cooldown and excluded targets', async () => {
  assert.ok(cooldown('iron_sword') >= 600)
  for (const target of [{ type: 'player' }, { name: 'creeper' }]) {
    await duel({}, { target }, signalForTest())
  }
})
function signalForTest() { return new AbortController().signal }

import { social, record } from './social.js'
test('preferences, outcomes, isolation and erasure', () => {
  const memory = { data: {}, save(patch) { Object.assign(this.data, patch) } }
  social(memory, 'Sam', 'panggil aku Boss')
  social(memory, 'Sam', 'gaya formal')
  record(memory, request('cari 1 besi', 'Sam', position), true)
  assert.equal(social(memory, 'Sam', 'halo'), 'Selamat datang, Boss.')
  assert.match(social(memory, 'Sam', 'riwayat'), /selesai 1/)
  assert.doesNotMatch(social(memory, 'Alex', 'halo'), /Boss/)
  social(memory, 'Sam', 'lupakan aku')
  assert.doesNotMatch(social(memory, 'Sam', 'halo'), /Boss/)
})

import { ascend, tunnel } from './mining.js'
import { recover } from './brain.js'
test('return route uses intermediate points instead of an unloaded destination', () => {
  const task = { path: route(position, 30) }
  const bot = { entity: { position: task.path[29] } }
  assert.deepEqual(ascend(bot, task).point, task.path[23])
  bot.entity.position = position
  assert.equal(ascend(bot, task), undefined)
  assert.equal(task.finished, true)
})

test('diamond search with a stone pick prepares iron first and turns back at unsafe terrain', () => {
  const task = { item: 'diamond' }
  const bot = { entity: { position }, game: { minY: -64, dimension: 'overworld' },
    food: 20, health: 20, inventory: { items: () => [{ name: 'stone_pickaxe' }] },
    blockAt: p => ({ name: 'stone', boundingBox: 'block', position: p }) }
  const step = tunnel(bot, task, new Map())
  assert.equal(step.kind, 'dig')
  assert.equal(task.path.at(-1).y, 16)
  bot.blockAt = () => ({ name: 'lava' })
  assert.notEqual(tunnel(bot, task, new Map()).kind, 'dig')
})

test('recovery never sends player identity or coordinates and accepts only known decisions', async () => {
  const task = request('cari 3 besi', 'Steve', position)
  const choice = await recover(task, 'fake', 'model', async (url, opts) => {
    assert.doesNotMatch(opts.body, /Steve|origin/)
    return Response.json({ choices: [{ message: { content: '{"action":"attack"}' } }] })
  })
  assert.equal(choice, 'explore')
})
