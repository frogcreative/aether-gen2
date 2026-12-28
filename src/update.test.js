import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Vec3 } from 'vec3'
import { memoryFor } from './memory.js'
import { follower } from './movement.js'
import { blueprint, replant, smelt, store } from './camp.js'
import { defense } from './survival.js'
import { parse } from './brain.js'

const origin = new Vec3(0, 64, 0)
const signal = new AbortController().signal

test('real movement heuristic on level ground releases forward before Pathfinder takes over', () => {
  let hole = false
  const calls = []
  const bot = {
    entity: { position: origin, yaw: 0, pitch: 0, onGround: true },
    look: async yaw => assert.ok(Number.isFinite(yaw)),
    blockAt: p => p.y < 64 && !hole
      ? { name: 'stone', boundingBox: 'block' }
      : { name: 'air', boundingBox: 'empty' },
    loadPlugin: fn => fn(bot),
    pathfinder: { setGoal: goal => calls.push(goal ? 'path' : 'clear') },
    setControlState: (key, state) => calls.push([key, state])
  }
  const target = { position: new Vec3(0, 64, -6) }
  const guide = follower(bot, true)
  guide.follow(target)
  bot.entity.position = new Vec3(0, 64, -1)
  hole = true
  guide.follow(target)
  guide.stop()
  assert.deepEqual(calls, [['forward', true], ['forward', false], 'path', 'clear'])
  guide.follow({ position: new Vec3(0, 64, -18) })
  assert.equal(calls.at(-1), 'path')
})

test('memory survives restart and is scoped to world identity', () => {
  const folder = mkdtempSync(join(tmpdir(), 'aether-test-'))
  const id = ['localhost', '25565', 'Aether', 'overworld']
  memoryFor(id, folder).save({ home: origin.toArray() })
  assert.deepEqual(memoryFor(id, folder).point('home'), origin)
  assert.equal(memoryFor([...id, 'other'], folder).point('home'), null)
  assert.equal(parse('pulang'), 'home')
})

test('shelter has a roof, passable entrance, and supported blocks', () => {
  const placed = new Set()
  for (const { pos, face } of blueprint(origin)) {
    const support = pos.minus(face)
    assert.ok(support.y === 63 || placed.has(support.toString()))
    placed.add(pos.toString())
  }
  assert.equal(placed.size, 23)
  for (const y of [0, 1]) for (const z of [0, 1]) assert.ok(!placed.has(origin.offset(0, y, z).toString()))
  assert.ok(placed.has(origin.offset(0, 2, 0).toString()))
})

test('defense only for close melee mobs with enough HP and a clear line', () => {
  const bot = {
    entity: { position: origin, eyeHeight: 1.62 }, health: 20, food: 20,
    inventory: { items: () => [{ name: 'stone_sword' }] },
    world: { raycast: () => null }
  }
  const mob = { name: 'zombie', position: origin.offset(2, 0, 0), height: 2 }
  assert.equal(defense(bot, mob).kind, 'defend')
  assert.equal(defense(bot, { ...mob, name: 'creeper' }), undefined)
  assert.equal(defense(bot, { ...mob, type: 'player' }), undefined)
  bot.health = 10
  assert.equal(defense(bot, mob), undefined)
})

test('furnace resumes an interrupted iron batch and closes on cancel and success', async () => {
  const controller = new AbortController()
  const calls = []
  const memory = { save: patch => Object.assign(memory, patch) }
  let ready = false
  const furnace = {
    inputItem: () => null, outputItem: () => ready ? { name: 'iron_ingot' } : null,
    fuelItem: () => null, putFuel: async () => calls.push('fuel'),
    putInput: async () => { calls.push('input'); controller.abort() },
    takeOutput: async () => calls.push('output'), close: () => calls.push('close')
  }
  const bot = { openFurnace: async () => furnace, inventory: { items: () => [{ name: 'raw_iron' }] } }
  const job = { input: 'raw_iron', fuel: { type: 1 }, memory }
  await assert.rejects(smelt(bot, job, controller.signal), { name: 'AbortError' })
  assert.equal(memory.pending, 'raw_iron')
  ready = true
  await smelt(bot, job, signal)
  assert.equal(memory.pending, null)
  assert.deepEqual(calls, ['fuel', 'input', 'close', 'output', 'close'])
})

test('harvest mature crops and replant only with a seed available', async () => {
  const calls = []
  const block = { name: 'wheat', getProperties: () => ({ age: 7 }), position: origin }
  const bag = []
  const bot = {
    inventory: { items: () => bag },
    blockAt: p => p.y < 64 ? { name: 'farmland' } : calls.includes('dig') ? { name: 'air' } : block,
    equip: async () => calls.push('equip'), dig: async () => calls.push('dig'),
    placeBlock: async () => calls.push('plant')
  }
  await replant(bot, block, signal)
  assert.equal(calls.length, 0)
  bag.push({ name: 'wheat_seeds' })
  await replant(bot, block, signal)
  assert.deepEqual(calls, ['equip', 'dig', 'plant'])
})

test('deposit keeps 32 cobblestone and always closes the chest', async () => {
  const calls = []
  const bot = { openContainer: async () => ({
    deposit: async (type, meta, count) => calls.push(count), close: () => calls.push('close')
  }) }
  await store(bot, { item: { name: 'cobblestone', count: 51 } }, signal)
  assert.deepEqual(calls, [19, 'close'])
})

test('large shelter has 55 supported blocks and 3x3 interior', () => {
  const cells = blueprint(origin, 2)
  assert.equal(cells.length, 55)
  const built = new Set()
  for (const { pos, face } of cells) {
    assert.ok(pos.y === 64 || built.has(pos.minus(face).toString()))
    assert.ok(pos.y === 66 || Math.max(Math.abs(pos.x), Math.abs(pos.z)) === 2)
    built.add(pos.toString())
  }
})

import { plant } from './camp.js'
test('plant in prepared soil', async () => {
  const block = { name: 'farmland', position: origin }
  let planted = false
  await plant({
    equip: async () => {}, blockAt: p => p.y === 64 ? block : { name: 'air' },
    placeBlock: async () => { planted = true }
  }, { block, seed: { name: 'carrot' } }, signal)
  assert.equal(planted, true)
})
