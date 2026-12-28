import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Vec3 } from 'vec3'

export function memoryFor(identity, folder = '.aether') {
  const path = folder + '/' + Buffer.from(JSON.stringify(identity)).toString('base64url') + '.json'
  let data = {}
  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('Memori lokal:', err.message)
  }
  function save(patch) {
    Object.assign(data, patch)
    try {
      mkdirSync(folder, { recursive: true })
      writeFileSync(path + '.tmp', JSON.stringify(data), { mode: 0o600 })
      renameSync(path + '.tmp', path)
    } catch (err) {
      console.warn('Memori hanya aktif selama sesi ini:', err.message)
    }
  }
  function point(key) {
    const p = data[key]
    return Array.isArray(p) && p.length === 3 && p.every(Number.isInteger) ? new Vec3(...p) : null
  }
  return { data, point, save }
}
