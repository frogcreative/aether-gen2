// Minimal local protocol fixture. No external server, account or Groq key needed.
const assert = require('node:assert/strict')
const mc = require('minecraft-protocol')
const version = '1.16.5'
const Chunk = require('prismarine-chunk')(version)
const { Vec3 } = require('vec3')
const data = require('minecraft-data')(version)
const host = '127.0.0.1'
const port = 25587
const server = mc.createServer({ 'online-mode': false, encryption: false, host, port, version })
const chunk = new Chunk()
for (let x = 0; x < 16; x++) {
  for (let z = 0; z < 16; z++) {
    chunk.setBlockStateId(new Vec3(x, 100, z), data.blocksByName.grass_block.defaultState)
  }
}
for (let y = 101; y <= 104; y++) {
  chunk.setBlockStateId(new Vec3(9, y, 8), data.blocksByName.oak_log.defaultState)
}

server.on('playerJoin', client => {
  client.write('login', { ...data.loginPacket, entityId: client.id, gameMode: 0, worldName: 'minecraft:overworld' })
  client.write('map_chunk', {
    x: 0, z: 0, groundUp: true, biomes: chunk.dumpBiomes(),
    heightmaps: { type: 'compound', name: '', value: {} },
    bitMap: chunk.getMask(), chunkData: chunk.dump(), blockEntities: []
  })
  client.write('position', { x: 8.5, y: 101, z: 8.5, yaw: 0, pitch: 0, flags: 0, teleportId: 1 })
  const system = text => client.write('chat', {
    message: JSON.stringify({ text }), position: 1, sender: '00000000-0000-0000-0000-000000000000'
  })
  client.write('update_health', { health: 20, food: 14, foodSaturation: 4 })
  let registered = false
  let selected = false
  let ate = false
  client.on('chat', ({ message }) => {
    if (message === '/register localTest localTest') {
      registered = true
      system('Please /login <password>')
    } else if (message === '/login localTest') {
      assert.ok(registered)
      system('Login berhasil!')
      client.write('open_window', { windowId: 1, inventoryType: 2, windowTitle: JSON.stringify({ text: 'Pilih Mode' }) })
      const items = Array.from({ length: 63 }, () => ({ present: false }))
      items[13] = { present: true, itemId: data.itemsByName.grass_block.id, itemCount: 1 }
      client.write('window_items', { windowId: 1, items })
    }
  })
  client.on('window_click', packet => {
    assert.equal(packet.windowId, 1)
    assert.equal(packet.slot, 13)
    selected = true
    client.write('transaction', { windowId: 1, action: packet.action, accepted: true })
    client.write('close_window', { windowId: 1 })
    client.write('set_slot', {
      windowId: 0, slot: 36, item: { present: true, itemId: data.itemsByName.bread.id, itemCount: 1 }
    })
  })
  system('Silakan /register <pw> <pw>')
  client.on('use_item', () => {
    assert.ok(selected)
    ate = true
    client.write('entity_status', { entityId: client.id, entityStatus: 9 })
    client.write('update_health', { health: 20, food: 19, foodSaturation: 4 })
    client.write('set_slot', { windowId: 0, slot: 36, item: { present: false } })
  })
  const command = text => client.write('chat', {
    message: JSON.stringify({ text: '[MEMBER] ' + (text === 'stop' ? '.Alex' : '.Steve') + ': Aether ' + text }),
    position: 0, sender: '00000000-0000-0000-0000-000000000001'
  })
  const sequence = []
  client.on('block_dig', ({ status, location }) => {
    if (status === 5) return // Release use-item before eating
    assert.ok(ate, 'bot must eat first')
    assert.equal(location.x, 9)
    assert.equal(location.z, 8)
    assert.ok(location.y >= 101 && location.y <= 104)
    sequence.push(status)
    if (sequence.length === 1) command('stop')
    if (sequence.length === 2) {
      assert.deepEqual(sequence, [0, 1])
      setTimeout(() => {
        assert.equal(sequence.length, 2, 'bot must stay paused')
        command('survival')
      }, 1600)
    }
    if (sequence.length === 3) {
      assert.deepEqual(sequence, [0, 1, 0])
      console.log('OK: spawn, register, login, menu, eat, mine oak, stop, stay paused, resume')
      process.exit(0)
    }
  })
})
server.on('listening', async () => {
  Object.assign(process.env, {
    SERVER_PASSWORD: 'localTest', SERVER_REGISTER: 'true', SERVER_AUTH_SUCCESS: '',
    SERVER_DIALOGS: JSON.stringify([{ source: 'menu', match: 'Pilih Mode', item: 'grass_block', slot: 13 }]),
    MC_VERSION: version, PLAYERS: '.Steve', PUBLIC_CHAT: 'true', MC_HOST: host, MC_PORT: String(port), MC_AUTH: 'offline',
    MC_USERNAME: 'Aether', AUTO_SURVIVAL: 'true', GROQ_API_KEY: ''
  })
  await import('../src/index.js')
})
setTimeout(() => assert.fail('Simulation timed out'), 15000)
