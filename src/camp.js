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

export function blueprint(center, radius = 1) {
  const cells = []
  for (let y = 0; y <= 2; y++) {
    for (let x = -radius; x <= radius; x++) {
      for (let z = -radius; z <= radius; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== radius || (x === 0 && z === radius)) continue
        cells.push({ pos: center.offset(x, y, z), face: up })
      }
    }
  }
  // Build roof strips from the back wall towards the open entrance.
  for (let x = 1 - radius; x < radius; x++) {
    for (let z = 1 - radius; z < radius || (x === 0 && z === radius); z++) {
      cells.push({ pos: center.offset(x, 2, z), face: new Vec3(0, 0, 1) })
    }
  }
  return cells
}

function flat(bot, center, radius) {
  for (let x = -radius; x <= radius; x++) {
    for (let z = -radius; z <= radius; z++) {
      const floor = bot.blockAt(center.offset(x, -1, z))
      if (!['grass_block', 'dirt', 'stone', 'sand', 'gravel'].includes(floor?.name)) return false
      for (let y = 0; y <= 2; y++) {
        if (bot.blockAt(center.offset(x, y, z))?.name !== 'air') return false
      }
    }
  }
  return bot.blockAt(center.offset(0, 0, radius + 1))?.name === 'air' &&
    bot.blockAt(center.offset(0, 1, radius + 1))?.name === 'air' &&
    bot.blockAt(center.offset(0, -1, radius + 1))?.boundingBox === 'block'
}

function shelter(bot, memory, items, wood, large) {
  const boards = items.filter(i => i.name.endsWith('_planks'))
  let center = memory.point('site')
  const radius = center ? memory.data.radius || 1 : large ? 2 : 1
  if (!center) {
    if (boards.reduce((n, i) => n + i.count, 0) < (radius === 2 ? 55 : 23)) return wood()
    const feet = bot.entity.position.floored()
    for (const [x, z] of [[0, 0], [3, 0], [-3, 0], [0, -3], [0, 3]]) {
      const point = feet.offset(x, 0, z)
      if (flat(bot, point, radius)) {
        center = point
        memory.save({ site: point.toArray(), radius })
        break
      }
    }
    if (!center) return
  }
  if (!boards.length && !bot.entity.position.floored().equals(center)) return wood()
  if (!bot.entity.position.floored().equals(center)) return { kind: 'travel', point: center, key: 'site' }
  const next = blueprint(center, radius).find(cell => !bot.blockAt(cell.pos)?.name.endsWith('_planks'))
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
    return { kind: 'travel', point: home.offset(0, 0, (memory.data.radius || 1) + 1), key: 'exit' }
  }
  const furnace = station(bot, memory, 'furnace')
  const pending = memory.data.pending
  const raw = items.find(i => Object.hasOwn(outputs, i.name))
  const fuel = items.find(i => ['coal', 'charcoal'].includes(i.name)) || items.find(i => i.name.endsWith('_planks'))
  const inMine = options.task?.path && !options.task.finished
  if (!inMine && (pending || raw) && !blocked.has('smelt')) {
    if (furnace && here.distanceTo(furnace.position) <= 24) {
      if (!fuel && !pending) return wood()
      return { kind: 'smelt', block: furnace, memory, input: pending || raw.name, fuel, key: 'smelt' }
    }
    if (memory.point('furnace') && options.task && !blocked.has('workshop')) {
      return { kind: 'travel', point: memory.point('furnace').offset(0, 0, 1), key: 'workshop' }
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
    const job = shelter(bot, memory, items, wood, options.large)
    if (job) return job
    if (memory.point('home')) return { kind: 'rest' }
  }
  if (options.farm && !blocked.has('garden')) {
    const seed = items.find(i => Object.values(seeds).includes(i.name))
    if (seed) {
      const soil = find(/^(grass_block|dirt|farmland)$/, 8, b => {
        const p = b.position
        return bot.blockAt(p.plus(up))?.name === 'air' && !p.plus(up).equals(here.floored()) &&
          (!home || home.distanceTo(p) > 4) &&
          [[1,0],[-1,0],[0,1],[0,-1]].some(([x,z]) => bot.blockAt(p.offset(x,0,z))?.name === 'water')
      }, 160)
      if (soil) {
        const hoe = items.find(i => i.name.endsWith('_hoe'))
        if (!hoe && soil.name !== 'farmland') {
          if (count('stick') < 2) return planks(2) ? craft('stick') : wood()
          return planks(2) ? benchRecipe('wooden_hoe') : wood()
        }
        return { kind: 'garden', block: soil, hoe, seed, key: 'garden' }
      }
    }
  }
  if (home && here.distanceTo(home) <= 14 && !memory.point('chest')) {
    if (count('chest')) return place('chest')
    if (planks(8)) return benchRecipe('chest')
    return wood()
  }
  if (!blocked.has('store')) return stash(bot, memory, items)
}

export async function plant(bot, job, signal) {
  const { block, hoe, seed } = job
  const p = block.position
  if (block.name !== 'farmland') {
    await bot.equip(hoe, 'hand')
    signal.throwIfAborted()
    await bot.activateBlock(block, up)
    await wait(400, undefined, { signal })
  }
  await bot.equip(seed, 'hand')
  signal.throwIfAborted()
  const soil = bot.blockAt(p)
  if (soil?.name !== 'farmland' || bot.blockAt(p.plus(up))?.name !== 'air') throw new Error('Lahan belum siap')
  await bot.placeBlock(soil, up)
}
