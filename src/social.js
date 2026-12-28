// Keep only explicit preferences and aggregate outcomes, never chat transcripts.
export function social(memory, player, text) {
  const key = 'player:' + player
  const profile = memory.data[key] || {}
  const input = text.trim()
  const nickname = /^panggil aku ([a-z0-9_]{1,16})$/i.exec(input)
  const style = /^gaya (santai|formal)$/i.exec(input)
  if (nickname || style) {
    const next = { ...profile }
    if (nickname) next.name = nickname[1]
    if (style) next.style = style[1].toLowerCase()
    memory.save({ [key]: next })
    return 'Siap, ' + (next.name || player) + '.'
  }
  if (/^lupakan aku$/i.test(input)) {
    memory.save({ [key]: null })
    return 'Preferensi dan riwayat tugasmu sudah dihapus.'
  }
  const name = profile.name || player
  if (/^(hai|halo|hello|hi)[.!]?$/i.test(input)) {
    return profile.style === 'formal' ? 'Selamat datang, ' + name + '.' : 'Hai ' + name + ', mau cari apa hari ini?'
  }
  if (/^(riwayat|ingat aku)$/i.test(input)) {
    return name + ', tugas selesai ' + (profile.done || 0) + ', gagal ' + (profile.failed || 0) +
      (profile.last ? '. Terakhir ' + profile.last : '.')
  }
}

export function record(memory, task, success) {
  const key = 'player:' + task.player
  const profile = memory.data[key] || {}
  const metric = success ? 'done' : 'failed'
  memory.save({ [key]: { ...profile, [metric]: (profile[metric] || 0) + 1,
    last: task.amount + ' ' + task.item + (success ? ' selesai' : ' gagal') } })
}
