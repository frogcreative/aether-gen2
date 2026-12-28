import navigation from 'mineflayer-pathfinder'
import { setTimeout as sleep } from 'node:timers/promises'

const dry = new Set(['grass_block', 'stone', 'sand', 'dirt', 'gravel', 'clay', 'sandstone', 'mud', 'snow_block'])
export function shore(bot, skip) {
  const here = bot.entity.position.floored()
  let best, distance = Infinity
  for (let radius = 1; radius <= 24; radius++) {
    for (let i = -radius; i < radius; i++) {
      for (const [x, z] of [[i,radius], [radius,-i], [-i,-radius], [-radius,i]]) {
        if (x*x + z*z >= distance) continue
        for (const y of [0, -1, 1]) {
          const p = here.offset(x, y, z)
          if (dry.has(bot.blockAt(p)?.name) && bot.blockAt(p.offset(0,1,0))?.name === 'air' &&
              bot.blockAt(p.offset(0,2,0))?.name === 'air' && p.toString() !== skip) {
            best = p.offset(0.5, 1, 0.5)
            distance = x*x + z*z
            break
          }
        }
      }
    }
    if (distance <= (radius + 1) ** 2) break
  }
  return best
}

export async function swim(bot, memory, signal, target) {
  const here = bot.entity.position.clone()
  const close = target && here.distanceTo(target.position) <= 2.4
  const beach = !target || memory.fails ? shore(bot, memory.skip) : undefined
  const destination = beach || target?.position || here.offset(10 * Math.cos(memory.angle), 0, 10 * Math.sin(memory.angle))
  try {
    bot.setControlState('jump', true)
    if (close) {
      await sleep(500, undefined, { signal })
      return
    }
    await bot.lookAt(destination, true)
    signal.throwIfAborted()
    bot.setControlState('forward', true)
    for (let i = 0; i < 16 && bot.entity.isInWater; i++) {
      if (target && bot.entity.position.distanceTo(target.position) <= 2.4) break
      await sleep(200, undefined, { signal })
    }
    if (!target && bot.entity.isInWater && here.distanceTo(bot.entity.position) < 1.5) {
      memory.skip = beach?.floored().offset(0,-1,0).toString()
      memory.angle += Math.PI / 2
      throw new Error('Jalur renang terhalang')
    }
  } finally {
    bot.setControlState('forward', false)
    bot.setControlState('jump', false)
  }
}

export async function explore(bot, memory, signal) {
  const start = bot.entity.position.clone()
  for (const [radius, turn] of [[12,0], [8,1.57], [6,-1.57], [4,3.14]]) {
    const angle = memory.angle + turn
    const p = start.offset(Math.cos(angle)*radius, 0, Math.sin(angle)*radius).floored()
    const goal = new navigation.goals.GoalNearXZ(p.x, p.z, 2)
    const route = bot.pathfinder.getPathTo(bot.pathfinder.movements, goal, 35)
    if (route.status !== 'success' || !route.path.length) continue
    signal.throwIfAborted()
    await bot.pathfinder.goto(goal)
    if (start.distanceTo(bot.entity.position) < 1) break
    memory.angle = angle
    return
  }
  throw new Error('Belum ada jalur eksplorasi yang terjangkau')
}
