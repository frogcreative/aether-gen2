import { Vec3 } from 'vec3'
import { setTimeout as wait } from 'node:timers/promises'

const up = new Vec3(0, 1, 0)
const outputs = {
  beef: 'cooked_beef', porkchop: 'cooked_porkchop', mutton: 'cooked_mutton',
  chicken: 'cooked_chicken', raw_iron: 'iron_ingot', iron_ore: 'iron_ingot',
  deepslate_iron_ore: 'iron_ingot'
}
const seeds = { wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato' }

export function field(bot, find, items) {
  const crop = find(/^(wheat|carrots|potatoes)$/, 14, b =>
    Number(b.getProperties().age) === 7 && items.some(i => i.name === seeds[b.name]))
  if (crop) return { kind: 'farm', block: crop, key: crop.position.toString() }
}

export async function replant(bot, block, signal) {
  const soil = bot.blockAt(block.position.minus(up))
  const crop = bot.blockAt(block.position)
  const seed = bot.inventory.items().find(i => i.name === seeds[block.name])
  if (!seed || soil?.name !== 'farmland' || crop?.name !== block.name || Number(crop.getProperties().age) !== 7) return
  await bot.equip(seed, 'hand')
  signal.throwIfAborted()
  await bot.dig(crop, true)
  signal.throwIfAborted()
  if (bot.blockAt(block.position)?.name === 'air') await bot.placeBlock(soil, up)
}

// Three by three, one open entrance facing +Z. Place the roof centre against the rear roof.
export function blueprint(center) {
  const cells = []
  for (let y = 0; y <= 2; y++) {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [-1, 0], [1, 0]]) {
      cells.push({ pos: center.offset(x, y, z), face: up })
    }
  }
  cells.push({ pos: center.offset(0, 2, 0), face: new Vec3(0, 0, 1) })
  cells.push({ pos: center.offset(0, 2, 1), face: new Vec3(0, 0, 1) })
  return cells
}

function flat(bot, center) {
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      const floor = bot.blockAt(center.offset(x, -1, z))
      if (!['grass_block', 'dirt', 'stone', 'sand', 'gravel'].includes(floor?.name)) return false
      for (let y = 0; y <= 2; y++) {
        if (bot.blockAt(center.offset(x, y, z))?.name !== 'air') return false
      }
    }
  }
  return bot.blockAt(center.offset(0, 0, 2))?.name === 'air' &&
    bot.blockAt(center.offset(0, 1, 2))?.name === 'air' &&
    bot.blockAt(center.offset(0, -1, 2))?.boundingBox === 'block'
}

function shelter(bot, memory, items, wood) {
  const boards = items.filter(i => i.name.endsWith('_planks'))
  let center = memory.point('site')
  if (!center) {
    if (boards.reduce((n, i) => n + i.count, 0) < 23) return wood()
    const feet = bot.entity.position.floored()
    for (const [x, z] of [[0, 0], [3, 0], [-3, 0], [0, -3], [0, 3]]) {
      const point = feet.offset(x, 0, z)
      if (flat(bot, point)) {
        center = point
        memory.save({ site: point.toArray() })
        break
      }
    }
    if (!center) return
  }
  if (!boards.length && !bot.entity.position.floored().equals(center)) return wood()
  if (!bot.entity.position.floored().equals(center)) return { kind: 'travel', point: center, key: 'site' }
  const next = blueprint(center).find(cell => !bot.blockAt(cell.pos)?.name.endsWith('_planks'))
  if (!next) {
    memory.save({ home: center.toArray(), site: null })
    return
  }
  if (!boards.length) return wood()
  return { kind: 'build', ...next, name: boards[0].name, key: 'site' }
}

export async function build(bot, job, signal) {
  const support = bot.blockAt(job.pos.minus(job.face))
  if (support?.boundingBox !== 'block' || bot.blockAt(job.pos)?.name !== 'air') throw new Error('Lokasi terhalang')
  await bot.equip(bot.inventory.items().find(i => i.name === job.name), 'hand')
  signal.throwIfAborted()
  if (bot.blockAt(job.pos)?.name === 'air') await bot.placeBlock(support, job.face)
}

function station(bot, memory, key) {
  const p = memory.point(key)
  if (!p) return
  const block = bot.blockAt(p)
  if (block?.name === key) return block
  if (block) memory.save({ [key]: null, ...(key === 'furnace' ? { pending: null } : {}) })
}

export function stash(bot, memory, items) {
  const chest = station(bot, memory, 'chest')
  const extra = items.find(i => ['dirt', 'gravel', 'granite', 'diorite', 'andesite', 'leather'].includes(i.name) ||
    (i.name === 'cobblestone' && i.count > 32))
  if (chest && extra && bot.entity.position.distanceTo(chest.position) <= 18) {
    return { kind: 'store', block: chest, item: extra, key: 'store' }
  }
}

export async function store(bot, job, signal) {
  const chest = await bot.openContainer(job.block)
  try {
    signal.throwIfAborted()
    const { type, metadata, count, name } = job.item
    await chest.deposit(type, metadata, name === 'cobblestone' ? count - 32 : count)
  } finally {
    await chest.close()
  }
}

export async function smelt(bot, job, signal) {
  const { memory, block, input, fuel } = job
  const furnace = await bot.openFurnace(block)
  try {
    signal.throwIfAborted()
    const output = outputs[input]
    if (!output || (furnace.inputItem() && furnace.inputItem().name !== input) ||
        (furnace.outputItem() && furnace.outputItem().name !== output)) throw new Error('Furnace sedang dipakai')
    if (!furnace.outputItem()) {
      if (!furnace.fuelItem() && !furnace.fuel && !block?.getProperties().lit && fuel) {
        await furnace.putFuel(fuel.type, fuel.metadata, 1)
        signal.throwIfAborted()
      }
      if (!furnace.inputItem()) {
        const raw = bot.inventory.items().find(i => i.name === input)
        if (!raw) {
          memory.save({ pending: null })
          return
        }
        await furnace.putInput(raw.type, raw.metadata, 1)
      }
      memory.save({ pending: input })
      for (let i = 0; i < 52 && !furnace.outputItem(); i++) await wait(250, undefined, { signal })
    }
    signal.throwIfAborted()
    if (furnace.outputItem()?.name !== output) throw new Error('Hasil furnace belum siap')
    await furnace.takeOutput()
    memory.save({ pending: null })
  } finally {
    await furnace.close()
  }
}

// Called after the basic stone kit is ready. Look for exposed ore only.
export function camp(bot, options, resources) {
  const { memory, buildHome, blocked } = options
  const { items, wood, count, has, planks, craft, benchRecipe, dig, place, find, rock } = resources
  const here = bot.entity.position
  const home = memory.point('home')
  // Leave the entrance clear when setting up workstations.
  if (home && here.floored().equals(home) && !blocked.has('exit')) {
    return { kind: 'travel', point: home.offset(0, 0, 2), key: 'exit' }
  }
  const furnace = station(bot, memory, 'furnace')
  const pending = memory.data.pending
  const raw = items.find(i => Object.hasOwn(outputs, i.name))
  const fuel = items.find(i => ['coal', 'charcoal'].includes(i.name)) || items.find(i => i.name.endsWith('_planks'))
  if ((pending || raw) && !blocked.has('smelt')) {
    if (furnace && here.distanceTo(furnace.position) <= 24) {
      if (!fuel && !pending) return wood()
      return { kind: 'smelt', block: furnace, memory, input: pending || raw.name, fuel, key: 'smelt' }
    }
    if (!memory.point('furnace')) {
      if (count('furnace')) return place('furnace')
      if (count('cobblestone') >= 8) return benchRecipe('furnace')
      const stone = rock()
      if (stone) return dig(stone)
    }
  }

  const iron = has(/^(iron|diamond|netherite)_pickaxe$/)
  if (options.task?.item !== 'iron_ingot' && !iron && count('iron_ingot') >= 3) {
    if (count('stick') < 2) return planks(2) ? craft('stick') : wood()
    return benchRecipe('iron_pickaxe')
  }
  const ore = find(iron && options.task?.item !== 'iron_ingot' ? /^(deepslate_)?diamond_ore$/ : /^(deepslate_)?iron_ore$/, 16,
    b => !b.position.equals(here.floored().minus(up)) && bot.canSeeBlock(b))
  if (ore) return dig(ore)
  if (options.task) return { kind: 'explore' }
  if (buildHome && bot.game.dimension === 'overworld' && !blocked.has('site') && !memory.point('home')) {
    const job = shelter(bot, memory, items, wood)
    if (job) return job
    if (memory.point('home')) return { kind: 'rest' }
  }
  if (home && here.distanceTo(home) <= 14 && !memory.point('chest')) {
    if (count('chest')) return place('chest')
    if (planks(8)) return benchRecipe('chest')
    return wood()
  }
  if (!blocked.has('store')) return stash(bot, memory, items)
}
