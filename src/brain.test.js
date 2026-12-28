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
