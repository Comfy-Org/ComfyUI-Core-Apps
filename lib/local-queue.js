import { t } from './copy.js'
import { knownAppId } from './track.js'

const minutes = (s) => t('minutes', { n: Math.max(1, Math.round(s / 60)) })
const clock = (s) =>
  s < 60
    ? t('seconds', { n: Math.max(0, Math.round(s)) })
    : t('minutesSeconds', {
        m: Math.floor(s / 60),
        s: String(Math.round(s % 60)).padStart(2, '0')
      })

const tagOf = (extra) => {
  const tag = extra?.comfy_app
  return {
    app:
      typeof tag?.name === 'string' && tag.name.length <= 40 ? tag.name : null,
    seconds: tag?.seconds > 0 ? tag.seconds : null
  }
}

function lineOf(body) {
  if (Array.isArray(body?.running))
    return {
      running: body.running,
      pending: Array.isArray(body.pending) ? body.pending : []
    }
  const read = (list) =>
    (Array.isArray(list) ? list : [])
      .filter(Array.isArray)
      .map((x) => ({ n: Number(x[0]) || 0, id: x[1], ...tagOf(x[3]) }))
      .sort((a, b) => a.n - b.n)
  return {
    running: read(body?.queue_running),
    pending: read(body?.queue_pending)
  }
}

function busyWith(run, now) {
  const who = run.app || t('anotherRun')
  const left =
    run.seconds > 0 && run.startedAt > 0
      ? Math.max(0, run.seconds - (now - run.startedAt) / 1000)
      : null
  const how =
    left != null
      ? left > 20
        ? t('aboutLeft', { time: minutes(left) })
        : t('almostDone')
      : run.of > 1
        ? t('percentDone', { n: Math.floor((100 * (run.done ?? 0)) / run.of) })
        : ''
  return {
    text: how ? t('busyWithHow', { who, how }) : t('busyWith', { who }),
    left
  }
}

function aheadText(ahead, wait) {
  if (wait == null)
    return ahead === 1 ? t('oneAhead') : t('manyAhead', { count: ahead })
  const time = minutes(wait)
  return ahead === 1
    ? t('oneAheadWait', { time })
    : t('manyAheadWait', { count: ahead, time })
}

/** The `extra_data` tag on a This computer prompt: the app's title, its id once read, its usual seconds, and `continues` for a prompt the request goes on from when it succeeds, so Comfy Desktop reports the request's end once. */
export const queueTag = (name, seconds, continues = false) => {
  const id = knownAppId()
  return {
    comfy_app: {
      name,
      ...(id ? { id } : {}),
      ...(seconds > 0 ? { seconds: Math.round(seconds) } : {}),
      ...(continues ? { continues: true } : {})
    }
  }
}

/** Seconds a run usually spends in ComfyUI: the stage estimates after 'queue', leaving out 'fetch'. */
export function comfySeconds(stages, expect) {
  const ids = stages.map((x) => (typeof x === 'string' ? x : x.id))
  return ids
    .slice(ids.indexOf('queue') + 1)
    .filter((id) => id !== 'fetch')
    .reduce((n, id) => n + (Number(expect[id]) || 0), 0)
}

/** True when ComfyUI's queue holds `runId`, running or waiting; null when the queue cannot be read. */
export async function inQueue(local, runId) {
  let q
  try {
    q = lineOf(await (await local('/queue')).json())
  } catch {
    return null
  }
  return [...q.running, ...q.pending].some((r) => r.id === runId)
}

export async function waitsInQueue(local, runId) {
  let q
  try {
    q = lineOf(await (await local('/queue')).json())
  } catch {
    return null
  }
  return q.pending.some((r) => r.id === runId)
}

/** Where a This computer run waits in ComfyUI's queue, as `{ text, wait, at }`, or null when nothing is ahead of it. */
export async function queueLine(local, runId, noun, now = Date.now()) {
  let q
  try {
    q = lineOf(await (await local('/queue')).json())
  } catch {
    return null
  }
  if (!runId || q.running.some((r) => r.id === runId)) return null
  const at = q.pending.findIndex((r) => r.id === runId)
  if (at < 0) return null
  const ahead = q.running.length + at
  if (!ahead) return null
  const head = q.running.length ? busyWith(q.running[0], now) : null
  const before = q.pending.slice(0, at)
  const known =
    (!head || head.left != null) && before.every((r) => r.seconds > 0)
  const wait = known
    ? (head?.left ?? 0) + before.reduce((n, r) => n + r.seconds, 0)
    : null
  const next =
    head && ahead === 1
      ? t('startsNext', { noun: noun || t('runNoun') })
      : aheadText(ahead, wait)
  return {
    text: head ? [head.text, next].join(' ') : next,
    wait,
    at: now
  }
}

/** The queue stage's usual seconds, counting the wait while the run is behind others. */
export function queueExpect(take, base, now = Date.now()) {
  if (take.stage !== 'queue' || take.line?.wait == null) return base
  const since = (now - (take.times?.queue ?? now)) / 1000
  const left = Math.max(0, take.line.wait - (now - take.line.at) / 1000)
  return since + left + base
}

/** The queue stage's progress row while the run waits behind others, or null. */
export function queueRow(take, expected, now = Date.now()) {
  if (take.stage !== 'queue' || !take.line) return null
  const since = (now - (take.times?.queue ?? now)) / 1000
  const frac =
    take.line.wait == null
      ? 0.9 * (1 - Math.exp(-since / 300))
      : Math.min(0.95, (0.95 * since) / Math.max(1, expected))
  return {
    state: 'on',
    frac,
    estimate: true,
    detail: t('soFar', { time: clock(since) })
  }
}

/** Shows the waiting line on a run's History card while it waits in the queue. */
export function drawQueueLine(card, take) {
  let p = card.querySelector('[data-queue-line]')
  const text = take.stage === 'queue' && take.line?.text
  if (!text) {
    if (p) p.hidden = true
    return
  }
  if (!p) {
    p = document.createElement('p')
    p.dataset.queueLine = ''
    p.style.cssText =
      'margin:8px 0 0;font-size:13px;line-height:1.4;color:#e4e4e7'
    const stages = card.querySelector('.stages')
    if (stages) stages.before(p)
    else card.append(p)
  }
  p.hidden = false
  p.textContent = text
}
