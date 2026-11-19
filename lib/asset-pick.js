import { t } from './copy.js'
import { track } from './track.js'

const LIMIT = 12
const FRESH_MS = 30_000
const CALLS = ['recent', 'fromFile', 'read', 'valueFor']

const refs = new WeakMap()
const rowOptions = new WeakMap()
const rowTurns = new WeakMap()
const zoneOptions = new WeakMap()
const rows = new Set()
const watches = new Set()
const lists = new Map()
let watching = false
let shownWhere = null
let titles = null
let account = 0

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...kids.filter((kid) => kid != null))
  return node
}

function desktopAssets() {
  const bridge = globalThis.comfyDesktopAssets
  return CALLS.every((call) => typeof bridge?.[call] === 'function') ? bridge : null
}

const whereNow = () =>
  document.querySelector('#where button.on')?.dataset.where === 'local' ? 'local' : 'cloud'

const isRef = (got) => typeof got?.ref === 'string' && got.ref !== ''

const typed = (file, kinds) => kinds.some((kind) => file.type.startsWith(`${kind}/`))

/** Desktop's reference that came with a picked or dropped file, or null. A file the page makes anew, such as a smaller copy, carries none. */
export const assetRef = (blob) => (blob ? (refs.get(blob) ?? null) : null)

/** Gives `file`, a new File the page made with the same bytes as `blob`, the reference `blob` came with, and returns `file`. */
export function keepRef(blob, file) {
  const ref = assetRef(blob)
  if (ref && file) refs.set(file, ref)
  return file
}

function refusal(error, kinds) {
  if (error === 'wrong-kind') {
    if (!kinds.includes('video')) return t('assetNotPicture', {}, 'That file is not a picture.')
    if (!kinds.includes('image')) return t('assetNotVideo', {}, 'That file is not a video.')
    return t('assetNotPictureOrVideo', {}, 'That file is not a picture or a video.')
  }
  if (error === 'not-a-file') return t('assetNotAFile', {}, 'Pick a file, not a folder.')
  if (error === 'too-large') return t('assetTooLarge', {}, 'That file is too large to use here.')
  return ''
}

function unread(error) {
  if (error === 'too-large') return t('assetTooLarge', {}, 'That file is too large to use here.')
  if (error === 'missing') return t('assetMissing', {}, 'That file is no longer there.')
  return t('assetNotOpened', {}, 'That file did not open. Try another one.')
}

/**
 * Asks Comfy Desktop for its reference to a file the person dropped or chose, and attaches it, so a run can use the
 * file where it sits. Resolves to '' when the page takes the file as today, and to a short message when Desktop
 * refuses it: a folder, a kind the input does not take, or too large. Without Desktop's assets bridge, for a file
 * Desktop finds no path for, for a file Desktop cannot tell is of a kind the input takes while its type says it is
 * (such as a JPEG named .jfif), or when Desktop fails, the file goes on as today with no reference.
 */
export async function attachRef(file, kinds) {
  const bridge = desktopAssets()
  if (!bridge || typeof File !== 'function' || !(file instanceof File) || refs.has(file)) return ''
  let got
  try {
    got = await bridge.fromFile(file, { kinds })
  } catch {
    return ''
  }
  if (isRef(got)) {
    refs.set(file, got)
    return ''
  }
  if (got?.error === 'wrong-kind' && typed(file, kinds)) return ''
  return refusal(got?.error, kinds)
}

/**
 * The newest choice for one input. `choose()` starts a choice and gives a check that stays true until the person
 * chooses another file for the input or `clear()` empties it, so a page that waits on Desktop (`attachRef`) before it
 * takes a file never takes one the person has since replaced or removed. Given to the input's Recent tab as `choice`,
 * a click on a Recent file starts its choice at once, so a file the person picks while it is still being read wins.
 */
export function latestChoice() {
  let turn = 0
  return {
    choose() {
      const mine = ++turn
      return () => mine === turn
    },
    clear() {
      turn += 1
    }
  }
}

/**
 * The value a run puts where the page puts an uploaded file's name. For a file that came with Desktop's reference it
 * is Desktop's value for `where` (This computer or Comfy Cloud), and nothing is uploaded; otherwise, and whenever
 * Desktop answers with an error or fails, it is what `upload()` answers, as today.
 */
export async function inputValue(blob, where, upload) {
  const ref = assetRef(blob)
  const bridge = desktopAssets()
  if (ref && bridge) {
    try {
      const got = await bridge.valueFor(ref.ref, { where })
      if (typeof got?.value === 'string' && got.value) return got.value
    } catch {}
  }
  return upload()
}

function listFor(where, kinds) {
  const key = `${where}:${[...kinds].sort().join(',')}`
  const kept = lists.get(key)
  if (kept && Date.now() - kept.at < FRESH_MS) return kept.list
  const list = Promise.resolve()
    .then(() => desktopAssets()?.recent({ kinds, where, limit: LIMIT }))
    .then(
      (got) => (Array.isArray(got) ? got.filter(isRef) : []),
      () => []
    )
  lists.set(key, { at: Date.now(), list })
  return list
}

const folderOf = (page) => /^\/apps\/([^/]+)\//.exec(page ?? '')?.[1]

function appTitles() {
  titles ??= Promise.resolve()
    .then(() => fetch('/apps/apps.json'))
    .then((r) => (r.ok ? r.json() : []))
    .then((apps) => {
      const found = new Map()
      for (const app of Array.isArray(apps) ? apps : []) {
        if (typeof app?.title !== 'string' || !app.title) continue
        for (const key of [app.slug, app.id, folderOf(app.page)])
          if (typeof key === 'string' && key && !found.has(key)) found.set(key, app.title)
      }
      return found
    })
    .catch(() => {
      titles = null
      return new Map()
    })
  return titles
}

const fits = (ref, maxBytes) => !(maxBytes > 0) || !(ref.size > maxBytes)

/** True when Comfy Desktop lists a recent result for `kinds` that fits `maxBytes`, for where the run goes now. False without Desktop's assets bridge. */
async function hasRecent({ kinds, maxBytes }) {
  if (!desktopAssets()) return false
  const list = await listFor(whereNow(), kinds)
  return list.some((ref) => fits(ref, maxBytes))
}

const plainName = (app) => app.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
const extOf = (name) => /\.([a-z0-9]{1,5})$/i.exec(name ?? '')?.[1] ?? ''

async function pickRef(ref, button, { onPick, onError, choice }) {
  const bridge = desktopAssets()
  if (!bridge) return
  const asked = account
  const chosen = choice?.choose()
  button.disabled = true
  let got = null
  try {
    got = await bridge.read(ref.ref)
  } catch {}
  button.disabled = false
  if (asked !== account || (chosen && !chosen())) return
  if (!got?.bytes || got.error) {
    onError?.(unread(got?.error))
    refill(true)
    return
  }
  const file = new File([got.bytes], ref.name, { type: typeof got.mime === 'string' ? got.mime : '' })
  refs.set(file, ref)
  track('app_input_recent_picked', { where: ref.where, kind: ref.kind, from_app: ref.app })
  onPick(file)
}

function tile(ref, made, options) {
  const media = ref.thumb
    ? el('img', { src: ref.thumb, alt: ref.name, draggable: 'false' })
    : el('span', { class: 'recent-none', role: 'img', 'aria-label': ref.name }, extOf(ref.name))
  const button = el(
    'button',
    { type: 'button', class: 'recent-pick', title: made ? `${ref.name} · ${made}` : ref.name },
    media,
    made ? el('span', { class: 'recent-app' }, made) : null
  )
  button.addEventListener('click', () => void pickRef(ref, button, options))
  return button
}

async function fill(row) {
  const options = rowOptions.get(row)
  if (!options) return
  const turn = (rowTurns.get(row) ?? 0) + 1
  rowTurns.set(row, turn)
  const [list, names] = await Promise.all([listFor(whereNow(), options.kinds), appTitles()])
  if (rowTurns.get(row) !== turn) return
  if (!row.isConnected) {
    rows.delete(row)
    return
  }
  const tiles = list.filter((ref) => fits(ref, options.maxBytes)).map((ref) => tile(ref, ref.app ? (names.get(ref.app) ?? plainName(ref.app)) : null, options))
  row.replaceChildren(el('span', { class: 'recent-row' }, ...tiles))
  row.hidden = !tiles.length
}

function recheck(watch) {
  const turn = ++watch.turn
  const asked = account
  void hasRecent(watch.options).then((has) => {
    if (turn === watch.turn && asked === account) watch.onChange(has)
  })
}

function refill(stale = false) {
  if (stale) lists.clear()
  for (const row of rows) {
    if (row.isConnected) void fill(row)
    else rows.delete(row)
  }
  for (const watch of watches) {
    if (watch.button.isConnected) recheck(watch)
    else watches.delete(watch)
  }
}

function forget() {
  account += 1
  lists.clear()
  for (const row of rows) {
    row.replaceChildren()
    row.hidden = true
  }
  refill()
}

const whoOf = (state) => JSON.stringify([state?.status ?? null, state?.userId ?? null, state?.workspaceId ?? null])

function watchAccount() {
  const auth = globalThis.comfyDesktopAuth
  if (typeof auth?.onChanged !== 'function') return
  let seen = null
  Promise.resolve()
    .then(() => auth.getState?.())
    .then(
      (state) => {
        if (state) seen ??= whoOf(state)
      },
      () => {}
    )
  auth.onChanged((state) => {
    const now = whoOf(state)
    if (now === seen) return
    seen = now
    forget()
  })
}

function watchWhere() {
  if (watching) return
  watching = true
  shownWhere = whereNow()
  const seg = document.getElementById('where')
  if (seg)
    new MutationObserver(() => {
      const now = whereNow()
      if (now === shownWhere) return
      shownWhere = now
      refill(true)
    }).observe(seg, { subtree: true, attributes: true, attributeFilter: ['class'] })
  window.addEventListener('focus', () => refill())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refill()
  })
  watchAccount()
}

/**
 * The Recent row for an input that takes `kinds` ('image', 'video'): small tiles of the newest app results Comfy
 * Desktop lists for where the run goes, each with the app that made it, leaving out files over `maxBytes` when
 * given. It lists again when the Run on choice changes, and when the page comes back into view after the last list
 * is 30 seconds old. When Comfy Desktop signs in, signs out or changes workspace, the row empties at once and lists
 * again for the new account; a list or read still out for the old account is dropped. Picking a tile reads the file
 * through Desktop and hands `onPick` a File with Desktop's reference attached; a file that cannot be read goes to
 * `onError` as a short message. Given the input's `latestChoice()` as `choice`, a pick starts a choice when it is
 * clicked, and a read that ends after the person chose another file or emptied the input picks and says nothing. The
 * row stays hidden while Desktop lists nothing. Null without Desktop's assets bridge, so the input is drawn as today.
 */
export function recentRow({ kinds, onPick, onError, maxBytes, choice }) {
  if (!desktopAssets()) return null
  const row = el('span', { class: 'recent', role: 'group', 'aria-label': t('recentTitle', {}, 'Recent') })
  row.hidden = true
  rowOptions.set(row, { kinds, onPick, onError, maxBytes, choice })
  rows.add(row)
  watchWhere()
  void fill(row)
  return row
}

/** True while Comfy Desktop's assets bridge is there, so an input can offer Recent. */
export const recentAvailable = () => desktopAssets() !== null

/**
 * Tells `onChange` whether Desktop lists a recent result for `options` (see `hasRecent`), now and again whenever the
 * Run on choice or the account changes or the page comes back into view, for as long as `button` is on the page.
 * Does nothing without Desktop's assets bridge.
 */
export function watchRecent(button, options, onChange) {
  if (!desktopAssets()) return
  const watch = { button, options, onChange, turn: 0 }
  watches.add(watch)
  watchWhere()
  recheck(watch)
}

/** The Recent options a page gave its own drop zone with `addRecent`, or null. */
export const recentOf = (zone) => zoneOptions.get(zone) ?? null

/** Gives a drop zone a page draws itself the Recent tab of its shortcut window (see `recentRow`). `drawSamples` in `lib/media-input.js` draws the shortcut. */
export function addRecent(zone, options) {
  zoneOptions.set(zone, options)
}
