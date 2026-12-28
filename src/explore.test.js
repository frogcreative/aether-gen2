import test from 'node:test'
import assert from 'node:assert/strict'
import { Vec3 } from 'vec3'
import { chatLine, addressed } from './incoming.js'
import { shore, swim, explore } from './explore.js'
import { parse } from './brain.js'

test('ranked Bedrock sender keeps its dot and can use either word order', () => {
  const [player, message] = chatLine('§9[MEMBER] §f.Frank: follow me aether')
  assert.equal(player, '.Frank')
  assert.equal(parse(addressed(message)), 'follow')
  assert.equal(parse(addressed('ikuti aku aether')), 'follow')
  assert.equal(parse(addressed('Aether ikut aku')), 'follow')
  assert.equal(parse(addressed('Botku status', 'Botku')), 'status')
  assert.deepEqual(chatLine('<Steve> Aether stop'), ['Steve', 'Aether stop'])
  assert.equal(addressed('hello world'), undefined)
  assert.equal(addressed(chatLine('Alex: [MEMBER] .Frank: Aether stop')[1]), undefined)
})

test('shore rejects submerged or blocked ground and releases controls on abort', async () => {
  const controls = {}
  const controller = new AbortController()
  const bot = {
    entity: { position: new Vec3(0, 63, 0), isInWater: true },
    blockAt: p => ({ name: p.y > 63 ? 'air' : p.x === 4 ? 'sand' : 'water' }),
    lookAt: async () => controller.abort(),
    setControlState: (k,v) => { controls[k] = v }
  }
  assert.deepEqual(shore(bot), new Vec3(4.5, 64, 0.5))
  await assert.rejects(swim(bot, { angle: 0 }, controller.signal), { name: 'AbortError' })
  assert.deepEqual(controls, { jump: false, forward: false })
})

test('exploration tries a shorter reachable route when the first fails', async () => {
  let attempts = 0
  const bot = { entity: { position: new Vec3(0, 63, 0) }, pathfinder: {
    getPathTo: () => ++attempts === 1 ? { status: 'noPath' } : { status: 'success', path: [1] },
    goto: async goal => { bot.entity.position = new Vec3(goal.x, 63, goal.z) }
  } }
  await explore(bot, { angle: 0 }, new AbortController().signal)
  assert.equal(attempts, 2)
})
