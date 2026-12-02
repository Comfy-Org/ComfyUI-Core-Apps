import { t } from './copy.js'
import { pageApp, track } from './track.js'

const SECRET = /^(api_key_comfy_org|auth_token_comfy_org)$/i

/** A copy of an API-format graph with no Comfy keys or tokens in it. */
export function exportable(graph) {
  const out = {}
  for (const [id, node] of Object.entries(graph ?? {})) {
    if (!node || typeof node.class_type !== 'string') continue
    const inputs = {}
    for (const [k, v] of Object.entries(node.inputs ?? {}))
      if (!SECRET.test(k)) inputs[k] = structuredClone(v)
    out[id] = { class_type: node.class_type, inputs }
    if (node._meta) out[id]._meta = structuredClone(node._meta)
  }
  return out
}

const appName = () =>
  document.title
    .split('·')[0]
    .replace(/[^A-Za-z0-9 -]/g, '')
    .trim() || t('comfyApp')

/** The name a workflow gets in ComfyUI, as in "Text to Image - 2026-11-09 14.05". */
export function workflowName(app = appName(), when = Date.now()) {
  const d = new Date(when)
  const p = (n) => String(n).padStart(2, '0')
  return `${app} - ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`
}

/** Comfy Desktop's local bridge, else the older all-in-one bridge. */
const desktopBridge = () => window.comfyDesktopLocal ?? window.comfyDesktopApps

const slug = () => appName().toLowerCase().replace(/\s+/g, '-')

async function keepFile(graph, name) {
  const text = JSON.stringify(graph, null, 2)
  const bridge = window.comfyDesktopApps
  if (typeof bridge?.saveFile === 'function') {
    const saved = await bridge
      .saveFile(new TextEncoder().encode(text), slug(), 'workflow', 'json')
      .catch(() => null)
    if (saved?.path)
      return t('savedFile', {
        path: saved.path.split(/[\\/]/).slice(-3).join('/')
      })
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = `${name}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return t('savedDownload', { name: a.download })
}

const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Of the layouts in an app's `layout.json`, the one that lists every node of the prompt under its id with the same node type, and the fewest nodes the prompt lacks; null when none lists them all. */
export function layoutFor(file, prompt) {
  const layouts = Array.isArray(file?.layouts) ? file.layouts : []
  const run = Object.entries(prompt)
  let best = null
  for (const layout of layouts) {
    if (!isRecord(layout) || !isRecord(layout.nodes)) continue
    const fits = ([id, node]) =>
      Object.hasOwn(layout.nodes, id) && layout.nodes[id]?.type === node?.class_type
    if (!run.every(fits)) continue
    if (!best || Object.keys(layout.nodes).length < Object.keys(best.nodes).length) best = layout
  }
  return best
}

const words = (key) => {
  const text = typeof key === 'string' ? t(key) : null
  return typeof text === 'string' && text !== key ? text : null
}

function inWords(layout) {
  const list = (items, field) =>
    (Array.isArray(items) ? items : []).flatMap((item) => {
      const text = words(item?.[field])
      return text === null ? [] : [{ ...item, [field]: text }]
    })
  return {
    nodes: layout.nodes,
    groups: list(layout.groups, 'title'),
    notes: list(layout.notes, 'text')
  }
}

const LAYOUT_WAIT_MS = 2000

async function readLayout(prompt) {
  try {
    const r = await fetch(new URL('layout.json', location.href))
    const layout = r?.ok ? layoutFor(await r.json(), prompt) : null
    return layout && inWords(layout)
  } catch {
    return null
  }
}

const appLayout = (prompt) =>
  Promise.race([
    readLayout(prompt),
    new Promise((resolve) => setTimeout(() => resolve(null), LAYOUT_WAIT_MS))
  ])

const PROMPT_ID = /^[A-Za-z0-9-]{1,64}$/

/** Opens a run's graph in Comfy Desktop's ComfyUI or Cloud window, laid out by the app's `layout.json` when it has one and showing the run's outputs by its `promptId`, else saves it to drag in. */
export async function openInComfy({ graph, where, when, build, promptId }) {
  const prompt = exportable(graph)
  if (!Object.keys(prompt).length)
    throw new Error(t('noWorkflow'))
  track('open_in_comfyui', { where: where === 'local' ? 'local' : 'cloud' })
  const name = workflowName(appName(), when)
  const bridge = desktopBridge()
  let why = ''
  if (typeof bridge?.openInComfy === 'function') {
    const layout = await appLayout(prompt)
    const r = await bridge
      .openInComfy({
        prompt,
        where: where === 'local' ? 'local' : 'cloud',
        name,
        ...(where === 'local' && typeof build === 'string' ? { build } : {}),
        ...(layout ? { layout } : {}),
        ...(typeof promptId === 'string' && PROMPT_ID.test(promptId) ? { promptId } : {})
      })
      .catch(() => null)
    if (r?.opened) return { opened: true, note: t('openedInComfy') }
    if (r?.error) why = r.error
  }
  const saved = await keepFile(prompt, name)
  return {
    opened: false,
    note: why ? t('dragFileWhy', { why, saved }) : t('dragFile', { saved })
  }
}

const MENU =
  'position:fixed;z-index:50;min-width:200px;padding:4px;border-radius:10px;background:#18181b;border:1px solid #27272a;box-shadow:0 8px 24px #0008'
const ITEM =
  'display:block;width:100%;padding:7px 10px;border:0;border-radius:7px;background:none;color:#e4e4e7;font:inherit;font-size:13px;text-align:left;cursor:pointer'

function pickFrom(button, builds, lastId) {
  return new Promise((resolve) => {
    const menu = document.createElement('div')
    menu.style.cssText = MENU
    const head = document.createElement('div')
    head.style.cssText = 'padding:6px 10px 4px;color:#71717a;font-size:12px'
    head.textContent = t('openIn')
    menu.append(head)
    const done = (value) => {
      menu.remove()
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
      resolve(value)
    }
    const outside = (e) => {
      if (!menu.contains(e.target)) done(null)
    }
    const escape = (e) => {
      if (e.key === 'Escape') done(null)
    }
    for (const b of builds) {
      const item = document.createElement('button')
      item.type = 'button'
      item.style.cssText = ITEM
      item.textContent =
        b.id === lastId ? t('lastUsed', { name: b.name }) : b.name
      item.onmouseenter = () => (item.style.background = '#27272a')
      item.onmouseleave = () => (item.style.background = 'none')
      item.onclick = () => done(b.id)
      menu.append(item)
    }
    document.body.append(menu)
    const r = button.getBoundingClientRect()
    const below = r.bottom + 4 + menu.offsetHeight <= innerHeight
    menu.style.top = `${below ? r.bottom + 4 : Math.max(4, r.top - 4 - menu.offsetHeight)}px`
    menu.style.left = `${Math.max(4, Math.min(r.left, innerWidth - menu.offsetWidth - 4))}px`
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
  })
}

const withV = (version) => `v${String(version).replace(/^v/i, '')}`

const APP_WAIT_MS = 2000

const appMinVersion = () =>
  Promise.race([
    pageApp().then((app) => app?.min_comfyui_version),
    new Promise((resolve) => setTimeout(resolve, APP_WAIT_MS))
  ]).then((min) => (typeof min === 'string' && min ? min : null))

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

const notTooOld = (b, min) => !min || !b.version || atLeast(b.version, min)

const ranOn = (job) =>
  job?.where === 'local' && typeof job.build === 'string' && job.build
    ? job.build
    : null

async function pickBuild(button, job, menu) {
  const bridge = desktopBridge()
  if (job?.where !== 'local' || typeof bridge?.localBuilds !== 'function')
    return undefined
  const all = await bridge.localBuilds().catch(() => [])
  if (!Array.isArray(all) || !all.length) return undefined
  const made = all.some((b) => b.id === ranOn(job)) ? ranOn(job) : null
  if (made && !menu) return made
  const min = await appMinVersion()
  const builds = all.filter((b) => notTooOld(b, min))
  if (!builds.length) return { tooOld: min }
  if (builds.length === all.length && builds.length < 2) return undefined
  if (builds.length < 2) return builds[0].id
  return pickFrom(button, builds, all[0]?.id)
}

/** A click handler for an "Open in ComfyUI" button; the button shows how it went. A This computer run that saved the `build` it went to opens there while Desktop still lists that build; otherwise, or with `menu`, the person picks the build from a menu when more than one fits, with the build Desktop used last marked. `button` is the button that shows how it went, when the click comes from another element. */
export function openInComfyClick(run, say, { menu = false, button } = {}) {
  return async (e) => {
    const b = button ?? e.currentTarget
    if (b.disabled) return
    const job = typeof run === 'function' ? run() : run
    const label = b.textContent
    b.disabled = true
    b.textContent = t('opening')
    const restore = () => {
      b.textContent = label
      b.disabled = false
    }
    const build = await pickBuild(b, job, menu).catch(() => undefined)
    if (build === null) return restore()
    if (build?.tooOld) {
      const min = withV(build.tooOld)
      const note = t('noBuildFits', { min }, `Your ComfyUI is too old for this app. Update it to ${min} or newer.`)
      b.title = note
      say?.(note)
      return restore()
    }
    let r
    try {
      r = await openInComfy({ ...job, build })
    } catch (err) {
      r = { opened: false, note: err.message }
    }
    b.textContent = r.opened ? t('opened') : t('saved')
    b.title = r.note
    say?.(r.note)
    setTimeout(() => {
      b.textContent = label
      b.disabled = false
    }, 3000)
  }
}

/** The Open in ComfyUI `button` beside an arrow that opens the build menu, for a This computer run that saved the build it went to, inside Comfy Desktop; the button alone otherwise. */
export function withBuildMenu(button, run, say) {
  const job = typeof run === 'function' ? run() : run
  if (!ranOn(job) || typeof desktopBridge()?.localBuilds !== 'function')
    return button
  const arrow = document.createElement('button')
  arrow.type = 'button'
  arrow.className = button.className
  arrow.textContent = '▾'
  arrow.title = t('openIn')
  arrow.setAttribute('aria-label', t('openIn'))
  arrow.onclick = openInComfyClick(run, say, { menu: true, button })
  const pair = document.createElement('span')
  pair.style.cssText = 'display:inline-flex;gap:2px'
  pair.append(button, arrow)
  return pair
}
