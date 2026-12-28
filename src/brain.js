const commands = {
  survival: /^(survival|mandiri|lanjut|resume)$/,
  home: /^(pulang|home|balik ke rumah)$/,
  follow: /^(follow( me)?|ikut(in|i)?( aku| gue| gw)?)$/,
  come: /^(come( here)?|ke sini|kesini|sini)$/,
  stop: /^(stop|berhenti|diam|diem|tunggu)$/,
  status: /^(status|kabar|health)$/,
  inventory: /^(inventory|inventaris|tas|inv)$/,
  help: /^(help|bantuan|bisa apa)$/
}

export function parse(text) {
  const clean = text.toLowerCase().trim().replace(/[.!?]+$/, '').replace(/^tolong /, '')
  return Object.keys(commands).find(key => commands[key].test(clean))
}

export function decide({ danger, hungry, food, order, visible }) {
  if (danger) return 'escape'
  if (hungry && food) return 'eat'
  if (!order) return 'idle'
  return visible ? order : 'wait'
}

export async function converse(text, apiKey, model, request = fetch, state = 'idle') {
  const options = ['follow', 'come', 'stop', 'status', 'help']
  const system = 'Kamu Aether, teman main Minecraft. Aksi sekarang: ' + state +
    '. Balas bahasa pemain, default Indonesia santai, maksimal 150 karakter. Jawab pertanyaan dengan konkret. ' +
    'Keluarkan hanya JSON {"action":"chat","reply":"jawaban"}. Untuk permintaan gerak yang jelas saja, ' +
    'ganti action dengan follow (ikuti terus), come (dekati sekali), stop (berhenti), status atau help. ' +
    'Jangan mengaku sudah menjalankan tugas, memberi perintah slash, atau meminta kata sandi.'
  const result = await choose(apiKey, model, request, system, text.slice(0, 350))
  const action = options.includes(result.action) ? result.action : undefined
  const reply = typeof result.reply === 'string'
    ? result.reply.replace(/[\x00-\x1f\x7f§]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) : ''
  return { action, reply: reply.startsWith('/') ? '' : reply }
}

export async function clarify(...args) {
  return (await converse(...args)).action
}

export async function recover(task, apiKey, model, request = fetch) {
  const { action } = await choose(apiKey, model, request,
    'A Minecraft gathering task stalled. Choose explore to keep searching, return to retry from the start, or pause to stop. Return JSON {"action":"..."}.',
    JSON.stringify({ item: task.item, amount: task.amount, attempts: task.misses }))
  return ['explore', 'return', 'pause'].includes(action) ? action : 'explore'
}

async function choose(apiKey, model, request, system, text) {
  const response = await request('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, temperature: 0.4,
      ...(model.startsWith('openai/gpt-oss')
        ? { reasoning_effort: 'low', max_completion_tokens: 1024 }
        : { max_completion_tokens: 200, response_format: { type: 'json_object' } }),
      messages: [{ role: 'system', content: system }, { role: 'user', content: text }]
    })
  })
  if (!response.ok) throw new Error('Groq HTTP ' + response.status)
  const data = await response.json()
  const content = data.choices?.[0]?.message?.content?.trim()
  if (!content) throw new Error('Groq tidak mengirim jawaban')
  try {
    return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/gi, '')) || {}
  } catch {
    return content.startsWith('{') ? {} : { reply: content }
  }
}
