// Keep the leading Floodgate dot. A Java account without it is a different player.
export function chatLine(raw) {
  const text = raw.replace(/§[0-9a-fklmnorx]/gi, '').trim()
  const match = /^(?:\[[^\]\r\n]{1,32}\]\s*)*(?:<([.\w-]+)>|([.\w-]+)\s*[:»])\s*(.+)$/.exec(text)
  if (match) return [match[1] || match[2], match[3]]
}

export function addressed(raw, username) {
  const text = raw.trim().replace(/[.!?]+$/, '').trim()
  const aliases = ['aether', username?.toLowerCase()].filter(Boolean)
  const words = text.split(/\s+/)
  const name = word => aliases.includes(word.toLowerCase().replace(/^[!@]/, '').replace(/[,:]$/, ''))
  if (name(words[0])) words.shift()
  else if (name(words.at(-1))) words.pop()
  else return
  return words.join(' ').replace(/,$/, '') || 'halo'
}
