import mineflayer from 'mineflayer'
import navigation from 'mineflayer-pathfinder'
import { parse, clarify, decide } from './brain.js'

const env = process.env
const players = new Set(env.PLAYERS?.split(',').map(name => name.trim()).filter(Boolean))
if (!players.size) throw new Error('Isi PLAYERS di .env dengan nama pemain.')
const bot = mineflayer.createBot({
  host: env.MC_HOST || 'localhost', port: Number(env.MC_PORT || 25565),
  username: env.MC_USERNAME || 'Aether', auth: env.MC_AUTH || 'offline',
  profilesFolder: '.auth'
})
const { pathfinder, Movements, goals } = navigation
bot.loadPlugin(pathfinder)

const meals = new Set(['bread', 'cooked_beef', 'cooked_porkchop', 'cooked_chicken',
  'baked_potato', 'carrot', 'apple', 'golden_carrot', 'cooked_mutton'])
const threats = new Set(['creeper', 'zombie', 'skeleton', 'witch', 'drowned',
  'husk', 'pillager', 'vindicator', 'warden', 'cave_spider', 'zombie_villager'])
let timer, order, movingTo, eating = false, nextMeal = 0, nextAI = 0, revision = 0
let state = 'idle'

function halt() {
  if (movingTo) bot.pathfinder.setGoal(null)
  movingTo = undefined
}

async function tick() {
  if (!bot.entity || bot.health <= 0) return
  const pos = bot.entity.position
  const danger = bot.nearestEntity(e => threats.has(e.name) && pos.distanceTo(e.position) < 7)
  const food = bot.inventory.items().find(item => meals.has(item.name))
  const target = order && bot.players[order.player]?.entity
  if (eating) {
    if (danger) bot.deactivateItem()
    return
  }
  state = decide({ danger, hungry: bot.food <= 16 && Date.now() >= nextMeal,
    food, order: order?.action, visible: target })
  if (state === 'escape') {
    if (movingTo !== danger || !bot.pathfinder.isMoving()) {
      bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalNear(
        ...danger.position.floored().toArray(), 9)))
      movingTo = danger
    }
  } else if (state === 'eat') {
    halt()
    eating = true
    try {
      await bot.equip(food, 'hand')
      await bot.consume()
    } finally {
      eating = false
      nextMeal = Date.now() + 2000
    }
  } else if (state === 'follow' || state === 'come') {
    if (state === 'come' && pos.distanceTo(target.position) <= 2.5) {
      halt()
      order = undefined
      bot.chat('Aku sudah sampai.')
    } else if (movingTo !== target) {
      bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true)
      movingTo = target
    }
  } else halt()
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
  if (!['stop', 'follow', 'come'].includes(action)) {
    return bot.chat('Coba: Aether ikut aku / sini / stop / status / tas')
  }
  revision++
  halt()
  order = action === 'stop' ? undefined : { action, player }
  bot.chat(!order ? 'Perintah dibatalkan.' : action === 'come' ? 'Aku ke sana.' : 'Aku ikut ' + player)
})

function reset() {
  clearInterval(timer)
  timer = order = undefined
  revision++
  halt()
}
bot.on('spawn', () => {
  reset()
  const moves = new Movements(bot)
  moves.canDig = false
  moves.allow1by1towers = false
  moves.scafoldingBlocks = []
  moves.allowParkour = false
  bot.pathfinder.setMovements(moves)
  timer = setInterval(() => tick().catch(err => console.warn(err.message)), 500)
  console.log('Aether siap.')
})
bot.on('death', reset)
bot.on('end', reset)
bot.on('error', err => console.error(err.message))
bot.on('kicked', reason => console.warn('Kicked', reason))
