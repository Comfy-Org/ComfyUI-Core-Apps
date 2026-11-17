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

const BUILD_KEY = 'comfy-apps:local-build'

const savedBuild = () => {
  try {
    return localStorage.getItem(BUILD_KEY) || null
  } catch {
    return null
  }
}

const saveBuild = (id) => {
  try {
    if (id) localStorage.setItem(BUILD_KEY, id)
    else localStorage.removeItem(BUILD_KEY)
  } catch {}
}

const minVersion = () =>
  pageApp().then((app) => {
    const min =
      app?.min_comfyui_version ||
      document.querySelector('meta[name="comfy-min-version"]')?.content
    return typeof min === 'string' && min ? min : null
  })

let shownBuild = null
let lostBuild = null
let recheckBuild = async () => {}

const want = () =>
  minVersion().then((min) => {
    if (!min && !shownBuild) return undefined
    return {
      ...(min ? { minVersion: min } : {}),
      ...(shownBuild ? { build: shownBuild } : {})
    }
  })

const versionParts = (v) =>
  String(v)
    .replace(/^v/, '')
    .split(/[.-]/)
    .slice(0, 3)
    .map((n) => Number.parseInt(n, 10) || 0)

const atLeast = (v, min) => {
  const [a, b] = [versionParts(v), versionParts(min)]
  for (let i = 0; i < 3; i++)
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  return true
}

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

/** What Comfy Desktop does before a This computer run; throws when this computer cannot run apps, and once when the build picked in the build menu has gone away, so the person sees why before a run on Any build. */
export async function startPlan(desk) {
  await recheckBuild()
  if (lostBuild) {
    const name = lostBuild
    lostBuild = null
    throw new Error(t('buildGone', { name }))
  }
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
  const pick = seg.nextElementSibling
  const above = pick?.classList.contains('build-pick') ? pick : seg
  above.after(note)
  if (local.classList.contains('on'))
    seg.querySelector('[data-where="cloud"]')?.click()
  return s.error
}

const option = (text, value) => {
  const o = document.createElement('option')
  o.value = value
  o.textContent = text
  return o
}

const fits = (b, min) => !min || !!(b.version && atLeast(b.version, min))

const buildText = (b) => {
  const name = [b.name, b.version && shortVersion(b.version)]
    .filter(Boolean)
    .join(' ')
  return b.running ? `${name} · ${t('buildRunning')}` : name
}

const listBuilds = (desk, min) =>
  desk.localBuilds().then(
    (builds) =>
      Array.isArray(builds) ? builds.filter((b) => fits(b, min)) : null,
    () => null
  )

const fillBuilds = (select, builds, keep) => {
  select.replaceChildren(
    option(t('buildAny'), ''),
    ...builds.map((b) => option(buildText(b), b.id))
  )
  const usable = [...select.options].some((o) => o.value === (keep ?? ''))
  select.value = usable ? (keep ?? '') : ''
  return usable
}

/**
 * Puts a menu of the person's ComfyUI builds under the run-on choice, shown while This computer is picked. The pick
 * is kept for every app and sent to Comfy Desktop with each This computer run; "Any build" leaves the choice to
 * Desktop. Only builds Desktop would run for this app are listed: one older than the app needs, or of unknown version
 * when the app needs a minimum, is left out. The menu reads Desktop's builds again when the page comes back into view
 * and before each run: a picked build that is gone turns into Any build with a note, and the next run stops once with
 * that note. Shows nothing, and sends no build, while fewer than two builds fit, and appears once a later read finds
 * two. Returns the menu, or null when it is not shown yet; shows nothing when Desktop cannot list builds.
 */
export async function mountBuildPicker(desk) {
  const seg = document.getElementById('where')
  if (!seg || typeof desk?.localBuilds !== 'function') return null
  const min = await minVersion()
  let builds = await listBuilds(desk, min)
  if (!builds) return null
  let few = builds.length < 2
  const box = document.createElement('div')
  box.className = 'build-pick'
  const label = document.createElement('label')
  label.className = 'label'
  label.htmlFor = 'localBuild'
  label.textContent = t('buildLabel')
  const select = document.createElement('select')
  select.id = 'localBuild'
  const note = document.createElement('p')
  note.className = 'conn'
  note.hidden = true
  fillBuilds(select, builds, savedBuild())
  shownBuild = few ? null : select.value || null
  const show = () => {
    box.hidden =
      few ||
      !seg.querySelector('[data-where="local"]')?.classList.contains('on')
  }
  select.addEventListener('change', () => {
    saveBuild(select.value)
    shownBuild = select.value || null
    lostBuild = null
    note.hidden = true
  })
  recheckBuild = async () => {
    const now = await listBuilds(desk, min)
    if (!now) return
    const wasShown = !few
    const name = builds.find((b) => b.id === shownBuild)?.name ?? shownBuild
    builds = now
    few = now.length < 2
    const kept = fillBuilds(select, now, wasShown ? shownBuild : savedBuild())
    shownBuild = few ? null : select.value || null
    if (!few && !box.isConnected) seg.after(box)
    show()
    if (!wasShown || kept) return
    lostBuild = name
    note.textContent = t('buildGone', { name })
    note.hidden = false
  }
  const recheckOnReturn = () => void recheckBuild()
  window.addEventListener('focus', recheckOnReturn)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') recheckOnReturn()
  })
  box.append(label, select, note)
  if (!few) seg.after(box)
  new MutationObserver(show).observe(seg, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  })
  show()
  return few ? null : select
}
