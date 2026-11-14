import { t } from './copy.js'
import { evaluatePrice } from './hub-session.js'
import { pickRunner } from './runner.js'

export const CREDITS_PER_USD = 211
export const GPU_CREDITS_PER_SECOND = 0.39

const NAMES = {
  ByteDance2ReferenceNodeV2: () => t('nameSeedance'),
  KlingMotionControl: () => t('nameKlingMotion'),
  Wan2TextToVideoApi: () => t('nameWan'),
  ClaudeNode: () => t('nameClaude'),
  GeminiImageNode: () => t('nameNanoBanana'),
  ElevenLabsTextToSpeech: () => t('nameElevenLabs'),
  BriaEraser: () => t('nameBriaEraser'),
  BriaGenFill: () => t('nameBriaFill'),
  BriaRemoveVideoBackground: () => t('nameBriaVideo'),
  BriaTransparentVideoBackground: () => t('nameBriaVideo'),
  BriaVideoGreenScreen: () => t('nameBriaVideo')
}

function normal(raw, type) {
  if (raw == null) return null
  const kind = String(type).toUpperCase()
  if (kind === 'INT' || kind === 'FLOAT')
    return Number.isFinite(Number(raw)) ? Number(raw) : null
  if (kind === 'BOOLEAN')
    return typeof raw === 'boolean' ? raw : String(raw).toLowerCase() === 'true'
  if (typeof raw === 'number' || typeof raw === 'boolean') return raw
  return String(raw).trim().toLowerCase()
}

let pageRunner = null
const pagePricing = {
  badge: (type) => (pageRunner ??= pickRunner()).nodePrice(type),
  evaluate: evaluatePrice
}

const linked = (v) =>
  Array.isArray(v) && v.length === 2 && typeof v[1] === 'number'
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)

/** One paid node's price in dollars, { lo, hi, approximate }, or null when Cloud gives none. */
export async function priceNode(node, hint = {}, pricing = pagePricing) {
  const badge = await pricing.badge(node.class_type)
  if (!badge?.expr) return null
  const inputs = node.inputs ?? {}
  const widgets = {}
  for (const w of badge.depends_on?.widgets ?? [])
    widgets[w.name] = normal(inputs[w.name], w.type)
  const connected = {}
  for (const name of badge.depends_on?.inputs ?? [])
    connected[name] = { connected: linked(inputs[name]) }
  const groups = {}
  for (const g of badge.depends_on?.input_groups ?? [])
    groups[g] = Object.entries(inputs).filter(
      ([k, v]) => k.startsWith(`${g}.`) && linked(v)
    ).length
  let r
  try {
    r = await pricing.evaluate(node.class_type, badge, {
      widgets,
      inputs: connected,
      inputGroups: groups
    })
  } catch {
    return null
  }
  if (!r || typeof r !== 'object') return null
  const suffix = String(r.format?.suffix ?? '').toLowerCase()
  let lo
  let hi
  if (r.type === 'range_usd') {
    lo = num(r.min_usd)
    hi = num(r.max_usd)
    if (hint.inputSeconds != null)
      lo = hi = lo + ((hi - lo) * Math.min(30, num(hint.inputSeconds))) / 30
  } else if (r.type === 'list_usd' && Array.isArray(r.usd)) {
    if (Array.isArray(hint.tokens))
      lo = hi =
        num(r.usd[0]) * num(hint.tokens[0]) +
        num(r.usd[1]) * num(hint.tokens[1])
    else [lo, hi] = [Math.min(...r.usd), Math.max(...r.usd)]
  } else if (r.usd != null) {
    lo = hi = num(r.usd)
  } else return null
  if (suffix && !Array.isArray(hint.tokens) && !suffix.includes('run')) {
    const units = num(hint.units, 1)
    lo *= units
    hi *= units
  }
  return { lo, hi, approximate: !!r.format?.approximate }
}

/** The cost in dollars, { lo, hi, parts }, of the graphs a run would send. */
export async function priceRun(items, pricing = pagePricing) {
  const parts = []
  let gpu = 0
  for (const it of items) {
    const times = Math.max(1, num(it.times, 1))
    let paid = false
    for (const [id, node] of Object.entries(it.workflow ?? {})) {
      const hint = it.hints?.[id] ?? it.hints?.[node.class_type] ?? {}
      const p = await priceNode(node, hint, pricing)
      if (!p) continue
      paid = true
      parts.push({
        label: labelOf(node, hint, times),
        lo: p.lo * times,
        hi: p.hi * times
      })
    }
    gpu += gpuSeconds(it.gpu, paid) * times
  }
  if (gpu > 0) {
    const usd = (gpu * GPU_CREDITS_PER_SECOND) / CREDITS_PER_USD
    parts.push({
      label: t('gpu', { secs: Math.round(gpu) }),
      lo: usd,
      hi: usd,
      gpu: true
    })
  }
  return { lo: sum(parts, 'lo'), hi: sum(parts, 'hi'), parts: merge(parts) }
}

/** Like `priceRun`, but null when a node of one of the `paid` types gets no Comfy Cloud price, so a page never shows part of a total as the whole. */
export async function priceWhole(items, paid, pricing = pagePricing) {
  for (const it of items)
    for (const [id, node] of Object.entries(it.workflow ?? {})) {
      if (!paid.includes(node.class_type)) continue
      const hint = it.hints?.[id] ?? it.hints?.[node.class_type] ?? {}
      if (!(await priceNode(node, hint, pricing))) return null
    }
  return priceRun(items, pricing)
}

function gpuSeconds(g, paid) {
  if (g == null) return paid ? 4 : 15
  if (typeof g === 'number') return g
  return num(g.seconds) + num(g.per) * num(g.times, 1)
}

function labelOf(node, hint, times) {
  const i = node.inputs ?? {}
  const name = NAMES[node.class_type]?.() ?? node.class_type
  const dur = i['model.duration'] ?? i.duration
  const res = i['model.resolution'] ?? i.resolution
  const long =
    typeof dur === 'number'
      ? t('seconds', { n: dur })
      : hint?.units && /kling/i.test(node.class_type)
        ? t('seconds', { n: Math.round(hint.units) })
        : ''
  const size = typeof res === 'string' ? res : ''
  const what =
    long && size
      ? t('partAt', { duration: long, resolution: size })
      : long || size
  const named = times > 1 ? t('partTimes', { times, name }) : name
  return what ? t('partWhat', { name: named, what }) : named
}

const sum = (parts, k) => parts.reduce((a, p) => a + p[k], 0)
function merge(parts) {
  const out = []
  for (const p of parts) {
    const same = out.find((x) => x.label === p.label)
    if (same) {
      same.lo += p.lo
      same.hi += p.hi
    } else out.push({ ...p })
  }
  return out
}

export const credits = (usd) => Math.max(1, Math.round(usd * CREDITS_PER_USD))
/** "186", or "90 to 640" for a range. */
export function creditsAmount({ lo, hi }) {
  const a = credits(lo).toLocaleString()
  const b = credits(hi).toLocaleString()
  return a === b ? a : t('range', { low: a, high: b })
}
/** "about 186 credits", or "about 90 to 640 credits" for a range. */
export const creditsText = (price) =>
  t('aboutCredits', { amount: creditsAmount(price) })
export const dollarsText = ({ lo, hi }) =>
  Math.abs(hi - lo) < 0.005
    ? `$${lo.toFixed(2)}`
    : t('range', { low: `$${lo.toFixed(2)}`, high: `$${hi.toFixed(2)}` })
