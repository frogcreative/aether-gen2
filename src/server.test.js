import { EventEmitter } from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import { serverConfig, serverSession } from './server.js'

function fixture(options = {}, rules = [], interrupt = () => {}) {
  const bot = new EventEmitter()
  const out = []
  const log = []
  bot._client = new EventEmitter()
  bot._client.write = (type, data) => out.push([type, data])
  bot.chat = text => out.push(text)
  bot.clickWindow = async (...args) => out.push(args)
  bot.closeWindow = window => bot.emit('windowClose', window)
  bot.supportFeature = () => false
  const config = serverConfig({ ...options, SERVER_DIALOGS: JSON.stringify(rules) })
  const session = serverSession(bot, config, interrupt, line => log.push(line), false)
  const say = text => bot.emit('messagestr', text, 'system', {}, null)
  const open = (item, type = 'minecraft:generic_9x3') => {
    const window = { type, title: { text: '§aPilih ', extra: [{ text: 'Mode' }] },
      inventoryStart: 2, slots: [null, item, { name: 'diamond' }] }
    bot.currentWindow = window
    bot.emit('windowOpen', window)
    return window
  }
  return { bot, session, out, log, say, open }
}

test('registration and returning login once per connection, no secrets in logs', () => {
  const env = { SERVER_PASSWORD: 'Fake-123' }
  const { session, say, out, log } = fixture(env)
  assert.ok(session.blocked())
  say('§bSilakan daftar: /register <pw> <pw>')
  say('/register <pw> <pw>')
  say('Silakan ketik /login <password>')
  say('Masukkan Fake-123')
  assert.deepEqual(out, ['/register Fake-123 Fake-123', '/login Fake-123'])
  assert.ok(!log.join('').includes('Fake-123'))
  say('Login berhasil!')
  assert.ok(!session.blocked())
  const second = fixture(env)
  second.bot.emit('title', 'Please log in with /login <password>', 'subtitle')
  second.say('You have successfully logged in!')
  second.say('/register <pw> <pw>')
  assert.deepEqual(second.out, ['/login Fake-123'])
  assert.ok(!second.session.blocked())
})

test('reject player text, invalid secret, disabled registration and unknown rules', () => {
  const { bot, say, out, session } = fixture({ SERVER_PASSWORD: 'dummy', SERVER_REGISTER: 'false' })
  bot.emit('messagestr', '/login x', 'chat')
  bot.emit('messagestr', '/login x', 'system', {}, 'uuid')
  say('<Eve> /login x')
  say('/register x x')
  assert.deepEqual(out, [])
  assert.ok(session.blocked())
  assert.throws(() => serverConfig({ SERVER_PASSWORD: 'bad\nvalue' }))
  assert.throws(() => serverConfig({ SERVER_DIALOGS: '{' }))
  assert.throws(() => fixture({}, [{ source: 'system', match: 'test', reply: '/login bad' }]))
  const disabled = fixture()
  disabled.say('/login x')
  assert.deepEqual(disabled.out, [])
})

test('menu requires title, item and slot and never clicks player inventory', async () => {
  const { bot, session, open, out } = fixture({}, [
    { source: 'menu', match: 'Pilih mode', slot: 1, item: 'Survival' }
  ])
  const wrong = open({ name: 'stone', customName: 'Creative' })
  await session.command('pilih 2')
  assert.ok(session.blocked())
  assert.deepEqual(out, [])
  const right = open({ name: 'grass_block', customName: '{"text":"§bSurvival"}' })
  await new Promise(resolve => setImmediate(resolve))
  bot.emit('windowClose', wrong)
  assert.ok(session.blocked())
  bot.emit('windowClose', right)
  assert.ok(!session.blocked())
  open({ name: 'grass_block', customName: 'Survival' })
  assert.deepEqual(out, [[1, 0, 0]])
  await session.command('pilih 1')
  await session.command('tutup')
  assert.equal(out.length, 2)
  assert.ok(!session.blocked())
})

test('exact system and Java dialog rules, sign back and anvil input', async () => {
  const { bot, say, open, out } = fixture({}, [
    { source: 'system', match: 'Pilih bahasa', reply: '/lang id' },
    { source: 'dialog', match: 'Lobby', reply: '/lobby' },
    { source: 'sign', match: 'Nama', input: 'Aether' },
    { source: 'anvil', match: 'Pilih mode', input: 'Vanilla' }
  ])
  say('Test Pilih bahasa')
  say('Pilih bahasa')
  say('Pilih bahasa')
  bot._client.emit('show_dialog', { dialog: { data: { value: { title: { value: 'Lobby' } } } } })
  bot.blockAt = () => ({ getSignText: () => ['', 'Nama\n\n'] })
  bot.updateSign = (block, text, back) => out.push([text, back])
  bot._client.emit('open_sign_entity', { isFrontText: false, location: { x: 0, y: 60, z: 2 } })
  await new Promise(resolve => setImmediate(resolve))
  open(null, 'minecraft:anvil')
  assert.deepEqual(out, ['/lang id', '/lobby', ['Aether', true], ['name_item', { name: 'Vanilla' }]])
})

test('survival-owned windows do not get clicked', () => {
  const { open, session, out } = fixture({}, [
    { source: 'menu', match: 'Pilih mode', slot: 1, item: 'stone' }
  ], () => false)
  open({ name: 'stone' })
  assert.deepEqual(out, [])
  assert.ok(!session.blocked())
})

test('a second prompt after successful registration can still request login', () => {
  const { say, session, out } = fixture({ SERVER_PASSWORD: 'sample' })
  say('/register <pw> <pw>')
  say('Successfully registered!')
  say('/login <pw>')
  assert.ok(session.blocked())
  say('Login successful!')
  assert.equal(session.blocked(), false)
  assert.equal(out.length, 2)
})

test('delayed GUI contents can fill the configured slot only once', async () => {
  const { bot, out } = fixture({}, [{ source: 'menu', match: 'Modes', slot: 0, item: 'grass_block' }])
  const win = Object.assign(new EventEmitter(), { title: 'Modes', type: 'minecraft:generic_9x3', inventoryStart: 27, slots: [] })
  bot.currentWindow = win
  bot.emit('windowOpen', win)
  win.slots[0] = { name: 'grass_block' }
  win.emit('updateSlot', 0)
  win.emit('updateSlot', 0)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(out, [[0, 0, 0]])
})

test('pin client protocol for ViaProxy or use auto detection', () => {
  assert.equal(serverConfig({}).version, false)
  assert.equal(serverConfig({ MC_VERSION: 'auto' }).version, false)
  assert.equal(serverConfig({ MC_VERSION: '26.1' }).version, '26.1')
  assert.throws(() => serverConfig({ MC_VERSION: 'invalid' }), /MC_VERSION/)
})
