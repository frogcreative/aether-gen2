import { duel } from './combat.js'
import { ascend, organize, safeCut, tunnel } from './mining.js'
import { handOver } from './tasks.js'
import { build, camp, plant, field, replant, smelt, stash, store } from './camp.js'
import { Vec3 } from 'vec3'
import navigation from 'mineflayer-pathfinder'
import { setTimeout as delay } from 'node:timers/promises'

const { GoalNear, GoalNearXZ, GoalFollow } = navigation.goals
const up = new Vec3(0, 1, 0)
const sides = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]
const livestock = new Set(['pig', 'sheep', 'cow'])
const edible = new Set([
  'bread', 'cooked_beef', 'cooked_porkchop', 'cooked_chicken', 'baked_potato',
  'carrot', 'apple', 'golden_carrot', 'cooked_mutton', 'beef', 'porkchop', 'mutton',
  'cooked_cod', 'cooked_salmon', 'sweet_berries', 'glow_berries', 'melon_slice',
  'potato', 'beetroot', 'cooked_rabbit', 'pumpkin_pie', 'dried_kelp', 'cookie'
])
const useful = name => edible.has(name) || /(_log|_wool|_planks|_pickaxe|_axe|_sword|_bed)$/.test(name) ||
  ['stick', 'cobblestone', 'crafting_table', 'wheat', 'wheat_seeds', 'diamond', 'raw_iron', 'iron_ore', 'deepslate_iron_ore', 'coal'].includes(name)

export function meals(bot) {
  return bot.autoEat.findBestChoices(bot.inventory.items().filter(i => edible.has(i.name)), 'saturation')
}

export function canHunt(entity, registry) {
  const keys = registry?.entitiesByName[entity.name]?.metadataKeys
  const baby = keys?.indexOf('baby') ?? (registry?.version.version < 755 ? 15 : 16)
  return livestock.has(entity.name) && entity.isValid && !entity.customName &&
    !entity.metadata?.[2] && !entity.isBaby && !entity.metadata?.[baby]
}

// Decide one step at a time. Re-read actual inventory after every server action.
export function plan(bot, blocked, hunt, options = {}) {
  const pos = bot.entity.position
  const items = bot.inventory.items()
  const count = name => items.reduce((n, i) => n + (i.name === name ? i.count : 0), 0)
  const has = pattern => items.some(i => pattern.test(i.name))
  const near = (entity, range) => entity.isValid && pos.distanceTo(entity.position) <= range &&
    !blocked.has('entity:' + entity.id)
  if (options.manage && !blocked.has('inventory')) {
    const job = organize(bot, items, options.discard)
    if (job) return job
  }
  const loot = !blocked.has('pickup') && bot.nearestEntity(e => e.name === 'item' && near(e, 6) && useful(e.getDroppedItem()?.name))
  const task = options.task
  if (task?.finished && task.preparingIron && has(/^(iron|diamond|netherite)_pickaxe$/)) {
    Object.assign(task, { finished: false, returning: false, path: null, preparingIron: false })
  }
  if (task?.path && !task.finished) {
    const raw = count('raw_iron') + count('iron_ore') + count('deepslate_iron_ore') + count('iron_ingot')
    const enough = task.item === 'iron_ingot' ? raw >= task.amount : !has(/^(iron|diamond|netherite)_pickaxe$/) && raw >= 3
    if ((!loot || !bot.inventory.emptySlotCount()) && (task.returning || enough || bot.food <= 10 || bot.health < 12 || !bot.inventory.emptySlotCount())) {
      task.returning = true
      const job = ascend(bot, task)
      if (job) return job
    }
  }
  if (!bot.inventory.emptySlotCount()) {
    const job = options.memory && !blocked.has('store') && stash(bot, options.memory, items)
    return job || { kind: 'full' }
  }
  if (loot) return { kind: 'pickup', target: loot, key: 'entity:' + loot.id }

  function find(pattern, radius, accept = () => true, count = 48) {
    const matching = bot.registry.blocksArray.filter(b => pattern.test(b.name)).map(b => b.id)
    const locations = bot.findBlocks({ matching, maxDistance: radius, count })
    for (const p of locations) {
      if (blocked.has(p.toString())) continue
      const b = bot.blockAt(p)
      if (b && accept(b)) return b
    }
  }
  const dig = block => ({ kind: 'dig', block, key: block.position.toString() })
  const explore = { kind: 'explore' }
  const table = find(/^crafting_table$/, 14)
  const craft = (name, bench) => ({ kind: 'craft', name, table: bench, key: 'craft:' + name })
  const place = name => ({ kind: 'place', name, key: 'place:' + name, memory: options.memory })
  const night = bot.time.timeOfDay >= 12541 && bot.time.timeOfDay <= 23458
  if (night && bot.game.dimension === 'overworld') {
    const bed = find(/_bed$/, 14, b => !bot.parseBedMetadata(b).occupied)
    if (bed) return { kind: 'sleep', block: bed, key: bed.position.toString() }
    const carried = items.find(i => i.name.endsWith('_bed'))
    if (carried) return place(carried.name)
    const home = options.memory?.point('home')
    if (home && !blocked.has('shelter') && pos.distanceTo(home) < 32 && bot.food > 16) {
      if (!pos.floored().equals(home)) return { kind: 'travel', point: home, key: 'shelter' }
      return { kind: 'rest' }
    }
  }

  const supply = meals(bot).reduce((n, i) => n + i.count, 0)
  const forage = () => {
    if (options.farm) {
      const crop = field(bot, find, items)
      if (crop) return crop
    }
    const berries = find(/^sweet_berry_bush$/, 18, b => Number(b.getProperties().age) >= 2)
    if (berries) return { kind: 'harvest', block: berries, key: berries.position.toString() }
    const melon = find(/^melon$/, 18)
    if (melon) return dig(melon)
    const animal = hunt && bot.nearestEntity(e => canHunt(e, bot.registry) && near(e, 20))
    if (animal) return { kind: 'hunt', target: animal, key: 'entity:' + animal.id }
  }
  if (!supply && bot.food <= 16 && count('wheat') < 3) return forage() || explore

  const log = items.find(i => i.name.endsWith('_log'))
  const planks = n => items.some(i => i.name.endsWith('_planks') && count(i.name) >= n)
  function wood() {
    if (log) return craft(log.name.replace(/_log$/, '_planks'))
    const tree = find(/^(?!stripped_).*_log$/, 22, b => Math.abs(b.position.y - pos.y) < 4 &&
      [up, ...sides].some(dir => /(_leaves|_log)$/.test(bot.blockAt(b.position.plus(dir))?.name)))
    return tree ? dig(tree) : explore
  }
  function benchRecipe(name) {
    if (table) return craft(name, table)
    if (count('crafting_table')) return place('crafting_table')
    return planks(4) ? craft('crafting_table') : wood()
  }
  if (supply < 3 && count('wheat') >= 3) return benchRecipe('bread')
  const wool = items.find(i => i.name.endsWith('_wool') && count(i.name) >= 3)
  if (wool && !has(/_bed$/) && !find(/_bed$/, 14)) {
    return planks(3) ? benchRecipe(wool.name.replace(/_wool$/, '_bed')) : wood()
  }

  const pick = has(/_pickaxe$/)
  const tools = [
    [!pick, 'wooden_pickaxe', 3, 2],
    [!has(/^(stone|iron|diamond|netherite)_pickaxe$/), 'stone_pickaxe', 3, 2],
    [!has(/_axe$/), 'stone_axe', 3, 2],
    [!has(/_sword$/), 'stone_sword', 2, 1]
  ]
  const needed = tools.find(([missing]) => missing)
  if (supply < 3 && pick) {
    const food = forage()
    if (food) return food
  }
  function rock() {
    return find(/^stone$/, 16, b => {
      const p = b.position
      if (p.equals(pos.floored().minus(up)) || Math.abs(p.y - pos.y) > 3) return false
      return [up, ...sides].some(dir => bot.blockAt(p.plus(dir))?.name === 'air')
    }, 512)
  }
  const chest = options.memory?.point('chest')
  if (options.task && chest && !blocked.has('withdraw') && pos.distanceTo(chest) < 16 && bot.blockAt(chest)?.name === 'chest') {
    return { kind: 'withdraw', key: 'withdraw', block: bot.blockAt(chest), name: options.task.item,
      amount: options.task.amount - count(options.task.item) }
  }
  if (options.task?.item === 'cobblestone' && pick) {
    const stone = rock()
    return stone ? dig(stone) : explore
  }
  if (!needed && options.mine && task && !count('torch') && (count('coal') || count('charcoal')) && count('stick')) {
    return craft('torch')
  }
  if (!needed) {
    if (options.memory) {
      const job = camp(bot, { ...options, blocked }, {
        items, wood, count, has, planks, craft, benchRecipe, dig, place, find, rock
      })
      if (options.mine && options.task && job?.kind === 'explore') {
        return tunnel(bot, options.task, blocked) || job
      }
      if (job) return job
    }
    return supply < 3 ? explore : { kind: 'rest' }
  }
  const [, name, amount, sticks] = needed
  if (count('stick') < sticks) return planks(2) ? craft('stick') : wood()
  if (!pick && !planks(amount)) return wood()
  if (pick && count('cobblestone') < amount) {
    const stone = rock()
    return stone ? dig(stone) : explore
  }
  return benchRecipe(name)
}

export function defense(bot, target) {
  if (target.type === 'player' || !['zombie', 'husk', 'zombie_villager', 'drowned'].includes(target.name) ||
      bot.health < 14 || bot.food < 10 || bot.entity.position.distanceTo(target.position) > 2.9) return
  const weapon = bot.inventory.items().find(i => i.name.endsWith('_sword'))
  if (weapon && visible(bot, target)) return { kind: 'defend', weapon, target }
}

function visible(bot, target) {
  const start = bot.entity.position.offset(0, bot.entity.eyeHeight, 0)
  const delta = target.position.offset(0, target.height / 2, 0).minus(start)
  return !bot.world.raycast(start, delta.normalize(), delta.norm())
}

function placement(bot, bed, memory) {
  const feet = bot.entity.position.floored()
  for (const dir of sides) {
    const p = feet.plus(dir)
    const home = memory?.point('home') || memory?.point('site')
    if (home && [0, 1, 2, 3].some(z => home.offset(0, 0, z).equals(p))) continue
    const clear = at => bot.blockAt(at)?.name === 'air' && bot.blockAt(at.minus(up))?.boundingBox === 'block'
    if (clear(p) && (!bed || clear(p.plus(dir)))) return bot.blockAt(p.minus(up))
  }
  throw new Error('Tidak ada tempat datar')
}

export async function perform(bot, job, signal) {
  const pos = () => bot.entity.position
  const check = () => signal.throwIfAborted()
  const pause = ms => delay(ms, undefined, { signal })
  async function approach(p, range) {
    if (pos().distanceTo(p) > range) {
      await bot.pathfinder.goto(new GoalNear(...p.floored().toArray(), range))
      check()
    }
    if (pos().distanceTo(p) > range + 0.8) throw new Error('Di luar jangkauan')
  }
  const { block, name, table, target } = job
  check()
  switch (job.kind) {
    case 'hotbar':
      return bot.moveSlotItem(job.item.slot, job.slot)
    case 'discard':
      return bot.tossStack(job.junk)
    case 'withdraw': {
      await approach(block.position, 2)
      check()
      const chest = await bot.openContainer(block)
      try {
        check()
        const item = chest.containerItems().find(i => i.name === job.name)
        if (!item) throw new Error('Stok tidak ada')
        await chest.withdraw(item.type, item.metadata, Math.min(job.amount, item.count))
      } finally { await chest.close() }
      return
    }
    case 'deliver':
      await approach(target.position, 2)
      return handOver(bot, job, signal)
    case 'travel':
      await bot.pathfinder.goto(new navigation.goals.GoalBlock(...job.point.toArray()))
      check()
      if (!pos().floored().equals(job.point)) throw new Error('Jalur terhalang')
      return
    case 'build':
      return build(bot, job, signal)
    case 'store':
    case 'smelt':
    case 'garden':
    case 'farm':
      await approach(block.position, 2)
      check()
      if (bot.blockAt(block.position)?.name !== block.name) throw new Error('Target berubah')
      if (job.kind === 'store') return store(bot, job, signal)
      if (job.kind === 'smelt') return smelt(bot, job, signal)
      if (job.kind === 'garden') return plant(bot, job, signal)
      return replant(bot, block, signal)
    case 'defend':
      return duel(bot, job, signal, visible)
    case 'eat':
      return bot.autoEat.eat({ food: job.food, equipOldItem: false })
    case 'explore': {
      const angle = Math.random() * Math.PI * 2
      const p = pos().offset(Math.cos(angle) * 14, 0, Math.sin(angle) * 14)
      return bot.pathfinder.goto(new GoalNearXZ(Math.floor(p.x), Math.floor(p.z), 3))
    }
    case 'pickup':
      await approach(target.position, 1)
      await pause(600)
      if (target.isValid) throw new Error('Item belum terambil')
      return
    case 'harvest': {
      await approach(block.position, 2)
      check()
      const bush = bot.blockAt(block.position)
      if (bush?.name === 'sweet_berry_bush' && Number(bush.getProperties().age) >= 2) {
        await bot.activateBlock(bush)
        await pause(600)
        if (Number(bot.blockAt(block.position)?.getProperties().age) >= 2) {
          throw new Error('Panen gagal')
        }
      }
      return
    }
    case 'dig': {
      if (!bot.canDigBlock(block)) await approach(block.position, 2)
      check()
      const current = bot.blockAt(block.position)
      if (current?.name !== block.name || !bot.canDigBlock(current) ||
          current.position.equals(pos().floored().minus(up))) {
        throw new Error('Blok tidak aman atau terhalang')
      }
      await bot.tool.equipForBlock(current, { requireHarvest: true })
      check()
      if (bot.heldItem?.maxDurability - bot.heldItem?.durabilityUsed <= 5) {
        const spare = bot.inventory.items().find(i => i.name.endsWith('_pickaxe') &&
          i.maxDurability - i.durabilityUsed > 5 && current.canHarvest(i.type))
        if (spare) await bot.equip(spare, 'hand')
      }
      check()
      if ((job.mining || current.name.endsWith('_ore')) && !safeCut(bot, current.position)) throw new Error('Galian berisiko')
      await bot.dig(current, true, 'raycast')
      await pause(500)
      return
    }
    case 'craft': {
      if (table) {
        await approach(table.position, 3)
        const eyes = pos().offset(0, bot.entity.eyeHeight, 0)
        const aim = table.position.offset(0.5, 0.5, 0.5).minus(eyes)
        const hit = bot.world.raycast(eyes, aim.normalize(), 4.5)
        if (hit?.name !== 'crafting_table' || !hit.position.equals(table.position)) {
          throw new Error('Meja tidak terjangkau')
        }
      }
      check()
      const id = bot.registry.itemsByName[name].id
      const [recipe] = bot.recipesFor(id, null, 1, table)
      if (!recipe) throw new Error('Resep belum tersedia: ' + name)
      return bot.craft(recipe, 1, table)
    }
    case 'place': {
      const base = placement(bot, name.endsWith('_bed'), job.memory)
      await bot.equip(bot.inventory.items().find(i => i.name === name), 'hand')
      check()
      await bot.placeBlock(base, up)
      const p = base.position.plus(up)
      if (['chest', 'furnace'].includes(name) && bot.blockAt(p)?.name === name) {
        job.memory?.save({ [name]: p.toArray() })
      }
      return
    }
    case 'sleep':
      await approach(block.position, 2)
      check()
      if (bot.game.dimension === 'overworld') await bot.sleep(block)
      return
    case 'hunt': {
      const weapon = bot.inventory.items().find(i => /_(sword|axe)$/.test(i.name))
      if (weapon) await bot.equip(weapon, 'hand')
      check()
      bot.pathfinder.setGoal(new GoalFollow(target, 1), true)
      while (canHunt(target, bot.registry)) {
        if (pos().distanceTo(target.position) < 2.8 && visible(bot, target)) {
          await bot.lookAt(target.position.offset(0, target.height / 2, 0), true)
          check()
          if (canHunt(target, bot.registry)) bot.attack(target)
          await pause(1100)
        } else await pause(200)
      }
      return
    }
  }
}
