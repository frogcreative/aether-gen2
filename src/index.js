import { incoming, addressed } from './incoming.js'
import { explore, swim } from './explore.js'
import { serverConfig, serverSession } from './server.js'
import { ascend } from './mining.js'
import { social, record } from './social.js'
import { request, delivery } from './tasks.js'
import mineflayer from 'mineflayer'
import navigation from 'mineflayer-pathfinder'
import { parse, converse, decide, recover } from './brain.js'
import tool from 'mineflayer-tool'
import armor from 'mineflayer-armor-manager'
import { loader as autoEat } from 'mineflayer-auto-eat'
import { follower } from './movement.js'
import { memoryFor } from './memory.js'
import { defense, meals, plan, perform } from './survival.js'

const env = process.env
const authConfig = serverConfig(env)
const players = new Set(env.PLAYERS?.split(',').map(name => name.trim()).filter(Boolean))
const publicChat = env.PUBLIC_CHAT !== 'false'
const cooldowns = new Map()
console.log('Chat:', publicChat ? 'semua pemain' : 'khusus PLAYERS', '| Groq:', env.GROQ_API_KEY ? 'aktif' : 'tanpa kunci')
const bot = mineflayer.createBot({
  version: authConfig.version,
  host: env.MC_HOST || 'localhost', port: Number(env.MC_PORT || 25565),
  username: env.MC_USERNAME || 'Aether', auth: env.MC_AUTH || 'offline',
  defaultChatPatterns: false, hideErrors: true, profilesFolder: '.auth'
})
const { pathfinder, Movements, goals } = navigation
for (const plugin of [pathfinder, tool.plugin, autoEat, armor]) bot.loadPlugin(plugin)

const guide = follower(bot, env.SMOOTH_FOLLOW !== 'false')
const settings = { large: env.HUT_SIZE === '5', manage: true, mine: env.AUTO_MINE === 'true', discard: env.AUTO_DISCARD === 'true',
  buildHome: env.AUTO_BUILD !== 'false', farm: env.AUTO_FARM === 'true' }
const threats = new Set(['creeper', 'zombie', 'skeleton', 'witch', 'drowned',
  'husk', 'pillager', 'vindicator', 'warden', 'cave_spider', 'zombie_villager',
  'stray', 'ravager', 'slime', 'bogged', 'phantom', 'blaze', 'wither_skeleton'])
const hunt = env.AUTO_HUNT !== 'false'
let autonomous = env.AUTO_SURVIVAL !== 'false'
let timer, order, movingTo, active, nextMeal = 0, nextAI = 0, revision = 0
let state = 'idle'
let nextPlan = 0
const search = { angle: Math.random() * 2 * Math.PI, fails: 0, retry: 0 }
const blocked = new Map()
const session = serverSession(bot, authConfig, window => {
  if (window && active && ['store', 'withdraw', 'smelt', 'craft'].includes(active.kind)) return false
  revision++
  halt()
})
const warn = err => console.warn(session.clean(err.message))

function halt() {
  guide.stop()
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
  controller.kind = job.kind
  active = controller
  state = [job.kind, job.name || job.block?.name || job.target?.name].filter(Boolean).join(' ')
  function postpone() {
    if (!job.key) return
    blocked.set(job.key, Date.now() + 30000)
    if (job.block && job.key === job.block.position.toString()) {
      const failures = [...blocked].filter(([k, until]) => k.startsWith('(') && until > Date.now()).slice(-24)
      settings.memory.save({ failures })
    }
  }
  const timeout = setTimeout(() => {
    postpone()
    halt()
  }, job.kind === 'smelt' ? 30000 : 18000)
  try {
    if (job.kind === 'swim') await swim(bot, search, controller.signal, job.target)
    else if (job.kind === 'explore') await explore(bot, search, controller.signal)
    else await perform(bot, job, controller.signal)
    if (!controller.signal.aborted) search.fails = search.retry = 0
    if (job.kind === 'deliver' && settings.task === job.task) {
      blocked.set('pickup', Date.now() + 10000)
      record(settings.memory, job.task, true)
      settings.task = undefined
      autonomous = job.task.resume
      bot.chat('Sudah kujatuhkan ' + job.task.amount + ' ' + job.task.item + ' di dekat ' + job.task.player)
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      if (['explore', 'swim'].includes(job.kind)) {
        search.angle += 2.4
        const seconds = Math.min(30, 2 ** ++search.fails)
        search.retry = Date.now() + seconds * 1000
        if (search.fails <= 3 || search.fails % 5 === 0) console.warn(state, session.clean(err.message), 'Coba lagi dalam', seconds, 'detik.')
      } else console.warn(state, session.clean(err.message))
      postpone()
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
  if (session.blocked()) return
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
    const fight = (autonomous || order?.action === 'follow') && env.AUTO_DEFEND !== 'false' && defense(bot, danger)
    if (fight && !bot.nearestEntity(e => e !== danger && threats.has(e.name) && pos.distanceTo(e.position) < 7)) {
      if (!active) {
        halt()
        return run(fight)
      }
      if (!state.startsWith('defend ')) halt()
      return
    }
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
  if (bot.entity.isInWater && ((autonomous && bot.game.gameMode === 'survival') || order)) {
    guide.stop()
    if (Date.now() < search.retry) {
      state = 'surface'
      bot.setControlState('jump', true)
      return
    }
    const destination = order?.action === 'home' ? undefined : target
    if (order?.action === 'come' && destination && pos.distanceTo(destination.position) <= 2.4) {
      order = undefined
      bot.chat('Aku sudah sampai.')
    }
    return run({ kind: 'swim', target: destination })
  }
  if (order?.action === 'home') {
    const point = settings.memory.point('home')
    if (!point || pos.floored().equals(point) || blocked.has('home')) {
      order = undefined
      state = 'idle'
      bot.chat(point && pos.floored().equals(point) ? 'Aku sudah di rumah.' : 'Jalur pulang terhalang.')
      return
    }
    return run({ kind: 'travel', key: 'home', point })
  }
  if (priority === 'follow' || priority === 'come') {
    state = priority
    if (priority === 'come' && pos.distanceTo(target.position) <= 2.5) {
      halt()
      order = undefined
      bot.chat('Aku sudah sampai.')
    } else guide.follow(target)
    return
  }
  if (movingTo || state === 'follow' || state === 'come') halt()
  if (order || !autonomous || bot.game.gameMode !== 'survival') {
    state = priority
    return
  }
  if (Date.now() < Math.max(nextPlan, search.retry)) return
  nextPlan = Date.now() + 3000
  for (const [key, until] of blocked) if (until < Date.now()) blocked.delete(key)
  const task = settings.task
  function abandon() {
    record(settings.memory, task, false)
    settings.task = undefined
    autonomous = task.resume
    state = 'idle'
    bot.chat('Pencarian terhenti. Belum menemukan jalur atau bahan yang aman.')
  }
  if (task && Date.now() > task.deadline) return abandon()
  let ready = task && delivery(bot, task)
  if (ready && task.path && !task.finished) {
    ready = ascend(bot, task) || ready
  }
  if (ready && blocked.has(ready.key)) { state = 'wait'; return }
  let job = ready || plan(bot, blocked, hunt, settings)
  if (task && !ready) {
    task.misses = job.kind === 'explore' || blocked.has(job.key) ? task.misses + 1 : 0
    if (task.misses === 4 && !task.advised && env.GROQ_API_KEY && Date.now() >= nextAI) {
      task.advised = true
      nextAI = Date.now() + 10000
      nextPlan = Date.now() + 6500
      const choice = await recover(task, env.GROQ_API_KEY, env.GROQ_MODEL || 'llama-3.1-8b-instant')
        .catch(() => 'explore')
      if (session.blocked() || settings.task !== task || active || !timer || state === 'escape' || state === 'surface') return
      if (choice === 'return') job = { kind: 'travel', point: task.origin, key: 'return' }
      if (choice === 'pause') task.misses = 8
    }
    if (task.misses >= 8) return abandon()
  }
  if (job.key === 'ascent' && blocked.has(job.key)) { state = 'wait'; return }
  if (blocked.has(job.key)) job = { kind: 'explore' }
  if (job.kind === 'rest' || job.kind === 'full') {
    state = job.kind
    if (state === 'rest' && Math.random() < 0.4) await bot.look(bot.entity.yaw + Math.random() - 0.5, Math.random() * 0.3 - 0.15)
    return
  }
  return run(job)
}

bot.on('messagestr', (raw, source, original, sender) => {
  const line = incoming(bot, raw, source, original, sender)
  if (line) bot.emit('chat', ...line)
  else if (env.CHAT_DEBUG === 'true' && addressed(raw, bot.username)) {
    console.log('[chat] Panggilan tanpa format pengirim yang dikenali:', source)
  }
})

bot.on('chat', async (player, message) => {
  if (!timer || player === bot.username || !/^[.\w-]{1,32}$/.test(player)) return
  const trusted = players.has(player) || players.has('*')
  const text = addressed(message, bot.username)
  if (!text || (!publicChat && !trusted)) return
  if (env.CHAT_DEBUG === 'true') console.log('[chat]', player, session.blocked() ? 'tertahan login/menu' : 'diterima')
  if (session.blocked() || [authConfig.password, env.GROQ_API_KEY].some(secret => secret && message.includes(secret)) ||
      /\/(?:login|register|reg|l)\b|gsk_/i.test(message)) return
  const greeting = social(settings.memory, player, text)
  if (greeting && !/^(hai|halo|hello|hi)$/i.test(text)) return bot.chat(greeting)
  const task = request(text, player, bot.entity?.position)
  let action = task ? 'survival' : parse(text)
  const say = reply => bot.chat(player + ', ' + reply)
  if (!action) {
    const fallback = greeting || 'Aku bisa bantu. Coba Aether sini, ikut aku, status atau stop.'
    if (!env.GROQ_API_KEY) return bot.chat(fallback)
    const now = Date.now()
    if (now < (cooldowns.get(player) || 0) || now < nextAI) return say('Sebentar, coba lagi beberapa detik ya.')
    for (const [name, until] of cooldowns) if (until <= now) cooldowns.delete(name)
    cooldowns.set(player, now + 5000)
    nextAI = now + 2000
    const current = revision
    try {
      const result = await converse(text, env.GROQ_API_KEY, env.GROQ_MODEL || 'llama-3.1-8b-instant', fetch, state)
      if (!timer || session.blocked() || current !== revision) return
      action = result.action
      if (!action) return result.reply ? say(result.reply) : bot.chat(fallback)
    } catch (err) {
      warn(err)
      if (timer && !session.blocked() && current === revision) say('AI belum bisa menjawab. Coba lagi nanti.')
      return
    }
  }
  if (!trusted && (task || ['inventory', 'home', 'survival'].includes(action))) {
    return say('Akses tugas, tas, rumah dan survival diatur lewat PLAYERS.')
  }
  if (!trusted && settings.task && ['follow', 'come', 'stop'].includes(action)) return say('Aku masih mengerjakan pesanan.')
  if (!trusted && action === 'help') return say('Coba Aether sini, ikut aku, status, stop, atau tanya apa saja.')
  if (action === 'status') return bot.chat('HP ' + bot.health + ', makanan ' + bot.food + ', aksi ' + state + (settings.task ? ' untuk ' + settings.task.amount + ' ' + settings.task.item : ''))
  if (action === 'inventory') {
    const items = bot.inventory.items().map(i => i.count + ' ' + i.name)
    return bot.chat('Tas: ' + (items.join(', ').slice(0, 200) || 'kosong'))
  }
  if (action === 'home' && !settings.memory.point('home')) return bot.chat('Belum ada pondok.')
  if (!['stop', 'follow', 'come', 'survival', 'home'].includes(action)) {
    return bot.chat('Coba: Aether cari 10 besi / riwayat / survival / pulang / ikut aku / sini / stop / status / tas')
  }
  revision++
  halt()
  if (bot.isSleeping) bot.wake().catch(warn)
  if (task) {
    task.resume = settings.task?.resume ?? autonomous
    task.deadline = Date.now() + 30 * 60000
  }
  search.fails = search.retry = 0
  settings.task = task
  autonomous = action === 'survival'
  order = ['follow', 'come', 'home'].includes(action) ? { action, player } : undefined
  if (action === 'home') {
    blocked.delete('home')
    return bot.chat('Aku pulang.')
  }
  if (autonomous) {
    nextPlan = 0
    return bot.chat(task ? 'Aku cari ' + task.amount + ' ' + task.item : 'Mode survival aktif.')
  }
  bot.chat(!order ? 'Perintah dibatalkan.' : action === 'come' ? 'Aku ke sana.' : 'Aku ikut ' + player)
})

function reset() {
  clearInterval(timer)
  if (settings.task) autonomous = settings.task.resume
  timer = order = settings.task = undefined
  revision++
  halt()
  blocked.clear()
  cooldowns.clear()
  search.fails = search.retry = 0
  search.skip = undefined
  state = 'idle'
}
bot.on('login', () => console.log('Protokol Minecraft Java:', bot.version))
bot.on('spawn', () => {
  reset()
  settings.memory = memoryFor([env.MC_HOST || 'localhost', env.MC_PORT || '25565',
    bot.username, bot.game?.dimension])
  for (const [key, until] of settings.memory.data.failures || []) {
    if (until > Date.now()) blocked.set(key, until)
  }
  const moves = new Movements(bot)
  moves.canDig = false
  moves.canOpenDoors = false
  moves.allow1by1towers = false
  moves.scafoldingBlocks = []
  moves.allowParkour = env.PARKOUR === 'true'
  moves.allowSprinting = true
  bot.pathfinder.setMovements(moves)
  bot.armorManager.equipAll().catch(warn)
  nextPlan = Date.now() + 1500
  timer = setInterval(() => tick().catch(warn), 500)
  console.log(session.blocked() ? 'Menunggu autentikasi atau dialog server.' : 'Aether siap.')
})
bot.on('death', reset)
bot.on('end', reset)
bot.on('error', warn)
bot.on('kicked', reason => console.warn('Kicked', authConfig.password ? '(alasan disembunyikan)' : reason))
