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

export async function clarify(text, apiKey, model, request = fetch) {
  const options = [...Object.keys(commands).filter(k => !['survival', 'home'].includes(k)), 'unknown']
  const action = await choose(apiKey, model, request,
    'Classify a Minecraft player request. Return JSON {"action":"..."} with exactly one of ' + options.join(', ') +
    '. come means approach once, follow means keep following. For unsupported or unclear requests use unknown.', text)
  if (options.includes(action) && Object.hasOwn(commands, action)) return action
}

export async function recover(task, apiKey, model, request = fetch) {
  const action = await choose(apiKey, model, request,
    'A Minecraft gathering task stalled. Choose explore to keep searching, return to retry from the start, or pause to stop. Return JSON {"action":"..."}.',
    JSON.stringify({ item: task.item, amount: task.amount, attempts: task.misses }))
  return ['explore', 'return', 'pause'].includes(action) ? action : 'explore'
}

async function choose(apiKey, model, request, system, text) {
  const response = await request('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(6000),
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, temperature: 0, max_tokens: 32,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: text }]
    })
  })
  if (!response.ok) throw new Error('Groq HTTP ' + response.status)
  const data = await response.json()
  const { action } = JSON.parse(data.choices[0].message.content)
  return action
}
