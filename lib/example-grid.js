import { exampleRatio } from './card-media.js'
import { fillCopy, t } from './copy.js'

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...kids.filter((kid) => kid != null))
  return node
}

const onScreen = new IntersectionObserver(
  (seen) => {
    for (const e of seen) {
      if (!e.isIntersecting) e.target.pause()
      else if (!reducedMotion.matches) e.target.play().catch(() => {})
    }
  },
  { rootMargin: '200px' }
)

const FIT = 'display:block;width:100%;height:auto'

function still(ex) {
  if (ex.kind === 'video') {
    const video = el('video', { src: ex.src, poster: ex.poster || null, preload: ex.poster ? 'none' : 'metadata', loop: true, playsinline: true, 'aria-label': ex.title ?? '', style: FIT })
    video.muted = true
    onScreen.observe(video)
    return video
  }
  const img = el('img', { src: ex.poster || ex.src, alt: ex.title ?? '', loading: 'lazy', decoding: 'async', draggable: 'false', style: FIT })
  if (ex.poster && ex.src) img.addEventListener('error', () => { img.src = ex.src }, { once: true })
  return img
}

function shotOf(ex, media) {
  const own = media?.(ex)
  if (!own) return still(ex)
  if (own.video) onScreen.observe(own.video)
  if (reducedMotion.matches) for (const video of own.box.querySelectorAll('video:not([poster])')) video.setAttribute('preload', 'metadata')
  return own.box
}

function card(ex, { onUse, media }) {
  const use = el('button', { type: 'button', 'data-example-use': true }, 'Use')
  use.addEventListener('click', () => onUse(ex))
  return el(
    'figure',
    { class: 'card', 'data-example-id': ex.id ?? null, style: exampleRatio(ex) },
    el('div', { class: 'shot', style: 'aspect-ratio:auto' }, shotOf(ex, media)),
    el('figcaption', { class: 'cap' }, el('p', {}, ex.title ?? ''), use)
  )
}

function empty(section) {
  addEventListener('comfyappscopy', () => fillCopy(section))
  return el('p', { 'data-copy': 'examplesEmpty', style: 'color:var(--muted-foreground)' }, t('examplesEmpty', {}, 'No examples yet.'))
}

/**
 * Draws an app's catalog examples into its Examples tab the first time the tab is shown. Each card shows the
 * example's still (`poster`, the catalog's small WebP) and never downloads the full file to draw itself: a clip loads
 * while its card is on screen and plays, and a picture's full file loads only when the person uses it. An example
 * with no still shows its full file, lazily, and a picture whose still fails to load falls back to its full file. A
 * card carries its example's `id` (`data-example-id`), so telemetry names the right example even when two share a
 * still. `onUse` gets the example the person picks. `media(ex)` may draw a card's picture box itself and return
 * `{ box, video }`, or nothing for the still; its `video` plays while the card is on screen, so it must not load
 * before (`preload="none"`, no `autoplay`). When reduced motion is preferred nothing plays,
 * so a clip in that box with no `poster` loads only its first frame (`preload="metadata"`).
 */
export function showExamples(section, examples, { onUse, media } = {}) {
  const shown = examples.filter((ex) => ex && (ex.poster || ex.src))
  const draw = () =>
    section.replaceChildren(
      shown.length
        ? el('div', { class: 'grid' }, ...shown.map((ex) => card(ex, { onUse, media })))
        : empty(section)
    )
  if (!section.hidden) return draw()
  const opened = new MutationObserver(() => {
    if (section.hidden) return
    opened.disconnect()
    draw()
  })
  opened.observe(section, { attributes: true, attributeFilter: ['hidden'] })
}
