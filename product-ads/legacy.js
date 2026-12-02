const STYLES = {
  talk: {
    brief: 'Style: one person talks to the camera about the product, like a real customer filming themself on a phone. In every shot the person holds or uses the product, looks into the camera and says the line. Change the framing or the spot between shots.'
  },
  studio: {
    brief: 'Style: a clean studio ad. The product alone on a seamless backdrop in colors that suit it, soft studio light, a slow turn, close-ups of its details. No people and no hands.'
  },
  lifestyle: {
    brief: 'Style: a lifestyle ad. The product in use in a real place that suits it, natural light. Hands or a person can be in the scene, but the product is the hero of every shot.'
  }
}
const voiceWho = (id) => id.match(/\(([^)]+)\)/)?.[1] ?? ''
const shotsFor = (length, style) => length <= 10 ? 2 : length >= 15 && style === 'talk' ? 4 : 3
const wordsFor = (length) => Math.round(length * 2.2)
const seed = () => Math.floor(Math.random() * 2 ** 31)

const SYSTEM = `You write short vertical video ads (9:16) for one product, for TikTok, Reels and Shorts. The attached pictures show the exact product.
Answer with JSON only, no other words:
{"title": "...", "product": "...", "person": "...", "shots": [{"line": "...", "picture": "...", "motion": "..."}]}
- "title": a short name for this ad, under 50 characters.
- "product": what the product looks like in the pictures, in one sentence: shape, material, colors and any words printed on it, so a picture maker can draw it the same every time.
- "person": one sentence describing one made-up adult (age, look, hair, clothes) when the style has a person, so they look the same in every shot; "" when it has none. Never a real or famous person.
- "shots": exactly the number of shots asked for, in order.
- "line": what the voice says during that shot, in plain spoken words, with no stage directions, emoji or hashtags. Keep to the word limit. The first line hooks in two seconds; the last line says the product name and one reason to get it.
- "picture": the first frame of the shot as a still photo: the product (always in the shot, clearly visible, the same as in the pictures), the place, the light and the framing, vertical 9:16. No captions, and no text or logos other than what is printed on the product.
- "motion": one short sentence on what moves in the shot and how the camera moves.`

function scriptGraph({ photoNames, name, about, style, length, voice }) {
  const shots = shotsFor(length, style)
  const words = wordsFor(length)
  const prompt = [
    `Product: ${name}`,
    `About it: ${about}`,
    STYLES[style].brief,
    `The voice is ${voiceWho(voice)}.`,
    `Length: about ${length} seconds in ${shots} shots. Each line is at most ${Math.round(words / shots)} words; all lines together at most ${words} words.`
  ].join('\n')
  const g = {
    claude: { class_type: 'ClaudeNode', inputs: { prompt, model: 'Sonnet 5.5', 'model.max_tokens': 2048, 'model.reasoning_effort': 'off', seed: seed(), system_prompt: SYSTEM } },
    answer: { class_type: 'PreviewAny', inputs: { source: ['claude', 0] } }
  }
  photoNames.forEach((n, i) => {
    g[`p${i + 1}`] = { class_type: 'LoadImage', inputs: { image: n } }
    g.claude.inputs[`images.image_${i + 1}`] = [`p${i + 1}`, 0]
  })
  return g
}

function readPlan(text, shots) {
  let plan
  try { plan = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '') } catch { plan = null }
  const list = Array.isArray(plan?.shots) ? plan.shots.filter((s) => s?.line && s?.picture).slice(0, shots) : []
  if (!list.length) return null
  return { title: String(plan.title ?? ''), product: String(plan.product ?? ''), person: String(plan.person ?? ''), shots: list.map((s) => ({ line: String(s.line), picture: String(s.picture), motion: String(s.motion ?? '') })) }
}

function stillPrompt(plan, k) {
  const s = plan.shots[k]
  return [
    `Make this photo: ${s.picture}`,
    `The product is exactly the one in the product photos: ${plan.product} Keep its shape, colors, label and printed words exactly as in the photos.`,
    plan.person ? `The person: ${plan.person}` : '',
    k ? `The last picture is the first shot of the same ad: keep the same look and light${plan.person ? ', and the same person' : ''}.` : '',
    'Photoreal, vertical 9:16. No added text, captions or logos.'
  ].filter(Boolean).join('\n')
}
function still(plan, k, refs) {
  const node = { class_type: 'GeminiNanoBanana2V2', inputs: { prompt: stillPrompt(plan, k), model: 'Gemini Nano Banana 2.1', 'model.aspect_ratio': '9:16', 'model.resolution': '1K', 'model.thinking_level': 'MINIMAL', seed: seed(), response_modalities: 'IMAGE' } }
  refs.forEach((r, i) => { node.inputs[`model.images.image_${i + 1}`] = [r, 0] })
  return node
}
function loadPhotos(g, photoNames) {
  photoNames.forEach((n, i) => { g[`p${i + 1}`] = { class_type: 'LoadImage', inputs: { image: n } } })
  return photoNames.map((_, i) => `p${i + 1}`)
}

function firstGraph({ photoNames, plan, voice }) {
  const g = {}
  const refs = loadPhotos(g, photoNames)
  g.s1 = still(plan, 0, refs)
  g.s1_save = { class_type: 'SaveImage', inputs: { images: ['s1', 0], filename_prefix: 'apps/product-ads/shot' } }
  g.pick = { class_type: 'ElevenLabsVoiceSelector', inputs: { voice } }
  plan.shots.forEach((s, i) => {
    g[`l${i + 1}`] = { class_type: 'ElevenLabsTextToSpeech', inputs: { voice: ['pick', 0], text: s.line, stability: 0.5, apply_text_normalization: 'auto', model: 'eleven_v4', 'model.similarity_boost': 0.75, language_code: '', seed: 1, output_format: 'mp3_44100_192' } }
    g[`l${i + 1}_save`] = { class_type: 'SaveAudioMP3', inputs: { audio: [`l${i + 1}`, 0], filename_prefix: 'apps/product-ads/line', quality: '128k' } }
  })
  return g
}

function restGraph({ photoNames, plan, firstName }) {
  const g = {}
  const refs = loadPhotos(g, photoNames)
  g.first = { class_type: 'LoadImage', inputs: { image: firstName } }
  for (let k = 1; k < plan.shots.length; k++) {
    g[`s${k + 1}`] = still(plan, k, [...refs, 'first'])
    g[`s${k + 1}_save`] = { class_type: 'SaveImage', inputs: { images: [`s${k + 1}`, 0], filename_prefix: 'apps/product-ads/shot' } }
  }
  return g
}

const KEEP = ' Keep the product exactly as it is in the picture: same shape, colors, label and printed words. No text or captions.'
const clipSeconds = (line) => Math.min(12, Math.max(3, Math.ceil(line + 0.15)))
const talkPad = (line) => Math.max(0.3, 2.05 - line)
function videoGraph({ style, plan, stillNames, lineNames, lineSeconds }) {
  const g = {}
  const n = plan.shots.length
  plan.shots.forEach((s, i) => {
    const k = i + 1
    g[`st${k}`] = { class_type: 'LoadImage', inputs: { image: stillNames[i] } }
    g[`a${k}`] = { class_type: 'LoadAudio', inputs: { audio: lineNames[i] } }
    const pad = style === 'talk' ? talkPad(lineSeconds[i]) : clipSeconds(lineSeconds[i]) - lineSeconds[i]
    g[`z${k}`] = { class_type: 'EmptyAudio', inputs: { duration: Number(Math.max(0.01, pad).toFixed(2)), sample_rate: 44100, channels: 2 } }
    g[`m${k}`] = { class_type: 'AudioConcat', inputs: { audio1: [`a${k}`, 0], audio2: [`z${k}`, 0], direction: 'after' } }
    if (style === 'talk') {
      g[`fit${k}`] = { class_type: 'ImageScale', inputs: { image: [`st${k}`, 0], upscale_method: 'lanczos', width: 720, height: 1280, crop: 'center' } }
      g[`c${k}`] = { class_type: 'KlingAvatarNode', inputs: { image: [`fit${k}`, 0], sound_file: [`m${k}`, 0], mode: 'std', seed: seed(), prompt: `${s.motion} The person talks to the camera and keeps the product in view.` } }
    } else {
      g[`c${k}`] = { class_type: 'ByteDanceImageToVideoNode', inputs: { model: 'seedance-1-5-pro-251215', prompt: s.motion + KEEP, image: [`st${k}`, 0], resolution: '720p', aspect_ratio: '9:16', duration: clipSeconds(lineSeconds[i]), seed: seed(), camera_fixed: false, watermark: false, generate_audio: false } }
      if (k > 1) g[`v${k}`] = { class_type: 'AudioConcat', inputs: { audio1: [k === 2 ? 'm1' : `v${k - 1}`, 0], audio2: [`m${k}`, 0], direction: 'after' } }
    }
  })
  g.join = { class_type: 'ConcatenateVideo', inputs: { codec: 'auto' } }
  for (let k = 1; k <= n; k++) g.join.inputs[`videos.video${k - 1}`] = [`c${k}`, 0]
  if (style !== 'talk') g.join.inputs.complete_audio = [n === 1 ? 'm1' : `v${n}`, 0]
  g.save = { class_type: 'SaveVideo', inputs: { video: ['join', 0], filename_prefix: 'apps/product-ads/ad', format: 'auto', 'format.codec': 'auto' } }
  return g
}

const STAGES = [
  { id: 'upload', key: 'productAdsOldUpload', label: 'Uploading your photos' },
  { id: 'script', key: 'productAdsOldScript', label: 'Claude is writing the script' },
  { id: 'first', key: 'productAdsOldFirst', label: 'Making the first shot and the voice' },
  { id: 'shots', key: 'productAdsOldShots', label: 'Making the other shots' },
  { id: 'video', key: 'productAdsOldClips', label: 'Seedance is bringing each shot to life' },
  { id: 'join', key: 'productAdsOldJoin', label: 'Joining the shots and the voice' },
  { id: 'fetch', key: 'productAdsOldFetch', label: 'Getting your result' }
]
const TALK = { key: 'productAdsOldTalk', label: 'Kling is making the person talk' }
const RUNS = { script: 'script', first: 'first', shots: 'shots', video: 'video', join: 'video' }
const order = (id) => STAGES.findIndex((x) => x.id === id)
const SPEED_KEY = 'product-ads:seconds-per-second'
const SPEED_START = { talk: 16, studio: 5, lifestyle: 5 }
const speeds = () => { try { return { ...SPEED_START, ...JSON.parse(localStorage.getItem(SPEED_KEY) ?? '{}') } } catch { return { ...SPEED_START } } }
const videoExpect = (t) => Math.max(40, (speeds()[t.style] ?? 16) * t.length)

/** How a page shows an ad the page before Studio ads started: its steps, each step's name from `copy`, and the seconds each step usually takes. */
export function view(copy) {
  const label = (t, x) => {
    const s = x.id === 'video' && t.style === 'talk' ? TALK : x
    return copy(s.key, {}, s.label)
  }
  return { stages: STAGES, label, seconds: (t) => ({ script: 11, first: 15, shots: t.shots > 1 ? 19 : 1, video: videoExpect(t), join: 8, fetch: 4 }) }
}

function move(t, stage, kit, at = Date.now()) {
  if (order(stage) <= order(t.stage)) return
  t.times ??= {}
  for (const x of STAGES.slice(order(t.stage) + 1, order(stage))) t.times[x.id] ??= at
  t.times[stage] = at
  t.stage = stage
  t.note = ''
  t.node = ''
  t.real = null
  t.parts = null
  t.pending = false
  if (stage !== 'upload' && stage !== 'fetch') t.bytes = null
  kit.save(t)
}
function cloudTimes(t, stage, s) {
  t.times ??= {}
  t.started ??= {}
  if (s.createdAt && t.stage === stage && order(stage) > order('upload')) t.times[stage] = Math.max(s.createdAt, t.times[STAGES[order(stage) - 1].id] ?? 0)
  if (s.startedAt) t.started[stage] = s.startedAt
  t.pending = s.status === 'pending' || (!s.startedAt && s.status !== 'in_progress')
}

async function keepRun(t, key, kit, change) {
  await kit.store.update(t, (saved) => {
    if (saved.state !== 'waiting' || saved.runs?.[key]) return false
    Object.assign(saved, change(saved))
    return true
  })
  await kit.drawHistory()
}
const lateRun = (t, key, kit) => ({
  keep: (got) => keepRun(t, key, kit, (saved) => ({ graphs: { ...(saved.graphs ?? {}), [key]: got.graph }, runs: { ...(saved.runs ?? {}), [key]: got.id } })),
  fail: (err) => keepRun(t, key, kit, (saved) => ({ state: 'failed', error: err.message, failedAt: saved.stage })),
  stop: (got) => kit.stop(got.id)
})

const KEPT = ['plan', 'firstName', 'lineNames', 'lineSeconds', 'stillNames']
async function catchUp(t, kit) {
  let saved = null
  await kit.store.update(t, (s) => { saved = s; return false })
  if (!saved) return true
  if (saved.state !== 'waiting') { Object.assign(t, saved); return false }
  for (const k of KEPT) if (saved[k] && !t[k]) t[k] = saved[k]
  t.runs = { ...(saved.runs ?? {}), ...t.runs }
  t.graphs = { ...(saved.graphs ?? {}), ...(t.graphs ?? {}) }
  const stills = saved.stills ?? []
  t.stills = Array.from({ length: Math.max(t.stills.length, stills.length) }, (_, i) => t.stills[i] ?? stills[i])
  return true
}

async function follow(t, stage, job, kit, makeGraph) {
  const key = RUNS[stage]
  if (!t.runs[key]) {
    const g = makeGraph()
    const sent = await job.start(key, async () => ({ id: await kit.cloud.run(g, kit.clientId()), graph: g }), lateRun(t, key, kit))
    if (t.stopping && (await kit.stopSent(t, sent.id))) throw new Error('You stopped it.')
    t.graphs = { ...(t.graphs ?? {}), [key]: sent.graph }
    t.runs[key] = sent.id
    await kit.save(t)
  } else if (t.stopping && (await kit.stopSent(t, t.runs[key]))) throw new Error('You stopped it.')
  t.runId = t.runs[key]
  t.pending = !!kit.cloud.status
  kit.drawLive(t)
  for (;;) {
    if (t.state !== 'waiting') throw new Error(t.error || 'Stopped.')
    try {
      const s = kit.cloud.status ? await job.hold(kit.cloud.status(t.runId)) : null
      if (s) cloudTimes(t, t.stage, s)
      const r = await job.hold(kit.cloud.poll(t.runId))
      if (r.state === 'failed') throw Object.assign(new Error(r.error), { final: true })
      if (r.state === 'done') return r
    } catch (err) {
      if (!job.live || err.final || /Sign in/.test(err.message)) throw err
    }
    kit.drawLive(t)
    await kit.nap(t, 3000)
  }
}
const fileOf = (r, node) => r.files.find((f) => f.node === node)
async function lengthOf(blob) {
  const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await blob.arrayBuffer())
  return buf.duration
}

/**
 * Carries on an ad the page before Studio ads saved unfinished, from the step it reached, the way that page did:
 * it follows a step's saved run or starts the step from what the earlier steps saved, then brings the video here.
 * Before each step it takes in what another page saved for the same ad, so it follows a run that page started
 * instead of paying for it again, and stops when that page finished the ad. It throws the error that ended a step.
 * `kit` is the page's: `cloud`, `clientId()`, `store`, `save(t)`, `nap(t, ms)`, `drawLive(t)`, `drawHistory()`,
 * `bring(job, file, onProgress)`, `keepInAccount(runId)`, `copy(key, values, english)`, `stop(runId)` to cancel a run
 * that Comfy Cloud started after the ad was stopped, and `stopSent(t, runId)`, which cancels a run that came back
 * while the ad was being stopped and answers false when Comfy Cloud refused.
 */
export async function resume(t, job, kit) {
  t.runs ??= {}
  t.stills ??= []
  const say = (key, english, values = {}) => new Error(kit.copy(key, values, english))
  if (!(await catchUp(t, kit))) return
  if (!t.plan) {
    const r = await follow(t, 'script', job, kit, () => scriptGraph(t))
    const plan = readPlan((r.text?.answer ?? []).join('\n'), t.shots)
    if (!plan) throw say('productAdsOldNoScript', 'Claude did not write a usable script. Try again.')
    t.plan = plan
    await kit.save(t)
    move(t, 'first', kit)
  }
  if (!(await catchUp(t, kit))) return
  if (!t.firstName) {
    move(t, 'first', kit)
    const r = await follow(t, 'first', job, kit, () => firstGraph(t))
    const first = fileOf(r, 's1_save')
    const lines = t.plan.shots.map((_, i) => fileOf(r, `l${i + 1}_save`))
    if (!first || lines.some((f) => !f)) throw say('productAdsOldNoFirst', 'The first shot or the voice did not come back.')
    t.stills[0] = await kit.bring(job, first)
    t.lineNames = lines.map((f) => f.filename)
    t.lineSeconds = []
    for (const f of lines) t.lineSeconds.push(Number((await lengthOf(await kit.bring(job, f))).toFixed(2)))
    t.firstName = first.filename
    await kit.save(t)
    move(t, 'shots', kit)
  }
  if (!(await catchUp(t, kit))) return
  if (!t.stillNames) {
    move(t, 'shots', kit)
    const names = [t.firstName]
    if (t.plan.shots.length > 1) {
      const r = await follow(t, 'shots', job, kit, () => restGraph(t))
      for (let k = 1; k < t.plan.shots.length; k++) {
        const f = fileOf(r, `s${k + 1}_save`)
        if (!f) throw say('productAdsOldNoShot', `Shot ${k + 1} did not come back.`, { n: k + 1 })
        t.stills[k] = await kit.bring(job, f)
        names.push(f.filename)
      }
    }
    t.stillNames = names
    await kit.save(t)
    move(t, 'video', kit)
  }
  if (!(await catchUp(t, kit))) return
  move(t, 'video', kit)
  const r = await follow(t, 'video', job, kit, () => videoGraph(t))
  const result = fileOf(r, 'save')
  if (!result) throw say('productAdsOldNoVideo', 'The run finished with no video.')
  move(t, 'fetch', kit)
  t.bytes = kit.cloud.live ? { done: 0, total: 0 } : null
  kit.drawLive(t)
  const video = await kit.bring(job, result, (done, total) => { t.bytes = { done, total }; kit.drawLive(t) })
  Object.assign(t, { state: 'done', result: video, finished: Date.now() })
  kit.keepInAccount(t.runs.video)
}
