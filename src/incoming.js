// Floodgate's leading dot is part of the username, not decoration.
const strip = raw => raw.replace(/§[0-9a-fklmnorx]/gi, '').trim()

export function chatLine(raw) {
  const text = strip(raw)
  const match = /^(?:\[[^\]\r\n]{1,48}\]\s*)*(?:<([.\w-]+)>|([.\w-]+)\s*(?:[:»›→➜┃|>]|->))\s*(.+)$/u.exec(text)
  if (match) return [match[1] || match[2], match[3]]
}

export function incoming(bot, raw, source, original, sender) {
  if (!['chat', 'system'].includes(source)) return
  const known = sender && bot.uuidToUsername?.[sender]
  const parsed = chatLine(raw)
  if (known) {
    if (parsed?.[0] === known) return parsed
    // Java player packets may include a decorated display name or only the body.
    const body = original?.with?.at(-1)?.toString()
    if (body && body !== '[object Object]') return [known, strip(body)]
    if (source === 'chat') return [known, parsed?.[1] || strip(raw)]
    return
  }
  return parsed || (original?.unsigned && chatLine(original.unsigned.toString()))
}

export function addressed(raw, username) {
  const aliases = ['aether', username?.toLowerCase()].filter(Boolean)
  if (strip(raw).startsWith('[') && chatLine(raw)) return
  const words = strip(raw).split(/\s+/)
  const index = words.findIndex(w => aliases.includes(w.toLowerCase().replace(/^[!@]/, '').replace(/[,:.!?]+$/, '')))
  if (index < 0) return
  words.splice(index, 1)
  return words.join(' ').replace(/[,:.!?]+$/, '').trim() || 'halo'
}
