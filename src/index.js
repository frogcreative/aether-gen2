import mineflayer from 'mineflayer'
import navigation from 'mineflayer-pathfinder'
import { parse, clarify, decide } from './brain.js'
import tool from 'mineflayer-tool'
import armor from 'mineflayer-armor-manager'
import { loader as autoEat } from 'mineflayer-auto-eat'
import { meals, plan, perform } from './survival.js'

const env = process.env
const players = new Set(env.PLAYERS?.split(',').map(name => name.trim()).filter(Boolean))
if (!players.size) console.warn('PLAYERS kosong, perintah chat dinonaktifkan.')
const bot = mineflayer.createBot({
  host: env.MC_HOST || 'localhost', port: Number(env.MC_PORT || 25565),
  username: env.MC_USERNAME || 'Aether', auth: env.MC_AUTH || 'offline',
  profilesFolder: '.auth'
})
const { pathfinder, Movements, goals } = navigation
for (const plugin of [pathfinder, tool.plugin, autoEat, armor]) bot.loadPlugin(plugin)

const threats = new Set(['creeper', 'zombie', 'skeleton', 'witch', 'drowned',
  'husk', 'pillager', 'vindicator', 'warden', 'cave_spider', 'zombie_villager',
  'stray', 'ravager', 'slime', 'bogged', 'phantom', 'blaze', 'wither_skeleton'])
const hunt = env.AUTO_HUNT !== 'false'
let autonomous = env.AUTO_SURVIVAL !== 'false'
let timer, order, movingTo, active, nextMeal = 0, nextAI = 0, revision = 0
let state = 'idle'
let nextPlan = 0
const blocked = new Map()

function halt() {
  if (state === 'surface') bot.setControlState('jump', false)
  if (movingTo || active) bot.pathfinder.setGoal(null)
  movingTo = undefined
  if (!active || active.signal.aborted) return
  active.abort()
  if (bot.targetDigBlock) bot.stopDigging()
  if (bot.autoEat?.isEating) bot.autoEat.cancelEat()
}

async function run(job) {
  const controller = new AbortController()
  active = controller
  state = [job.kind, job.name || job.block?.name || job.target?.name].filter(Boolean).join(' ')
  const timeout = setTimeout(() => {
    if (job.key) blocked.set(job.key, Date.now() + 30000)
    halt()
  }, 18000)
  try {
    await perform(bot, job, controller.signal)
  } catch (err) {
    if (!controller.signal.aborted) {
      console.warn(state, err.message)
      if (job.key) blocked.set(job.key, Date.now() + 30000)
      if (job.table) blocked.set(job.table.position.toString(), Date.now() + 30000)
    }
  } finally {
    clearTimeout(timeout)
    if (!controller.signal.aborted) bot.pathfinder.setGoal(null)
    active = undefined
    nextPlan = Date.now() + 350
    if (job.kind === 'eat') nextMeal = Date.now() + 2000
  }
}

async function tick() {
  if (!bot.entity || bot.health <= 0 || !bot.blockAt(bot.entity.position)) return
  if (bot.isSleeping) {
    state = 'sleep'
    return
  }
  if (bot.entity.isInWater && bot.oxygenLevel < 18) {
    if (state !== 'surface') halt()
    bot.setControlState('jump', true)
    state = 'surface'
    return
  }
  if (state === 'surface') {
    bot.setControlState('jump', false)
    state = 'idle'
  }
  const pos = bot.entity.position
  const danger = bot.nearestEntity(e => threats.has(e.name) &&
    pos.distanceTo(e.position) < (state === 'escape' ? 10 : 7))
  const food = bot.food < 20 && (bot.food <= 16 || bot.health < 18) && meals(bot)[0]
  const target = order && bot.players[order.player]?.entity
  const priority = decide({ danger, hungry: Date.now() >= nextMeal, food, order: order?.action, visible: target })
  if (priority === 'escape') {
    if (state !== 'escape') halt()
    state = 'escape'
    if (movingTo !== danger || !bot.pathfinder.isMoving()) {
      bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalNear(
        ...danger.position.floored().toArray(), 11)))
      movingTo = danger
    }
    return
  }
  if (active) {
    if (priority === 'eat' && state !== 'eat') halt()
    return
  }
  if (state === 'escape') halt()
  if (priority === 'eat') {
    halt()
    return run({ kind: 'eat', food })
  }
  if (priority === 'follow' || priority === 'come') {
    state = priority
    if (priority === 'come' && pos.distanceTo(target.position) <= 2.5) {
      halt()
      order = undefined
      bot.chat('Aku sudah sampai.')
    } else if (movingTo !== target) {
      bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true)
      movingTo = target
    }
    return
  }
  if (movingTo) halt()
  if (order || !autonomous || bot.game.gameMode !== 'survival') {
    state = priority
    return
  }
  if (Date.now() < nextPlan) return
  nextPlan = Date.now() + 3000
  for (const [key, until] of blocked) if (until < Date.now()) blocked.delete(key)
  let job = plan(bot, blocked, hunt)
  if (blocked.has(job.key)) job = { kind: 'explore' }
  if (job.kind === 'rest' || job.kind === 'full') {
    state = job.kind
    return
  }
  return run(job)
}

bot.on('chat', async (player, message) => {
  if (!players.has(player) || player === bot.username || !timer) return
  const match = /^!?aether[,:]?\s+(.+)$/i.exec(message.trim())
  if (!match) return
  const text = match[1]
  let action = parse(text)
  if (!action && env.GROQ_API_KEY && Date.now() >= nextAI) {
    nextAI = Date.now() + 10000
    const current = ++revision
    try {
      action = await clarify(text, env.GROQ_API_KEY, env.GROQ_MODEL || 'llama-3.1-8b-instant')
    } catch (err) {
      console.warn('Groq:', err.message)
    }
    if (current !== revision || !timer) return
  }
  if (action === 'status') return bot.chat('HP ' + bot.health + ', makanan ' + bot.food + ', aksi ' + state)
  if (action === 'inventory') {
    const items = bot.inventory.items().map(i => i.count + ' ' + i.name)
    return bot.chat('Tas: ' + (items.join(', ').slice(0, 200) || 'kosong'))
  }
  if (!['stop', 'follow', 'come', 'survival'].includes(action)) {
    return bot.chat('Coba: Aether survival / ikut aku / sini / stop / status / tas')
  }
  revision++
  halt()
  if (bot.isSleeping) bot.wake().catch(err => console.warn(err.message))
  autonomous = action === 'survival'
  order = ['follow', 'come'].includes(action) ? { action, player } : undefined
  if (autonomous) {
    nextPlan = 0
    return bot.chat('Mode survival aktif.')
  }
  bot.chat(!order ? 'Perintah dibatalkan.' : action === 'come' ? 'Aku ke sana.' : 'Aku ikut ' + player)
})

function reset() {
  clearInterval(timer)
  timer = order = undefined
  revision++
  halt()
  blocked.clear()
  state = 'idle'
}
bot.on('spawn', () => {
  reset()
  const moves = new Movements(bot)
  moves.canDig = false
  moves.allow1by1towers = false
  moves.scafoldingBlocks = []
  moves.allowParkour = false
  bot.pathfinder.setMovements(moves)
  bot.armorManager.equipAll().catch(err => console.warn(err.message))
  nextPlan = Date.now() + 1500
  timer = setInterval(() => tick().catch(err => console.warn(err.message)), 500)
  console.log('Aether siap.')
})
bot.on('death', reset)
bot.on('end', reset)
bot.on('error', err => console.error(err.message))
bot.on('kicked', reason => console.warn('Kicked', reason))
