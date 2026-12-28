import { Vec3 } from 'vec3'

const faces = [new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(1, 0, 0),
  new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]
const terrain = /^(stone|dirt|grass_block|andesite|granite|diorite|tuff|deepslate|(?:deepslate_)?(?:coal|iron|diamond)_ore)$/

export function safeCut(bot, p) {
  if (p.equals(bot.entity.position.floored().offset(0, -1, 0))) return false
  return faces.every(dir => {
    const b = bot.blockAt(p.plus(dir))
    return b && !/lava|water|gravel|sand$|concrete_powder|magma_block/.test(b.name) &&
      !b.getProperties?.().waterlogged
  })
}

export function route(start, depth) {
  const path = [start]
  for (let n = 1; n <= depth; n++) path.push(start.offset(n, -n, 0))
  const end = path.at(-1)
  for (const sign of [-1, 1]) {
    for (let n = 1; n <= 6; n++) path.push(end.offset(0, 0, n * sign))
    path.push(end)
  }
  return path
}

export function tunnel(bot, task, blocked) {
  const feet = bot.entity.position.floored()
  if (task.finished || bot.game.dimension !== 'overworld') return
  if (!task.path) {
    const bottom = (bot.game.minY ?? 0) + 6
    task.preparingIron = task.item === 'diamond' &&
      !bot.inventory.items().some(i => /^(iron|diamond|netherite)_pickaxe$/.test(i.name))
    const level = task.item === 'diamond' && !task.preparingIron ? bottom : Math.max(bottom, 16)
    task.path = route(feet, Math.max(0, Math.min(128, feet.y - level)))
    task.step = 1
  }
  const back = () => {
    task.returning = true
    return ascend(bot, task) || { kind: 'explore' }
  }
  if (blocked.has('tunnel') || bot.food <= 10 || bot.health < 12) return back()
  while (task.path[task.step]?.equals(feet)) task.step++
  const next = task.path[task.step]
  if (!next) return back()
  const previous = task.path[task.step - 1]
  if (!previous.equals(feet)) return { kind: 'travel', point: previous, key: 'tunnel' }
  if (next.distanceTo(feet) > 2) return { kind: 'travel', point: next, key: 'tunnel' }
  const floor = bot.blockAt(next.offset(0, -1, 0))
  if (floor?.boundingBox !== 'block' || !terrain.test(floor.name)) return back()
  for (let h = next.y < feet.y ? 2 : 1; h >= 0; h--) {
    const p = next.offset(0, h, 0)
    const b = bot.blockAt(p)
    if (/^(air|cave_air|torch)$/.test(b?.name)) continue
    if (!terrain.test(b?.name) || !safeCut(bot, p) || blocked.has(p.toString())) return back()
    return { kind: 'dig', block: b, key: p.toString(), mining: true }
  }
  const behind = task.path[task.step - 2]
  if (behind && task.step % 7 === 0 && bot.blockAt(behind)?.name === 'air' &&
      bot.inventory.items().some(i => i.name === 'torch') && !blocked.has('light')) {
    return { kind: 'build', name: 'torch', pos: behind, face: faces[0], key: 'light' }
  }
  return { kind: 'travel', point: next, key: 'tunnel' }
}

export function organize(bot, items, discard) {
  if (discard && bot.inventory.emptySlotCount() < 2) {
    const junk = items.find(i => /^(dirt|gravel|granite|andesite|diorite)$/.test(i.name) && !i.nbt && !i.customName)
    if (junk) return { kind: 'discard', junk, key: 'inventory' }
  }
  for (const [offset, suffix] of ['_sword', '_pickaxe', '_axe'].entries()) {
    const tools = items.filter(i => i.name.endsWith(suffix))
    const rank = i => (i.maxDurability - i.durabilityUsed <= 5 ? -10 : 0) +
      ['wooden', 'golden', 'stone', 'iron', 'diamond', 'netherite'].indexOf(i.name.split('_')[0])
    const slot = bot.QUICK_BAR_START + offset
    const best = tools.sort((a, b) => rank(b) - rank(a) || Number(b.slot === slot) - Number(a.slot === slot))[0]
    if (best && best.slot !== slot) return { kind: 'hotbar', slot, item: best, key: 'inventory' }
  }
}

// Revisit short sections of the known shaft so even a deep mine fits in loaded chunks.
export function ascend(bot, task) {
  const feet = bot.entity.position.floored()
  const path = task.path
  if (!path || task.finished) return
  if (feet.equals(path[0])) {
    task.finished = true
    return
  }
  const shaft = path.filter(p => p.z === path[0].z)
  const nearest = shaft.reduce((a, b) => feet.distanceTo(a) <= feet.distanceTo(b) ? a : b)
  const point = shaft[Math.max(0, shaft.indexOf(nearest) - 6)]
  return { kind: 'travel', point, key: 'ascent' }
}
