import { draftHost } from './draft-host.js'

const SLUG = /^[a-z0-9][a-z0-9._-]{0,63}$/
const slug = (v) => typeof v === 'string' && SLUG.test(v)

const STEPS = ['sign_in', 'rate_limited', 'rejected', 'upload', 'submit']
const OUTCOMES = ['success', 'failed', 'cancelled']

const CHECK = {
  where: (v) => v === 'cloud' || v === 'local',
  model: slug,
  quality: (v) => v === 'fast' || v === 'best',
  seconds: (v) => typeof v === 'number' && v > 0 && v <= 86_400,
  example: slug,
  target: slug,
  step: (v) => STEPS.includes(v),
  outcome: (v) => OUTCOMES.includes(v),
  kind: (v) => v === 'image' || v === 'video',
  from_app: slug,
  reason: (v) => ['plan', 'credits', 'limit', 'blocked'].includes(v)
}

const EVENTS = {
  app_opened: { need: [], may: [] },
  run_started: { need: ['where'], may: ['model', 'quality', 'seconds'] },
  run_finished: { need: ['where', 'outcome'], may: [] },
  example_used: { need: ['example'], may: [] },
  open_in_comfyui: { need: ['where'], may: [] },
  click: { need: ['target'], may: ['where'] },
  sign_in_started: { need: [], may: [] },
  run_failed: { need: ['where', 'step'], may: [] },
  app_input_recent_picked: { need: ['where', 'kind'], may: ['from_app'] },
  cloud_blocked: { need: ['reason'], may: [] }
}

const OLDER_BRIDGE_EVENTS = new Set([
  'app_opened',
  'run_started',
  'example_used',
  'open_in_comfyui'
])

const bare = (p) => String(p).replace(/(\/index)?\.html$|\/$/, '')

const ownPage = (here) => (a) => a?.page && bare(a.page) === here

const testPage = (here) => (a) => {
  const pages = a?.page_test?.pages
  return (
    typeof pages === 'object' &&
    pages !== null &&
    Object.values(pages).some((p) => p?.page && bare(p.page) === here)
  )
}

const onlyTestPage = (apps, here) => {
  const found = apps.filter(testPage(here))
  return found.length === 1 ? found[0] : undefined
}

let entry = null
let known

export const appListUrl = (place = globalThis.location) =>
  draftHost(place) ? '/apps/apps.json?drafts=1' : '/apps/apps.json'

/** This page's entry in `/apps/apps.json`, read once per page load. */
export const pageApp = () =>
  (entry ??= Promise.resolve()
    .then(() => fetch(appListUrl()))
    .then((r) => (r.ok ? r.json() : []))
    .then((apps) => {
      const here = bare(location.pathname)
      const found = Array.isArray(apps)
        ? (apps.find(ownPage(here)) ?? onlyTestPage(apps, here))
        : undefined
      known = [found?.slug, found?.id].find(slug)
      return found
    })
    .catch(() => {
      entry = null
      return undefined
    }))

/** This page's catalog slug, the app id Comfy Cloud counts runs by, once `pageApp()` has read it; else undefined. */
export const knownAppId = () => known

const APP_ID_WAIT_MS = 1500

const appId = async () => {
  await pageApp()
  return known
}

const appIdWithin = async (ms) => {
  let timer
  const limit = new Promise((done) => {
    timer = setTimeout(done, ms)
  })
  try {
    await Promise.race([pageApp(), limit])
  } finally {
    clearTimeout(timer)
  }
  return known
}

const pick = (fields, keys) => {
  const out = {}
  for (const k of keys) {
    const v = fields?.[k]
    if (v != null && CHECK[k](v))
      out[k] = k === 'seconds' ? Math.max(1, Math.round(v)) : v
  }
  return out
}

async function send(bridge, name, event, fields) {
  const app = slug(fields?.app) ? fields.app : await appId()
  if (!app) return
  const out = pick(fields, [...event.need, ...event.may])
  if (event.need.some((k) => !(k in out))) return
  bridge.track(name, { app, ...out })
}

function toDesktop(desktop, name, event, fields) {
  const out = pick(fields, [...event.need, ...event.may])
  if (event.need.some((k) => !(k in out))) return
  try {
    desktop.track(name, out)
  } catch {}
}

/** True when this page runs in a Comfy Desktop that takes app events. */
export const tracking = () =>
  typeof globalThis.comfyDesktopTelemetry?.track === 'function' ||
  typeof globalThis.comfyDesktopApps?.track === 'function'

/** Reports one app event through Comfy Desktop's telemetry, which adds the app id and sends its own app_opened, else through an older Desktop's app bridge with the app id; does nothing in a browser and never throws. */
export function track(name, fields = {}) {
  const event = Object.hasOwn(EVENTS, name) ? EVENTS[name] : null
  if (!event) return
  const desktop = globalThis.comfyDesktopTelemetry
  if (typeof desktop?.track === 'function') {
    if (name !== 'app_opened') toDesktop(desktop, name, event, fields)
    return
  }
  const older = globalThis.comfyDesktopApps
  if (typeof older?.track === 'function' && OLDER_BRIDGE_EVENTS.has(name))
    send(older, name, event, fields).catch(() => {})
}

function trackClick(e) {
  if (!e.isTrusted) return
  const target = e.target?.closest?.('[data-track]')?.dataset.track
  if (!target) return
  const where =
    target === 'run'
      ? document.querySelector('#where [data-where].on')?.dataset.where
      : undefined
  track('click', { target, where })
}

/** Starts a Comfy Cloud run through Comfy Desktop, tagged with the app id and model when known. */
export async function deskRun(bridge, graph, { app, model } = {}) {
  const id = slug(app) ? app : await appIdWithin(APP_ID_WAIT_MS)
  const opts = { ...(id ? { app: id } : {}), ...pick({ model }, ['model']) }
  return Object.keys(opts).length ? bridge.run(graph, opts) : bridge.run(graph)
}

const finished = new Set()

/** Reports once per request how a Comfy Cloud run with a job ended, from `take.state`, and as cancelled when the person stopped it or its `cause` is `cancelled`; Comfy Desktop reports This computer runs itself. */
export function runFinished(take) {
  const request = take?.id ?? take?.runId
  if (take?.where !== 'cloud' || !take.runId || finished.has(request)) return
  if (take.state !== 'done' && take.state !== 'failed') return
  finished.add(request)
  const outcome =
    take.state === 'done'
      ? 'success'
      : take.stopped || take.cause === 'cancelled'
        ? 'cancelled'
        : 'failed'
  track('run_finished', { where: 'cloud', outcome })
}

/** Reports a run that failed before Comfy Cloud or ComfyUI gave it a job: `where` is cloud or local, `step` one of sign_in, rate_limited, rejected, upload or submit. */
export const runFailed = (where, step) => track('run_failed', { where, step })

const stepFor = (status) => {
  if (status === 429) return 'rate_limited'
  return status >= 400 && status < 500 ? 'rejected' : 'submit'
}

/** Marks `err`, thrown while sending a run, with the run_failed step it stands for: a step name, or the HTTP status the request got (429 is rate_limited, any other 4xx rejected, the rest submit). Returns `err`. */
export function failStep(err, at) {
  const step = typeof at === 'number' ? stepFor(at) : at
  return STEPS.includes(step) ? Object.assign(err, { step }) : err
}

const stepOf = (method, err) => {
  const marked = STEPS.includes(err?.step) ? err.step : null
  if (method === 'upload') return marked === 'sign_in' ? marked : 'upload'
  return marked ?? 'submit'
}

/** Makes `runner`'s `upload` and `run` report run_failed for `where` when they fail, which is before the run has a job: an upload as `upload` unless it lacked a sign-in, a run as the step `failStep` marked, else `submit`. Changes `runner` in place and returns it. */
export function reportRunFailures(runner, where) {
  for (const method of ['upload', 'run']) {
    const call = runner[method]
    if (typeof call !== 'function') continue
    runner[method] = async (...args) => {
      try {
        return await call.apply(runner, args)
      } catch (err) {
        runFailed(where, stepOf(method, err))
        throw err
      }
    }
  }
  return runner
}

const tagOf = (id, model) =>
  slug(id) ? { id, where: 'cloud', ...pick({ model }, ['model']) } : null

const cloudExtra = (extra, tag) =>
  tag ? { comfy_app: tag, ...extra } : { ...extra }

const promptInit = (prompt, clientId, tag) => (auth) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    prompt,
    client_id: clientId,
    extra_data: cloudExtra(auth.extra, tag)
  })
})

/** An app page's init for a Comfy Cloud `POST /prompt`, built at once: `extra_data` keeps every key of the sign-in's `extra` and adds the `comfy_app` tag Cloud counts app runs by (catalog slug, `where`, model) when the page's entry has been read; it never waits for it. */
export const cloudPrompt = (prompt, clientId, { model } = {}) =>
  promptInit(prompt, clientId, tagOf(known, model))

/** The launcher's init for a Comfy Cloud `POST /prompt` of the app whose catalog slug is `app`, tagged without reading this page's entry. */
export const appPrompt = (prompt, { app, model } = {}) =>
  promptInit(prompt, undefined, tagOf(app, model))

const onAppPage = () =>
  /^\/apps\/[a-z0-9][a-z0-9._-]*\//.test(globalThis.location?.pathname ?? '')

track('app_opened')
if (onAppPage() || typeof globalThis.comfyDesktopTelemetry?.track === 'function')
  void pageApp()
if (tracking()) globalThis.document?.addEventListener('click', trackClick, true)
