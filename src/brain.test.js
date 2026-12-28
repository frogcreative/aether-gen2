import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import mineflayer from 'mineflayer'
import { parse, decide, clarify } from './brain.js'

test('local commands', () => {
  assert.equal(parse('Tolong ikutin gw!'), 'follow')
  assert.equal(parse('ke sini'), 'come')
  assert.equal(parse('jangan ikut'), undefined)
})
test('survival takes priority and orders resume', () => {
  const situation = { danger: true, hungry: true, food: {}, order: 'follow', visible: true }
  assert.equal(decide(situation), 'escape')
  situation.danger = false
  assert.equal(decide(situation), 'eat')
  situation.hungry = false
  assert.equal(decide(situation), 'follow')
  situation.visible = false
  assert.equal(decide(situation), 'wait')
})
function reply(action) {
  return Response.json({ choices: [{ message: { content: JSON.stringify({ action }) } }] })
}
test('only known actions from Groq are accepted', async () => {
  const ask = action => clarify('test', 'fake', 'model', async () => reply(action))
  assert.equal(await ask('come'), 'come')
  assert.equal(await ask('/op Steve'), undefined)
  assert.equal(await ask('constructor'), undefined)
})
test('stop overrides pending Groq decision and local commands skip API', async t => {
  process.env.PUBLIC_CHAT = 'false'
  process.env.PLAYERS = 'Steve'
  process.env.GROQ_API_KEY = 'fake'
  const bot = new EventEmitter()
  bot.loadPlugin = () => {}
  bot.armorManager = { async equipAll() {} }
  bot.registry = (await import('minecraft-data')).default('1.21.4')
  bot.pathfinder = { setMovements() {} }
  const log = []
  bot.chat = text => log.push(text)
  t.mock.method(mineflayer, 'createBot', () => bot)
  let resolve
  const api = t.mock.method(globalThis, 'fetch', () => new Promise(r => { resolve = r }))
  await import('./index.js')
  t.after(() => bot.emit('end'))
  bot.emit('spawn')
  bot.emit('chat', 'Alex', 'Aether abc')
  bot.emit('chat', 'Steve', 'Aether sini')
  assert.equal(api.mock.callCount(), 0)
  bot.emit('chat', 'Steve', 'Aether buntuti saya')
  bot.emit('chat', 'Steve', 'Aether stop')
  resolve(reply('follow'))
  await new Promise(r => setImmediate(r))
  assert.deepEqual(log, ['Aku ke sana.', 'Perintah dibatalkan.'])
})

test('public ranked chat reaches Groq while inventory stays private', async t => {
  delete process.env.PUBLIC_CHAT
  process.env.PLAYERS = ''
  process.env.GROQ_API_KEY = 'fake'
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b'
  const bot = new EventEmitter()
  bot.username = 'Botku'
  bot.loadPlugin = () => {}
  bot.armorManager = { async equipAll() {} }
  bot.registry = (await import('minecraft-data')).default('1.21.4')
  bot.pathfinder = { setMovements() {} }
  const log = []
  bot.chat = text => log.push(text)
  t.mock.method(mineflayer, 'createBot', () => bot)
  const api = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: '{"action":"chat","reply":"Aku Aether!"}' } }] }))
  await import('./index.js?public')
  t.after(() => bot.emit('end'))
  bot.emit('spawn')
  const chat = line => bot.emit('messagestr', '[MEMBER] ' + line, 'system')
  chat('.Alex: halo dunia')
  chat('Botku: Aku Aether!')
  chat('.Alex: Aether /login rahasia')
  assert.equal(api.mock.callCount(), 0)
  chat('.Alex: halo @Aether kamu siapa?')
  await new Promise(r => setImmediate(r))
  assert.deepEqual(log, ['.Alex, Aku Aether!'])
  chat('.Alex: Aether halo')
  assert.match(log.pop(), /Sebentar/)
  assert.equal(api.mock.callCount(), 1)
  chat('.Alex: follow me aether')
  assert.equal(log.pop(), 'Aku ikut .Alex')
  chat('Sam: Botku tas')
  assert.match(log.pop(), /PLAYERS/)
  bot.uuidToUsername = { uuid: 'Sam' }
  bot.emit('messagestr', 'Aether sini', 'chat', {}, 'uuid')
  assert.equal(log.pop(), 'Aku ke sana.')
})
