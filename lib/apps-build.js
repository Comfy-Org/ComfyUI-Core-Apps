import { drawWords, t } from './copy.js'
import { pageApp } from './track.js'

let using = null
let lastRunning = false

const shortVersion = (v) => String(v).replace(/^(\d+\.\d+)\.0$/, '$1')

const noteUsing = (local) => {
  lastRunning = local?.state === 'running'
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
    const min = app?.min_comfyui_version
    return typeof min === 'string' && min ? min : null
  })

let shownBuild = null
let stopOnce = false
let goneText = () => ''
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

/** The stages Comfy Desktop shows before a This computer run: setting up the Apps build or waiting for the first build's install, then starting ComfyUI, unless `take.warm` says the build was already running at the press. */
export function startStages(take) {
  const stages = []
  if (take.setup) stages.push({ id: 'setup', label: t('setupStage') })
  else if (take.installing) stages.push({ id: 'setup', label: t('installStage') })
  if (take.boot && !take.warm)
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

/** What Comfy Desktop does before a This computer run; throws when this computer cannot run apps, and once when the build picked in the build menu has gone away, so the person sees which build the menu moved to before a run on it. While `localBusy()` says a This computer run has not ended, asks Desktop nothing, because Desktop points the whole page at the build it was last asked about and that run still needs its own; the plan is then a build start, so the new run points Desktop at its own build when its turn comes, and `warm` says whether that build is already running, so the run shows no start step. */
export async function startPlan(desk, localBusy = () => false) {
  await recheckBuild()
  const gone = stopOnce && goneText()
  if (gone) {
    stopOnce = false
    throw new Error(gone)
  }
  const ask = await want()
  if (localBusy())
    return { local: null, ask, boot: true, warm: buildRunning(ask?.build), setup: false, installing: false, setupBytes: 0 }
  const local = await desk.getLocal(ask)
  noteUsing(local)
  if (local.state === 'unsupported')
    throw new Error(local.error || t('cannotRunApps'))
  const boot = local.state !== 'running'
  return {
    local,
    ask,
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

/** Starts the ComfyUI Comfy Desktop uses for one run, setting up the Apps build first when needed. `ask` is the build the run asked for when Run was pressed, from `startPlan`; without it, the build the menu shows now. */
export async function startDesk(desk, { onSetup, onStart, ask = undefined }) {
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
    s = await desk.startLocal(ask ?? (await want()))
  } finally {
    off()
  }
  noteUsing(s)
  if (s.state !== 'running') throw new Error(s.error || t('couldNotStart'))
  return s
}

/** The model request Comfy Desktop's `localDownload` and `cancelLocalDownload` take for model `m` of `take`, named by the take's id so a cancel gives up only that take's download. */
export const modelAsk = (m, take) => ({ url: m.url, folder: m.folder, name: m.name, run: take.id })

/** Cancels what Comfy Desktop does for a This computer run stopped before it runs: its setup, or the model downloads the run asked for. A download stays when another of the page's runs in `others` still waits and needs that file, or does not know its models yet. Desktop pauses the download, keeps what it saved for the next run that needs it, and keeps it going while another run or window waits for it; a Desktop without `cancelLocalDownload` lets it finish. */
export function cancelStart(desk, take, others = []) {
  if (take.stage === 'setup') desk?.cancelSetup?.()
  if (take.stage !== 'models' || typeof desk?.cancelLocalDownload !== 'function')
    return
  const waiting = [...others].filter(
    (other) =>
      other !== take &&
      other.where === 'local' &&
      other.state === 'waiting' &&
      !other.stopping
  )
  const stillWanted = (m) =>
    waiting.some(
      (other) => other.boot || other.needs?.some((n) => n.name === m.name)
    )
  for (const m of take.needs ?? [])
    if (!stillWanted(m))
      Promise.resolve(desk.cancelLocalDownload(modelAsk(m, take))).catch(() => {})
}

/** Starts the run-on choice: the choice saved under `key` when the person clicked one, else This computer inside Comfy Desktop, whether or not its ComfyUI is running, else Comfy Cloud. Calls `toLocal` at once when the choice is This computer; `markLocalOff` moves the page to Comfy Cloud when Desktop says this computer cannot run the app. Then marks `#where` ready, so the Run on menu and Run take clicks: the page's own run-on handler is in place by then. */
export function startWhere(desk, key, toLocal) {
  const saved = localStorage.getItem(key)
  if (saved === 'local' || (!saved && typeof desk?.getLocal === 'function'))
    toLocal()
  document.getElementById('where')?.setAttribute('data-ready', '')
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
  else local.title = `${t('notOnThisComputer')}: ${s.error}`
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

const option = (text, value, busy = false) => {
  const o = document.createElement('option')
  o.value = value
  o.textContent = text
  if (busy) o.dataset.busy = ''
  return o
}

const fits = (b, min) => !min || !!(b.version && atLeast(b.version, min))

const buildText = (b) => {
  const name = [b.name, b.version && shortVersion(b.version)]
    .filter(Boolean)
    .join(' ')
  const state = b.busyWith
    ? t('buildBusy')
    : b.running
      ? t('buildRunning')
      : ''
  return state ? `${name} · ${state}` : name
}

const fitting = (builds, min) =>
  Array.isArray(builds) ? builds.filter((b) => fits(b, min)) : null

const listBuilds = (desk, min) =>
  desk.localBuilds().then(
    (builds) => fitting(builds, min),
    () => null
  )

const firstChoice = (builds) =>
  (builds.find((b) => b.running) ?? builds[0])?.id ?? ''

let listed = []
let ownIds = []

const buildRunning = (id) => {
  const build = listed.find((b) => b.id === (id ?? firstChoice(listed)))
  return build ? !!build.running : lastRunning
}

/** The build a This computer run goes to now: the build shown in the build menu, else the one it would open on. Null while the place picked is Comfy Cloud, or before the build menu has read Desktop's builds. */
export function runBuild() {
  const where = document.getElementById('where')
  const local = where?.querySelector('[data-where="local"]')
  const picked = local?.classList.contains('on') ? 'local' : 'cloud'
  if (picked !== 'local') return null
  return shownBuild ?? (firstChoice(listed) || null)
}

/** "Waiting for {app} to finish", or the `short` "Waiting for {app}", while the build `id` works on another app's run, as Desktop last told; "another app" when Desktop gives no name. Else null. */
export function waitingFor(id, short = false) {
  const busy = id ? listed.find((b) => b.id === id)?.busyWith : null
  if (!busy || ownIds.includes(busy.appId)) return null
  return t(short ? 'waitingForAppShort' : 'waitingForApp', {
    app: busy.title || t('anotherApp')
  })
}

const fillBuilds = (select, builds, keep) => {
  select.replaceChildren(...builds.map((b) => option(buildText(b), b.id, !!b.busyWith)))
  const listed = !!keep && builds.some((b) => b.id === keep)
  select.value = listed ? keep : firstChoice(builds)
  return listed
}

/**
 * Puts a menu of the person's ComfyUI builds under the run-on choice, shown while This computer is picked. The menu
 * opens on the build the person picked, kept for every app, when it fits this app; else on the first running build in
 * Desktop's list, which comes most recently launched first; else on the most recently launched build. The build shown
 * is sent to Comfy Desktop with each This computer run. Only builds Desktop would run for this app are listed: one
 * older than the app needs, or of unknown version when the app needs a minimum, is left out. The menu reads Desktop's
 * builds again when the page comes back into view and before each run: a picked build that is gone moves the menu to
 * the build it would open on, with a note naming both, and the next run stops once with that note. Shows nothing, and
 * sends no build, while fewer than two builds fit, and appears once a later read finds two. Marks the run-on choice
 * `data-running` while a build that fits is running, so the Run on menu can start on it before the person picks, and
 * `data-busy` while the only build that fits works on an app's run. A build working on an app's run is marked busy, and
 * stays pickable. On a Desktop that tells when a build becomes busy or free,
 * the menu follows at once. Returns the menu, or null when it is not shown yet; shows nothing when Desktop cannot list
 * builds. The optional callback receives the selected build and the eligible list on each refresh or pick.
 * @param {ReturnType<typeof localDesk>} desk
 * @param {(selected: {id: string, name: string} | undefined, builds: {id: string, name: string}[]) => void} [onBuilds]
 */
export async function mountBuildPicker(desk, onBuilds) {
  const seg = document.getElementById('where')
  if (!seg || typeof desk?.localBuilds !== 'function') return null
  const min = await minVersion()
  let builds = await listBuilds(desk, min)
  if (!builds) return null
  listed = builds
  const app = await pageApp()
  ownIds = [app?.id, app?.slug, location.pathname.split('/').at(-2)].filter(
    Boolean
  )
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
  let lost = null
  const nameOf = (id) => builds.find((b) => b.id === id)?.name ?? id
  goneText = () =>
    select.value
      ? t('buildGone', { name: lost, next: nameOf(select.value) })
      : ''
  const drawNote = () => {
    const text = lost ? goneText() : ''
    note.hidden = !text
    note.textContent = text
  }
  drawWords('buildGone', drawNote)
  const markRunning = () => {
    if (builds.some((b) => b.running)) seg.dataset.running = '1'
    else delete seg.dataset.running
    if (few && builds[0]?.busyWith) seg.dataset.busy = '1'
    else delete seg.dataset.busy
  }
  let picked = fillBuilds(select, builds, savedBuild()) ? savedBuild() : null
  const reportBuilds = () =>
    onBuilds?.(builds.find((build) => build.id === select.value), builds)
  shownBuild = few ? null : select.value || null
  markRunning()
  const show = () => {
    box.hidden =
      few ||
      !seg.querySelector('[data-where="local"]')?.classList.contains('on')
  }
  select.addEventListener('change', () => {
    saveBuild(select.value)
    picked = select.value || null
    shownBuild = select.value || null
    lost = null
    stopOnce = false
    drawNote()
    reportBuilds()
  })
  const takeBuilds = (now) => {
    const wasShown = !few
    const had = picked
    const name = nameOf(had)
    builds = now
    listed = now
    few = now.length < 2
    const keep = had ?? savedBuild()
    picked = fillBuilds(select, now, keep) ? keep : null
    shownBuild = few ? null : select.value || null
    markRunning()
    if (!few && !box.isConnected) seg.after(box)
    show()
    if (wasShown && had && !picked) {
      lost = name
      stopOnce = true
    }
    if (picked) {
      lost = null
      stopOnce = false
    }
    drawNote()
    reportBuilds()
  }
  recheckBuild = async () => {
    const now = await listBuilds(desk, min)
    if (now) takeBuilds(now)
  }
  if (typeof desk.onLocalBuildsChanged === 'function')
    desk.onLocalBuildsChanged((all) => {
      const now = fitting(all, min)
      if (now) takeBuilds(now)
    })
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
  reportBuilds()
  return few ? null : select
}
