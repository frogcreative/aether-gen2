import test from 'node:test'
import assert from 'node:assert/strict'
import minecraftData from 'minecraft-data'
import recipeFactory from 'prismarine-recipe'
import { Vec3 } from 'vec3'
import { plan, perform, meals, canHunt } from './survival.js'
import { parse, clarify } from './brain.js'

function fixture(version = '1.21.4') {
  const registry = minecraftData(version)
  const { Recipe } = recipeFactory(registry)
  const bag = {}
  const blocks = []
  const entities = []
  const add = (name, position) => blocks.push({ name, position, type: registry.blocksByName[name].id })
  const bot = {
    registry, food: 20, game: { dimension: 'overworld' }, time: { timeOfDay: 1000 },
    entity: { position: new Vec3(0, 64, 0), eyeHeight: 1.62 },
    inventory: {
      items: () => Object.entries(bag).filter(([, n]) => n > 0).map(([name, count]) => ({ name, count })),
      emptySlotCount: () => 16
    },
    autoEat: { findBestChoices: items => items },
    nearestEntity: fn => entities.find(fn),
    findBlocks: ({ matching }) => blocks.filter(b => matching.includes(b.type)).map(b => b.position),
    blockAt: p => blocks.find(b => b.position.equals(p)) || { name: 'air' },
    world: { raycast: () => blocks.find(b => b.name === 'crafting_table') },
    parseBedMetadata: () => ({ occupied: false }),
    recipesFor(id, meta, n, table) {
      return Recipe.find(id, meta).filter(recipe => (!recipe.requiresTable || table) &&
        recipe.delta.every(d => (bag[registry.items[d.id].name] || 0) + d.count >= 0))
    },
    craft(recipe) {
      for (const d of recipe.delta) {
        const name = registry.items[d.id].name
        bag[name] = (bag[name] || 0) + d.count
      }
    }
  }
  return { bot, bag, add, entities }
}

for (const version of ['1.16.5', '1.21.4']) {
  test('empty inventory to stone gear using real recipes ' + version, async () => {
    const { bot, bag, add } = fixture(version)
    add('oak_log', new Vec3(2, 64, 0))
    add('oak_leaves', new Vec3(2, 65, 0))
    add('stone', new Vec3(-2, 64, 0))
    const history = []
    // Simulate renewable targets and successful pickup, use the actual recipe deltas.
    for (let step = 0; step < 40; step++) {
      const job = plan(bot, new Map(), true)
      if (job.kind === 'dig') {
        if (job.block.name === 'stone') assert.ok(bag.wooden_pickaxe)
        const item = job.block.name === 'stone' ? 'cobblestone' : job.block.name
        bag[item] = (bag[item] || 0) + 1
      } else if (job.kind === 'craft') {
        await perform(bot, job, new AbortController().signal)
        history.push(job.name)
      } else if (job.kind === 'place') {
        assert.equal(bag.crafting_table, 1)
        bag.crafting_table--
        add(job.name, new Vec3(0, 64, 1))
      } else if (job.kind === 'explore' && bag.stone_sword) {
        bag.apple = 3
      } else {
        assert.equal(job.kind, 'rest')
        break
      }
    }
    assert.deepEqual(history.filter(n => n.startsWith('stone_')), ['stone_pickaxe', 'stone_axe', 'stone_sword'])
    assert.equal(plan(bot, new Map(), true).kind, 'rest')
  })
}

test('low food takes priority, hunting respects opt-out and excludes players and named animals', () => {
  const { bot, entities, bag, add } = fixture()
  const pig = { name: 'pig', id: 42, isValid: true, position: new Vec3(2, 64, 2) }
  entities.push(pig)
  bot.food = 14
  assert.equal(plan(bot, new Map(), true).kind, 'hunt')
  assert.equal(plan(bot, new Map(), false).kind, 'explore')
  assert.equal(plan(bot, new Map([['entity:42', 1]]), true).kind, 'explore')
  assert.equal(canHunt({ ...pig, name: 'player' }), false)
  assert.equal(canHunt({ ...pig, metadata: { 2: 'Pet' } }), false)
  assert.equal(canHunt({ ...pig, isBaby: true }), false)
  add('melon', new Vec3(1, 64, 0))
  assert.equal(plan(bot, new Map(), true).block.name, 'melon')
  Object.assign(bag, { chicken: 1, rotten_flesh: 5, beef: 1 })
  assert.deepEqual(meals(bot).map(i => i.name), ['beef'])
})

test('sleep only in overworld at night and skip blocked beds', () => {
  const { bot, add } = fixture()
  const p = new Vec3(2, 64, 1)
  add('white_bed', p)
  assert.notEqual(plan(bot, new Map(), true).kind, 'sleep')
  bot.time.timeOfDay = 14000
  assert.equal(plan(bot, new Map(), true).kind, 'sleep')
  assert.notEqual(plan(bot, new Map([[p.toString(), 1]]), true).kind, 'sleep')
  bot.game.dimension = 'the_nether'
  assert.notEqual(plan(bot, new Map(), true).kind, 'sleep')
})

test('do not dig below feet or continue after cancellation', async () => {
  const { bot, add, bag } = fixture()
  Object.assign(bag, { wooden_pickaxe: 1, stick: 2 })
  add('stone', new Vec3(0, 63, 0))
  assert.equal(plan(bot, new Map(), true).kind, 'explore')
  add('stone', new Vec3(1, 64, 0))
  const controller = new AbortController()
  bot.canDigBlock = () => true
  bot.tool = { equipForBlock: () => controller.abort() }
  bot.dig = () => assert.fail('dig after cancel')
  await assert.rejects(perform(bot, plan(bot, new Map(), true), controller.signal), { name: 'AbortError' })
})

test('only direct commands enable survival', async () => {
  assert.equal(parse('survival'), 'survival')
  const fake = async () => Response.json({ choices: [{ message: { content: '{"action":"survival"}' } }] })
  assert.equal(await clarify('?', 'key', 'model', fake), undefined)
})

function campFixture() {
  const world = fixture()
  Object.assign(world.bag, { stone_pickaxe: 1, stone_axe: 1, stone_sword: 1, apple: 3 })
  const data = {}
  const memory = {
    data, save: patch => Object.assign(data, patch),
    point: key => data[key] ? new Vec3(...data[key]) : null
  }
  const next = (overrides = {}) => plan(world.bot, new Map(), true, { memory, ...overrides })
  return { ...world, memory, next }
}

test('smelt food and raw iron, craft iron pickaxe, then target visible diamonds', async () => {
  const { bot, bag, add, memory, next } = campFixture()
  add('crafting_table', new Vec3(0, 64, 1))
  add('diamond_ore', new Vec3(2, 64, 0))
  bot.canSeeBlock = () => true
  assert.equal(next().kind, 'rest')
  add('iron_ore', new Vec3(1, 64, 0))
  assert.equal(next().block.name, 'iron_ore')
  Object.assign(bag, { cobblestone: 8, coal: 2, beef: 1, stick: 2 })
  assert.equal(next().name, 'furnace')
  await perform(bot, next(), new AbortController().signal)
  assert.equal(next().kind, 'place')
  bag.furnace--
  const point = new Vec3(0, 64, -1)
  add('furnace', point)
  memory.save({ furnace: point.toArray() })
  assert.equal(next().input, 'beef')
  bag.beef--
  bag.raw_iron = 3
  assert.equal(next().input, 'raw_iron')
  bag.raw_iron = 0
  bag.iron_ingot = 3
  assert.equal(next().name, 'iron_pickaxe')
  await perform(bot, next(), new AbortController().signal)
  assert.equal(next().block.name, 'diamond_ore')
})

test('complete a 23-block hut then remember it and return at night', () => {
  const { bot, bag, add, next, memory } = campFixture()
  const base = bot.blockAt
  bot.blockAt = p => p.y === 63 ? { name: 'stone', boundingBox: 'block' } : base(p)
  bag.oak_planks = 23
  for (let i = 0; i < 23; i++) {
    const job = next({ buildHome: true })
    assert.equal(job.kind, 'build')
    add(job.name, job.pos)
    bag.oak_planks--
  }
  assert.equal(next({ buildHome: true }).kind, 'rest')
  assert.deepEqual(memory.point('home'), bot.entity.position)
  bot.entity.position = new Vec3(4, 64, 2)
  bot.time.timeOfDay = 14000
  assert.deepEqual(next().point, memory.point('home'))
})

import { request, delivery } from './tasks.js'
test('10 iron request reserves ingots instead of crafting an upgrade, and delivers exactly ten', async () => {
  const { bot, bag, add, next, memory } = campFixture()
  const task = request('cariin gw 10 iron', 'Steve', bot.entity.position)
  const point = new Vec3(0, 64, -1)
  bot.players = { Steve: { entity: { position: bot.entity.position, isValid: true } } }
  bot.lookAt = async () => {}
  bot.toss = (id, meta, n) => { assert.equal(n, 10); bag.iron_ingot -= n }
  add('furnace', point)
  add('iron_ore', new Vec3(2, 64, 0))
  bot.canSeeBlock = () => true
  memory.save({ furnace: point.toArray() })
  Object.assign(bag, { coal: 12, iron_ingot: 0, raw_iron: 0, stick: 3 })
  for (let i = 0; i < 10; i++) {
    assert.equal(next({ task }).block.name, 'iron_ore')
    bag.raw_iron++
    assert.equal(next({ task }).kind, 'smelt')
    bag.raw_iron--
    bag.iron_ingot++
  }
  await perform(bot, delivery(bot, task), new AbortController().signal)
  assert.equal(bag.iron_ingot, 0)
})
