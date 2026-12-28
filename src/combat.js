import pvp from 'mineflayer-pvp'
import { setTimeout as delay } from 'node:timers/promises'

export const cooldown = weapon => (pvp.getCooldown(weapon) + 1) * 50

export async function duel(bot, { weapon, target }, signal, visible) {
  if (target.type === 'player' || target.name === 'creeper') return
  const pause = ms => delay(ms, undefined, { signal })
  const self = bot.entity
  const shield = bot.inventory.items().find(i => i.name === 'shield')
  if (shield && !bot.inventory.slots[45]) await bot.equip(shield, 'off-hand')
  signal.throwIfAborted()
  await bot.equip(weapon, 'hand')
  signal.throwIfAborted()
  if (!target.isValid) return
  const aim = () => bot.lookAt(target.position.offset(0, target.height / 2, 0))
  await aim()
  signal.throwIfAborted()
  const side = Math.random() < 0.5 ? 'left' : 'right'
  const sign = side === 'left' ? 1 : -1
  const p = self.position.offset(Math.cos(self.yaw) * sign, 0, -Math.sin(self.yaw) * sign).floored()
  const clear = self.onGround && !self.isInWater && !self.isInLava &&
    bot.blockAt(self.position.offset(0, 2, 0))?.name === 'air'
  let guarding = false
  try {
    if (clear && self.position.distanceTo(target.position) < 2.4) {
      bot.setControlState('jump', true)
      await pause(80)
      bot.setControlState('jump', false)
      await pause(250)
    }
    if (!target.isValid || !visible(bot, target) || self.position.distanceTo(target.position) > 3) return
    await aim()
    signal.throwIfAborted()
    if (!target.isValid || self.position.distanceTo(target.position) > 3) return
    bot.attack(target)
    if (bot.inventory.slots[45]?.name === 'shield') {
      bot.activateItem(true)
      guarding = true
    }
    if (clear && ['stone', 'dirt', 'grass_block', 'deepslate'].includes(bot.blockAt(p.offset(0,-1,0))?.name) &&
        bot.blockAt(p)?.name === 'air' && bot.blockAt(p.offset(0,1,0))?.name === 'air') {
      bot.setControlState(side, true)
    }
    await pause(120)
    bot.setControlState(side, false)
    await pause(Math.max(0, cooldown(weapon.name) - 120))
  } finally {
    bot.setControlState('jump', false)
    bot.setControlState(side, false)
    if (guarding) bot.deactivateItem()
  }
}
