import navigation from 'mineflayer-pathfinder'
import movement from 'mineflayer-movement'

const unsafe = new Set(['cactus', 'magma_block', 'campfire', 'soul_campfire', 'powder_snow'])

// Movement owns forward only on short, level approaches. The pathfinder owns all other routes.
export function follower(bot, enabled) {
  if (enabled) bot.loadPlugin(movement.plugin)
  let following, steering, previous, retryAt = 0

  function stop() {
    if (steering) {
      bot.setControlState('forward', false)
      if (bot.getControlState?.('sprint')) bot.setControlState('sprint', false)
    }
    if (following) bot.pathfinder.setGoal(null)
    steering = following = previous = undefined
  }

  function safe(yaw) {
    const origin = bot.entity.position
    for (let d = 0.4; d <= 3.2; d += 0.4) {
      for (const side of [-0.31, 0.31]) {
        const p = origin.offset(-Math.sin(yaw) * d + side * Math.cos(yaw), 0,
          -Math.cos(yaw) * d - side * Math.sin(yaw)).floored()
        const floor = bot.blockAt(p.offset(0, -1, 0))
        if (floor?.boundingBox !== 'block' || unsafe.has(floor.name) ||
            bot.blockAt(p)?.name !== 'air' || bot.blockAt(p.offset(0, 1, 0))?.name !== 'air') return false
      }
    }
    return true
  }

  function follow(target) {
    const pos = bot.entity.position
    const dist = pos.distanceTo(target.position)
    if (dist <= 2.4) return stop()
    if (steering && pos.distanceTo(previous) < 0.2) retryAt = Date.now() + 3000
    if (enabled && dist <= 8 && pos.y === target.position.y && bot.entity.onGround && Date.now() >= retryAt) {
      const m = bot.movement
      m.setGoal(m.goals.Default)
      m.heuristic.get('danger').radius(4)
      m.heuristic.get('distance').radius(4)
      m.heuristic.get('proximity').target(target.position)
      const yaw = m.getYaw(360, 17, 1)
      const direct = Math.atan2(pos.x - target.position.x, pos.z - target.position.z)
      if (Math.cos(yaw - direct) > 0.85 && safe(yaw)) {
        if (following) stop()
        steering = true
        previous = pos.clone()
        bot.look(yaw, 0, false).catch(() => stop())
        if (bot.food != null) bot.setControlState('sprint', dist > 6 && bot.food > 12)
        bot.setControlState('forward', true)
        return
      }
    }
    if (following !== target) {
      stop()
      following = target
      bot.pathfinder.setGoal(new navigation.goals.GoalFollow(target, 2), true)
    }
  }

  return { follow, stop }
}
