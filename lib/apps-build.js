import { t } from './copy.js'
import { pageApp } from './track.js'

let using = null

const shortVersion = (v) => String(v).replace(/^(\d+\.\d+)\.0$/, '$1')

const noteUsing = (local) => {
  using =
    local?.own && local.name
      ? [local.name, local.version && shortVersion(local.version)]
          .filter(Boolean)
          .join(' ')
      : null
}

const want = () =>
  pageApp().then((app) => {
    const min =
      document.querySelector('meta[name="comfy-min-version"]')?.content ||
      app?.min_comfyui_version
    return typeof min === 'string' && min ? { minVersion: min } : undefined
  })

const sizeText = (n) =>
  n >= 1e9
    ? t('gigabytes', { n: (n / 1e9).toFixed(1) })
    : t('megabytes', { n: Math.max(1, Math.round(n / 1e6)) })

/** What a This computer run goes through inside Comfy Desktop: Desktop's local bridge, else an older all-in-one bridge, else null. */
export const localDesk = (bridge = window.comfyDesktopApps) =>
  window.comfyDesktopLocal ??
  (typeof bridge?.localFetch === 'function' ? bridge : null)

/** The stages Comfy Desktop shows before a This computer run: setting up the Apps build or waiting for the first build's install, then starting ComfyUI. */
export function startStages(take) {
  const stages = []
  if (take.setup) stages.push({ id: 'setup', label: t('setupStage') })
  else if (take.installing) stages.push({ id: 'setup', label: t('installStage') })
  if (take.boot)
    stages.push({
      id: 'start',
      label:
        using && !take.setup
          ? t('startStageUsing', { using })
          : t('startStage')
    })
  return stages
}

/** Usual seconds for the start stages, for a run's estimates. */
export const startExpect = (take) => ({
  setup: (take.setupBytes || 8e8) / 2e7 + 60,
  start: 30
})

/** What Comfy Desktop does before a This computer run; throws when this computer cannot run apps. */
export async function startPlan(desk) {
  const local = await desk.getLocal(await want())
  noteUsing(local)
  if (local.state === 'unsupported')
    throw new Error(local.error || t('cannotRunApps'))
  const boot = local.state !== 'running'
  return {
    local,
    boot,
    setup: boot && (local.state === 'none' || !!local.setup),
    installing: local.state === 'installing',
    setupBytes: local.download ?? 0
  }
}

/**
 * While the person's first build is still installing, downloads the models in `models` one after another, so they are
 * on the way before ComfyUI starts. Tells `onNote` which model is coming and how far along. Asks for no further model
 * once `isLive()` is false or the returned stop is called, and stops listening then; a download already under way
 * goes on in Desktop. A model that fails here is asked for again, with its error, once ComfyUI runs.
 */
export function downloadWhileInstalling(desk, models, onNote, isLive = () => true) {
  if (typeof desk?.localDownload !== 'function' || !models.length) return () => {}
  let live = true
  let off = () => {}
  const stop = () => {
    if (!live) return
    live = false
    off()
  }
  const going = () => {
    if (live && !isLive()) stop()
    return live
  }
  off = desk.onLocalEvent((msg) => {
    if (msg?.type !== 'download' || !going()) return
    const d = msg.data ?? {}
    const m = models.find((x) => x.name === d.name)
    if (!m) return
    const total = d.total || m.size
    const bytes = total ? t('sizeOf', { done: sizeText(d.done ?? 0), total: sizeText(total) }) : ''
    onNote([t('installDownloading', { name: m.label ?? m.name }), bytes].filter(Boolean).join(' · '))
  })
  const next = (chain, m) =>
    chain.then(() => (going() ? desk.localDownload({ url: m.url, folder: m.folder, name: m.name }) : null)).catch(() => {})
  void models.reduce(next, Promise.resolve()).finally(stop)
  return stop
}

/** Starts the ComfyUI Comfy Desktop uses for one run, setting up the Apps build first when needed. */
export async function startDesk(desk, { onSetup, onStart }) {
  const off = desk.onLocalEvent((msg) => {
    if (msg?.type !== 'setup') return
    const d = msg.data ?? {}
    if (d.state === 'done') onStart()
    if (d.state !== 'running') return
    const bytes = d.total
      ? t('sizeOf', { done: sizeText(d.done ?? 0), total: sizeText(d.total) })
      : ''
    onSetup({
      frac: d.percent >= 0 ? d.percent / 100 : null,
      note: [d.step, bytes].filter(Boolean).join(' · ')
    })
  })
  let s
  try {
    s = await desk.startLocal(await want())
  } finally {
    off()
  }
  noteUsing(s)
  if (s.state !== 'running') throw new Error(s.error || t('couldNotStart'))
  return s
}

/** Cancels Comfy Desktop's setup while a This computer run waits on it. */
export function cancelStart(desk, take) {
  if (take.stage === 'setup') desk?.cancelSetup?.()
}

/** Starts the run-on choice: the choice saved under `key` when the person clicked one, else This computer when Comfy Desktop has a ComfyUI running that can run this app, else Comfy Cloud. Calls `toLocal` when the choice is This computer. Returns a function that drops a choice still waiting on Desktop's answer; call it when the person runs, picks a choice or recreates an example, so a late answer never moves what they started. */
export function startWhere(desk, key, toLocal) {
  let dropped = false
  const drop = () => {
    dropped = true
  }
  const saved = localStorage.getItem(key)
  if (saved) {
    if (saved === 'local') toLocal()
    return drop
  }
  if (typeof desk?.getLocal !== 'function') return drop
  want()
    .then((w) => desk.getLocal(w))
    .then(
      (s) => s?.state,
      () => null
    )
    .then((state) => {
      if (state === 'running' && !dropped && !localStorage.getItem(key))
        toLocal()
    })
  return drop
}

/** Turns off the This computer choice when Comfy Desktop says this computer cannot run apps. */
export async function markLocalOff(desk) {
  if (!desk) return null
  const s = await desk.getLocal(await want()).catch(() => null)
  if (s?.state !== 'unsupported') return null
  const seg = document.getElementById('where')
  const local = seg?.querySelector('[data-where="local"]')
  if (!local) return s.error
  local.disabled = true
  local.title = s.error
  local.style.opacity = '0.5'
  const small = local.querySelector('small')
  if (small) small.textContent = t('notOnThisComputer')
  const note = document.createElement('p')
  note.className = 'conn bad'
  note.style.margin = '6px 0 0'
  note.textContent = s.error
  seg.after(note)
  if (local.classList.contains('on'))
    seg.querySelector('[data-where="cloud"]')?.click()
  return s.error
}
