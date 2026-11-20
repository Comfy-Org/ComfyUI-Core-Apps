import { recentOf } from './asset-pick.js'
import { icon } from './panel.js'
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

/** A picked picture or clip inside a media input: its thumbnail, its tag under it, and a remove button. */
export function mediaTile({ url, tag, kind = 'image', onRemove }) {
  const remove = el('button', { type: 'button', class: 'x', title: 'Remove', 'aria-label': tag ? `Remove ${tag}` : 'Remove' }, '×')
  remove.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onRemove()
  })
  const media =
    kind === 'video'
      ? el('video', { src: url, muted: true, playsinline: true, preload: 'metadata' })
      : el('img', { src: url, alt: '' })
  return el('span', { class: 'pic' }, media, tag ? el('em', {}, tag) : null, remove)
}

/** The one input for pictures and clips in every app: a drop zone with the shortcut button (`tryExamples`) while it can take a file, the picked tiles once it has some, and drag and drop. The shortcut opens the samples while the zone is empty and, in Comfy Desktop, a Recent tab while the input can take another file; a picked recent file goes to `onFiles`, and a file Desktop cannot read to `onError` as a short message. Recent leaves out files over `maxBytes` when given, and takes the input's `latestChoice()` as `choice` (see `recentRow`). */
export function mediaZone({ input, tiles = [], hint, kind = 'image', full = false, samples = [], onPick, onFiles, onError, maxBytes, choice }) {
  const zone = el('label', { class: `drop${full ? ' full' : ''}` }, input)
  const recent = !full && (!tiles.length || input.multiple) ? { kinds: [kind], onPick: (file) => onFiles([file]), onError, maxBytes, choice } : null
  const { door } = tryExamples({ samples: tiles.length ? [] : samples, onPick, recent })
  if (tiles.length) zone.append(el('span', { class: 'pic-row' }, ...tiles))
  if (door) zone.append(door)
  if (!full) zone.append(el('span', { class: 'drop-hint' }, tiles.length ? null : kindIcon(kind), el('span', {}, hint)))
  zone.addEventListener('dragover', (e) => {
    if (e.target !== input) e.preventDefault()
  })
  zone.addEventListener('drop', (e) => {
    if (e.target === input || full || !e.dataTransfer?.files?.length) return
    e.preventDefault()
    onFiles(e.dataTransfer.files)
  })
  return zone
}

const zoneSamples = new WeakMap()

/** Draws the shortcut button into a drop zone a page draws itself, while the zone shows no picked file: its samples (`addSamples`) and its Recent tab (`addRecent` in `lib/asset-pick.js`). */
export function drawSamples(zone) {
  for (const old of zone.querySelectorAll(':scope > .try-door')) old.remove()
  if (zone.classList.contains('has')) return
  const given = zoneSamples.get(zone)
  const { door } = tryExamples({ samples: given?.samples ?? [], onPick: given?.onPick, recent: recentOf(zone) })
  if (door) zone.insertBefore(door, zone.querySelector(':scope > .drop-hint'))
}

/** Gives a drop zone a page draws itself its samples, and draws them. Call drawSamples again whenever the page empties the zone. */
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
