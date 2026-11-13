const SLUG = /^[a-z0-9][a-z0-9._-]{0,63}$/
const slug = (v) => typeof v === 'string' && SLUG.test(v)

const CHECK = {
  where: (v) => v === 'cloud' || v === 'local',
  model: slug,
  quality: (v) => v === 'fast' || v === 'best',
  seconds: (v) => typeof v === 'number' && v > 0 && v <= 86_400,
  example: slug
}

const EVENTS = {
  app_opened: { need: [], may: [] },
  run_started: { need: ['where'], may: ['model', 'quality', 'seconds'] },
  example_used: { need: ['example'], may: [] },
  open_in_comfyui: { need: ['where'], may: [] }
}

const bare = (p) => String(p).replace(/(\/index)?\.html$|\/$/, '')

let entry = null
let known

/** This page's entry in `/apps/apps.json`, read once per page load. */
export const pageApp = () =>
  (entry ??= fetch('/apps/apps.json')
    .then((r) => (r.ok ? r.json() : []))
    .then((apps) => {
      const here = bare(location.pathname)
      const found = Array.isArray(apps)
        ? apps.find((a) => a?.page && bare(a.page) === here)
        : undefined
      known = slug(found?.id) ? found.id : undefined
      return found
    })
    .catch(() => {
      entry = null
      return undefined
    }))

/** This page's app id once `pageApp()` has read it, else undefined. */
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

/** True when this page runs in a Comfy Desktop that takes app events. */
export const tracking = () =>
  typeof globalThis.comfyDesktopApps?.track === 'function'

/** Reports one app event through Comfy Desktop; does nothing in a browser and never throws. */
export function track(name, fields = {}) {
  const event = Object.hasOwn(EVENTS, name) ? EVENTS[name] : null
  if (!event || !tracking()) return
  send(globalThis.comfyDesktopApps, name, event, fields).catch(() => {})
}

/** Starts a Comfy Cloud run through Comfy Desktop, tagged with the app id and model when known. */
export async function deskRun(bridge, graph, { app, model } = {}) {
  const id = slug(app) ? app : await appIdWithin(APP_ID_WAIT_MS)
  const opts = { ...(id ? { app: id } : {}), ...pick({ model }, ['model']) }
  return Object.keys(opts).length ? bridge.run(graph, opts) : bridge.run(graph)
}

track('app_opened')
