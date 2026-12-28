import mineflayer from 'mineflayer'
import { createInterface } from 'node:readline'
import { Vec3 } from 'vec3'

// Chat components may be JSON strings, nested components or anonymous NBT.
export function plain(value, depth = 0) {
  if (depth > 12 || value == null) return ''
  const read = v => plain(v, depth + 1)
  if (typeof value === 'string') {
    if (/^[{["]/.test(value)) {
      try { return read(JSON.parse(value)) } catch {}
    }
    return value.replace(/§[0-9a-fklmnorx]/gi, '').replace(/[\x00-\x1f\x7f]/g, ' ')
  }
  if (Array.isArray(value)) return value.map(read).join('')
  if (value.value != null) return read(value.value)
  return read(value.text ?? value.translate) + read(value.extra)
}

const normalize = text => plain(text).trim().replace(/\s+/g, ' ').toLowerCase()
const validText = s => typeof s === 'string' && s.length > 0 && s.length <= 100 && !/[\x00-\x1f\x7f]/.test(s)
const serverSources = ['system', 'game_info', 'title', 'subtitle', 'dialog']
const validReply = s => validText(s) && !/^\s*\/(register|reg|login|l)\b/i.test(s)

export function serverConfig(env) {
  const password = env.SERVER_PASSWORD || ''
  if (password && !/^[!-~]{1,44}$/.test(password)) throw new Error('SERVER_PASSWORD harus 1–44 karakter ASCII tanpa spasi.')
  let rules
  try {
    rules = JSON.parse(env.SERVER_DIALOGS || '[]')
  } catch { throw new Error('SERVER_DIALOGS harus berupa array JSON.') }
  if (!Array.isArray(rules) || rules.some(r => {
    if (!r || !validText(r.match) || !normalize(r.match)) return true
    if (r.source === 'menu') return !Number.isInteger(r.slot) || r.slot < 0 || !validText(r.item)
    if (r.source === 'sign' || r.source === 'anvil') return !validText(r.input) || r.input.length > 45
    return !serverSources.includes(r.source) || !validReply(r.reply)
  })) throw new Error('Aturan SERVER_DIALOGS tidak valid. Lihat README.')
  const requested = env.MC_VERSION?.trim()
  const version = requested && requested !== 'auto' ? requested : false
  if (version && !mineflayer.testedVersions.includes(version)) {
    throw new Error('MC_VERSION tidak didukung. Pilih auto atau ' + mineflayer.testedVersions.join(', '))
  }
  return { version, password, rules, success: normalize(env.SERVER_AUTH_SUCCESS), register: env.SERVER_REGISTER !== 'false' }
}

export function serverSession(bot, config, interrupt, log = console.log, terminal = process.stdin.isTTY) {
  const { password, rules, success, register } = config
  const used = new Set()
  let waiting = Boolean(password)
  let registeredUntil = 0
  let menu, sign, native, busy = false, closed = false
  const clean = s => password ? String(s).replaceAll(password, '[disensor]') : String(s)
  const info = s => log(clean(plain(clean(s))))
  const blocked = () => waiting || !!menu || !!sign || !!native || busy
  const run = async fn => {
    if (closed || busy) return
    busy = true
    try { await fn() } catch { info('Respons gagal. Periksa dialog di terminal.') }
    finally { busy = false }
  }
  function rule(source, message) {
    return rules.find(r => !used.has(r) && r.source === source && normalize(r.match) === normalize(message))
  }
  function message(source, raw) {
    if (closed || !serverSources.includes(source)) return
    const text = normalize(raw)
    if (!text) return
    if (!waiting && Date.now() < registeredUntil && /\/login\b/.test(text)) {
      waiting = true
      registeredUntil = 0
      interrupt()
    }
    if (waiting) {
      const registered = /\b(successfully registered|registration successful|berhasil (mendaftar|registrasi|terdaftar)|(?:registrasi|pendaftaran) berhasil)\b/.test(text)
      const loggedIn = /\b(successfully (logged in|authenticated)|logged in successfully|login successful|berhasil (login|masuk)|login berhasil)\b/.test(text)
      if (success ? text === success : loggedIn || (registered && !/\/login\b/.test(text))) {
        if (registered && used.has('register') && !used.has('login')) registeredUntil = Date.now() + 30000
        waiting = false
        info('Autentikasi server berhasil.')
        return
      }
      if (/wrong password|incorrect password|password salah|sandi salah|invalid password/.test(text)) {
        info('Server menolak sandi. Periksa konfigurasi dan sambungkan ulang.')
        return
      }
      const prompt = text.match(/(?:^|[\s:»"'(])\/(register|login)(?=\s|$|["')])/)
      if (prompt && !/\/(?:register|login)\b.*\/(?:register|login)\b/.test(text)) {
        const action = prompt[1]
        if (used.has(action) || (action === 'register' && !register)) return
        used.add(action)
        try {
          bot.chat(action === 'register' ? '/register ' + password + ' ' + password : '/login ' + password)
          info('Perintah /' + action + ' dikirim. Menunggu konfirmasi server.')
        } catch { info('Perintah autentikasi gagal dikirim.') }
        return
      }
    }
    if (password && plain(raw).includes(password)) return
    const r = rule(source, text)
    if (r) {
      used.add(r)
      try { bot.chat(r.reply) } catch { info('Gagal mengirim jawaban dialog.') }
      if (source === 'dialog') native = undefined
    } else if (/pilih|choose|select|masukkan|enter |ketik|please type|silakan|silahkan/.test(text)) {
      info('[' + source + '] ' + plain(raw).slice(0, 180))
    }
  }
  bot.on('messagestr', (text, source, original, sender) => {
    if (sender == null && ['system', 'game_info'].includes(source) &&
        !/^\s*<[^>]+>/.test(plain(text)) && !original?.translate?.startsWith?.('chat.')) message(source, text)
  })
  bot.on('title', (text, source) => message(source, text))

  const label = item => plain(item.customName) || item.displayName || item.name
  function show() {
    if (!menu) return info('Tidak ada menu inventaris aktif.')
    info('Menu ' + plain(menu.title) + ' — pilih <slot>, isi <teks>, atau tutup')
    for (let i = 0; i < menu.inventoryStart; i++) {
      const item = menu.slots[i]
      if (item) info(i + ' ' + item.name + ' ' + label(item))
    }
  }
  async function click(window, slot) {
    if (!window || bot.currentWindow !== window || !Number.isInteger(slot) ||
        slot < 0 || slot >= window.inventoryStart || !window.slots[slot] || window.selectedItem) {
      return info('Slot tidak tersedia.')
    }
    await bot.clickWindow(slot, 0, 0)
  }
  function input(text) {
    if (!validText(text) || text.length > 45) return info('Isi 1–45 karakter.')
    if (sign) {
      bot.updateSign(sign.block, text, sign.back)
      sign = undefined
    } else if (menu && bot.currentWindow === menu && menu.type.endsWith('anvil')) {
      if (bot.supportFeature('useMCItemName')) {
        bot._client.registerChannel('MC|ItemName', 'string')
        bot._client.writeChannel('MC|ItemName', text)
      } else bot._client.write('name_item', { name: text })
    } else info('Tidak ada sign atau anvil aktif.')
  }
  function attempt(window, r, anvil) {
    if (closed || !r || used.has(r) || menu !== window || bot.currentWindow !== window) return
    if (busy) {
      const retry = setTimeout(() => attempt(window, r, anvil), 100)
      retry.unref()
      return
    }
    const item = window.slots[r.slot]
    if (!anvil && (r.slot >= window.inventoryStart || !item ||
        ![item.name, label(item)].some(s => normalize(s) === normalize(r.item)))) return
    used.add(r)
    void run(() => anvil ? input(r.input) : click(window, r.slot))
  }
  bot.on('windowOpen', window => {
    menu = sign = native = undefined
    const anvil = window.type.endsWith('anvil')
    const r = rule(anvil ? 'anvil' : 'menu', window.title)
    // Never compete with active survival crafting, furnace and storage windows.
    if (!r && /crafting|furnace|smoker|inventory/.test(window.type)) return
    menu = window
    if (interrupt(window) === false) { menu = undefined; return }
    show()
    if (!r) return
    attempt(window, r, anvil)
    if (!used.has(r) && !anvil) {
      window.on?.('updateSlot', slot => {
        if (slot === r.slot && !busy) queueMicrotask(() => attempt(window, r, false))
      })
    }
  })
  bot.on('windowClose', window => { if (menu === window) menu = undefined })
  bot._client?.on('open_sign_entity', packet => {
    const { x, y, z } = packet.location
    const block = bot.blockAt(new Vec3(x, y, z))
    if (!block) return
    const back = packet.isFrontText === false
    const text = block.getSignText?.()[back ? 1 : 0] || ''
    sign = { block, back }
    interrupt()
    info('Sign ' + plain(text) + ' — isi <teks>')
    const r = rule('sign', text)
    if (r && !busy) {
      used.add(r)
      void run(() => input(r.input))
    }
  })
  bot._client?.on('show_dialog', packet => {
    const data = packet.dialog?.data?.value
    native = plain(data?.title) || 'Dialog #' + packet.dialog?.dialog
    interrupt()
    info('Dialog Java ' + native + ' — jawab <teks atau perintah server>')
    message('dialog', native)
  })
  bot.on('respawn', () => { menu = sign = native = undefined })
  bot._client?.on('clear_dialog', () => { native = undefined })
  async function command(line) {
    const [cmd, ...args] = line.trim().split(' ')
    const value = args.join(' ')
    if (cmd === 'players') return info('Pemain: ' + Object.keys(bot.players).join(', '))
    if (cmd === 'menu') return show()
    if (cmd === 'pilih' && /^\d+$/.test(value)) return click(menu, Number(value))
    if (cmd === 'isi') return input(value)
    if (cmd === 'jawab' && validReply(value) && (!password || !value.includes(password))) {
      bot.chat(value)
      native = undefined
      return
    }
    if (cmd === 'tutup' && menu && bot.currentWindow === menu) return bot.closeWindow(menu)
    if (cmd === 'lanjut') {
      waiting = false
      registeredUntil = 0
      sign = native = undefined
      return
    }
    info('Terminal: players, menu, pilih <slot>, isi <teks>, jawab <teks>, tutup, lanjut')
  }
  const cli = terminal && createInterface({ input: process.stdin, output: process.stdout })
  if (cli) cli.on('line', line => void run(() => command(line)))
  bot.once('end', () => { closed = true; if (cli) cli.close() })
  return { blocked, command, clean }
}
