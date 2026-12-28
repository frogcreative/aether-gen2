const materials = new Map([
  ['iron', 'iron_ingot'], ['besi', 'iron_ingot'], ['iron_ingot', 'iron_ingot'],
  ['diamond', 'diamond'], ['berlian', 'diamond'], ['cobblestone', 'cobblestone'], ['batu', 'cobblestone']
])

export function request(text, player, position) {
  const match = /^(?:tolong )?(?:cari|cariin|carikan|ambil|kumpulkan|gather) (?:gw |gue |aku )?(\d+) (\w+)[.!?]*$/.exec(text.toLowerCase().trim())
  if (!match || !materials.has(match[2]) || +match[1] < 1 || +match[1] > 64) return
  return { player, item: materials.get(match[2]), amount: +match[1], origin: position.floored(), misses: 0 }
}

export function delivery(bot, task) {
  const held = bot.inventory.items().filter(i => i.name === task.item)
  if (held.reduce((total, i) => total + i.count, 0) < task.amount) return
  const target = bot.players[task.player]?.entity
  if (!target) {
    if (bot.entity.position.distanceTo(task.origin) <= 3) return { kind: 'rest' }
    return { kind: 'travel', point: task.origin, key: 'return' }
  }
  return { kind: 'deliver', target, task, key: 'deliver' }
}

export async function handOver(bot, job, signal) {
  const { target, task } = job
  const check = () => {
    signal.throwIfAborted()
    if (!target.isValid || bot.players[task.player]?.entity !== target ||
        bot.entity.position.distanceTo(target.position) > 3) throw new Error('Pemain di luar jangkauan')
  }
  check()
  await bot.lookAt(target.position.offset(0, 1, 0))
  check()
  const item = bot.inventory.items().find(i => i.name === task.item)
  await bot.toss(item.type, null, task.amount)
}
