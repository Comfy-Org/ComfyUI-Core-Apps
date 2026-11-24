import { t } from './copy.js'
import { EXAMPLE_USE, isExampleUse } from './example-use.js'
import { copyReady } from './hub-session.js'
import { cardMedia } from './card-media.js'
import { CONTROL_TAGS } from './controls.js'
import { previewOnHover } from './outputs.js'
import { pageApp, track, tracking } from './track.js'

const section = document.getElementById('examples')

const el = (tag, attrs = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), attrs)
  n.append(...kids.filter((k) => k != null))
  return n
}

const exampleMedia = (card) => {
  const shot = card.querySelector('.shot')
  const single =
    shot?.querySelector('.cmp') ||
    shot?.querySelectorAll('img, video').length === 1
  if (
    !single ||
    !card.querySelector('.cap p')?.textContent.trim() ||
    card.querySelector('audio, canvas, .hint3d')
  )
    return null
  return cardMedia(card)
}

function markCards() {
  for (const card of section.querySelectorAll('.card')) {
    if (card.dataset.example) continue
    const media = exampleMedia(card)
    if (!media) continue
    card.dataset.example = 'ready'
    card.classList.add('example')
    media.classList.add('example-media')
    media.closest('.cmp')?.style.removeProperty('aspect-ratio')
    if (media.tagName === 'VIDEO') previewOnHover(card, media)
    const title = card.querySelector('.cap p').textContent.trim()
    const use = card.querySelector(EXAMPLE_USE)
    const foot = el('div', { className: 'ex-foot' }, el('span', { className: 'ex-title' }, title))
    if (use) {
      use.textContent = t('exampleUse')
      use.className = 'ex-use'
      use.dataset.track = 'example'
      if (use.localName === 'comfy-button') {
        use.setAttribute('variant', 'primary')
        use.setAttribute('size', 'md')
      }
      foot.append(use)
      useOnClick(card, use)
    }
    card.append(foot)
  }
}

const OTHER_CONTROLS = `a, input, select, textarea, label, button:not(.ex-use), ${CONTROL_TAGS}`
const TAP_SLOP = 8

function useOnClick(card, use) {
  card.classList.add('ex-pick')
  let press = null
  const dragged = (gesture, e) => {
    if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > TAP_SLOP)
      gesture.dragged = true
    return gesture.dragged
  }
  card.addEventListener('pointerdown', (e) => {
    press = { x: e.clientX, y: e.clientY, dragged: false }
  })
  card.addEventListener('pointermove', (e) => {
    if (press) dragged(press, e)
  })
  card.addEventListener('pointercancel', () => {
    press = null
  })
  card.addEventListener('click', (e) => {
    const gesture = press
    press = null
    if (e.target.closest('.ex-use') || e.target.closest(OTHER_CONTROLS)) return
    if (gesture && dragged(gesture, e)) return
    track('click', { target: 'example' })
    use.click()
  })
}

function watchCards() {
  markCards()
  new MutationObserver(markCards).observe(section, { childList: true, subtree: true })
}

const absolute = (u) => new URL(u, location.href).href

async function exampleOf(card) {
  const list = (await pageApp())?.examples
  if (!Array.isArray(list)) return undefined
  const own = card.dataset.exampleId
  if (own && list.some((ex) => ex.id === own)) return own
  const media = new Set(
    [...card.querySelectorAll('img, video, audio, source')]
      .flatMap((m) => [m.getAttribute('src'), m.getAttribute('poster')])
      .filter(Boolean)
      .map(absolute)
  )
  const text = card.textContent ?? ''
  const bySource = list.find((ex) =>
    [ex.src, ex.poster].some((u) => u && media.has(absolute(u)))
  )
  const byTitle = list
    .filter((ex) => ex.title && text.includes(ex.title))
    .sort((a, b) => b.title.length - a.title.length)[0]
  return (bySource ?? byTitle)?.id
}

function reportExamples() {
  section.addEventListener('click', (e) => {
    if (!isExampleUse(e.target)) return
    exampleOf(e.target.closest('.card'))
      .then((example) => track('example_used', { example }))
      .catch(() => {})
  })
  const asked = new URLSearchParams(location.search).get('example')
  if (!asked) return
  pageApp().then((app) => {
    const list = Array.isArray(app?.examples) ? app.examples : []
    if (list.some((x) => x.id === asked))
      track('example_used', { example: asked })
  })
}

if (section && tracking()) reportExamples()
if (section && document.getElementById('how-open')) {
  await copyReady()
  watchCards()
}
