import { recentOf } from './asset-pick.js'
import { t } from './copy.js'
import { icon } from './icons.js?v=2026-11-30'
import { tryExamples } from './try-examples.js'

const VIDEO_ICON =
  '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>'

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...kids.filter((kid) => kid != null))
  return node
}

function kindIcon(kind) {
  if (kind !== 'video') return icon('imageUp')
  const box = document.createElement('template')
  box.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${VIDEO_ICON}</svg>`
  return box.content.firstElementChild
}

function actionButton(copyKey, title, glyph, onClick, attrs = {}) {
  const button = el('button', { type: 'button', class: 'media-action', title, 'aria-label': title, 'data-copy-title': copyKey, ...attrs }, icon(glyph, 16))
  button.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onClick()
  })
  return button
}

/** The icon buttons of a picked picture or clip, for the right of its field title: the upload icon replaces the file (`onReplace`, titled `replaceTitle` from the copy key `replaceKey`) and × removes it (`onRemove`). The stage (`lib/create.js`) hears every × and clears that input from its view. `label` names the field for screen readers. */
export function mediaActions({ label, replaceKey = 'importNewPicture', replaceTitle = t('importNewPicture', {}, 'Import a new picture'), onReplace, onRemove }) {
  return el(
    'div',
    { class: 'media-actions', role: 'group', 'aria-label': label },
    actionButton(replaceKey, replaceTitle, 'upload', onReplace),
    actionButton('remove', t('remove', {}, 'Remove'), 'x', onRemove, { 'data-media-remove': true })
  )
}

/** Lets a shown picture or clip take a dropped file, which goes to `onFiles`. */
export function takeDrops(frame, onFiles) {
  frame.addEventListener('dragover', (e) => {
    e.preventDefault()
    frame.classList.add('over')
  })
  frame.addEventListener('dragleave', () => frame.classList.remove('over'))
  frame.addEventListener('drop', (e) => {
    e.preventDefault()
    frame.classList.remove('over')
    if (e.dataTransfer?.files?.length) onFiles([...e.dataTransfer.files])
  })
}

function shownMedia({ url, kind }, label) {
  if (kind !== 'video') return el('img', { src: url, alt: label })
  const video = el('video', { src: url, muted: true, playsinline: true, autoplay: true, loop: true, controls: true, 'aria-label': label })
  video.muted = true
  return video
}

function focusIn(node) {
  const target = node?.querySelector?.('.media-shown') ?? (node?.matches?.('.drop') ? node : node?.querySelector?.('.drop:not([hidden])'))
  if (!target) return
  if (target.matches('.media-shown') || target.tabIndex >= 0) target.focus()
  else target.querySelector('input[type="file"]')?.focus()
}

let replacing = null
addEventListener('cancel', (e) => { if (e.target?.type === 'file') replacing = null }, true)

function focusAfterRemove(field, onRemove) {
  return () => {
    const list = field.parentElement
    const at = list ? [...list.children].indexOf(field) : -1
    onRemove()
    requestAnimationFrame(() => {
      if (field.isConnected || !list) return
      focusIn(list.children[at] ?? list.lastElementChild)
    })
  }
}

/** The one way every app shows a picture or clip input: its title, its drop zone `zone` while empty, and once `shown` (`{ url, kind, w, h }`) is picked, the upload and × icons in the title row, the file at full width and its resolution under it. A clip plays muted on a loop with player controls. */
export function mediaField({ label, zone, shown, replaceKey, replaceTitle, accept, onReplace, onRemove, onFiles }) {
  const name = typeof label === 'string' ? label : label.textContent
  const head = el('div', { class: 'field-head' }, el('div', { class: 'label' }, label))
  const field = el('div', { class: 'media-field' }, head)
  if (zone) {
    zone.hidden = !!shown
    field.append(zone)
  }
  if (!shown) return field
  const zoneInput = zone?.querySelector('input[type="file"]')
  let replace = onReplace ?? (zoneInput && (() => zoneInput.click()))
  if (!replace) {
    const input = el('input', { type: 'file', accept, hidden: true, 'data-stage-skip': true })
    input.addEventListener('change', () => {
      if (input.files?.length) onFiles([...input.files])
      input.value = ''
    })
    field.append(input)
    replace = () => input.click()
  }
  const startReplace = replace
  replace = () => {
    replacing = { name, url: shown.url }
    startReplace()
  }
  head.append(mediaActions({ label: name, replaceKey, replaceTitle, onReplace: replace, onRemove: focusAfterRemove(field, onRemove) }))
  const frame = el('div', { class: 'media-shown', tabindex: '-1' }, shownMedia(shown, name))
  if (onFiles) takeDrops(frame, onFiles)
  field.append(frame)
  if (shown.w && shown.h) field.append(el('p', { class: 'media-caption' }, `${shown.w} × ${shown.h}`))
  if (replacing?.name === name && replacing.url !== shown.url) {
    replacing = null
    requestAnimationFrame(() => {
      if (frame.isConnected) frame.focus()
    })
  }
  return field
}

/** The drop zone of a picture or clip input, for `mediaField`: the shortcut button (`tryExamples`) and drag and drop. The shortcut opens the samples and, in Comfy Desktop, a Recent tab; a picked recent file goes to `onFiles`, and a file Desktop cannot read to `onError` as a short message. Recent leaves out files over `maxBytes` when given, and takes the input's `latestChoice()` as `choice` (see `recentRow`). */
export function mediaZone({ input, hint, kind = 'image', samples = [], onPick, onFiles, onError, maxBytes, choice }) {
  const zone = el('label', { class: 'drop' }, input)
  const { door } = tryExamples({ samples, onPick, recent: { kinds: [kind], onPick: (file) => onFiles([file]), onError, maxBytes, choice } })
  if (door) zone.append(door)
  zone.append(el('span', { class: 'drop-hint' }, kindIcon(kind), el('span', {}, hint)))
  zone.addEventListener('dragover', (e) => {
    if (e.target !== input) e.preventDefault()
  })
  zone.addEventListener('drop', (e) => {
    if (e.target === input || !e.dataTransfer?.files?.length) return
    e.preventDefault()
    onFiles(e.dataTransfer.files)
  })
  return zone
}

const zoneSamples = new WeakMap()

function drawSamples(zone) {
  for (const old of zone.querySelectorAll(':scope > .try-door')) old.remove()
  const given = zoneSamples.get(zone)
  const { door } = tryExamples({ samples: given?.samples ?? [], onPick: given?.onPick, recent: recentOf(zone) })
  if (door) zone.insertBefore(door, zone.querySelector(':scope > .drop-hint'))
}

/** Gives a drop zone a page draws itself its samples and draws the shortcut button: its samples and its Recent tab (`addRecent` in `lib/asset-pick.js`), so call `addRecent` first. */
export function addSamples(zone, samples, onPick) {
  zoneSamples.set(zone, { samples, onPick })
  drawSamples(zone)
}

/** The app's catalog examples as samples: the file each example started from, shown by `thumbOf(ex)` when the page gives a small picture that looks like that file (SDR to HDR's still), so the shortcut does not download full files to draw its cards. */
export const examplesAsSamples = (examples, sourceOf, thumbOf) =>
  examples
    .map((ex) => {
      const thumb = thumbOf?.(ex)
      return { src: sourceOf(ex), label: ex.title, kind: ex.kind === 'video' ? 'video' : 'image', ...(typeof thumb === 'string' && thumb ? { thumb } : {}) }
    })
    .filter((sample) => typeof sample.src === 'string' && sample.src)

/** Fetches a sample as a File, named after its URL. */
export async function sampleAsFile(src, fallbackExt = '') {
  const blob = await (await fetch(src)).blob()
  const name = src.split('/').pop() ?? 'sample'
  return new File([blob], /\.[a-z0-9]+$/i.test(name) ? name : `${name}${fallbackExt}`, { type: blob.type })
}
