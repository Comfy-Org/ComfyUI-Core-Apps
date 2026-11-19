import { t } from './copy.js'
import { copyReady } from './hub-session.js'
import { cardMedia, previewOnHover } from './outputs.js'
import { pageApp, track, tracking } from './track.js'

const USE_LABEL = /^(recreate|use)/i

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
    const use = [...card.querySelectorAll('button')].find((b) =>
      USE_LABEL.test(b.textContent.trim())
    )
    const foot = el('div', { className: 'ex-foot' }, el('span', { className: 'ex-title' }, title))
    if (use) {
      use.textContent = t('exampleUse')
      use.className = 'ex-use'
      use.dataset.track = 'example'
      foot.append(use)
    }
    card.append(foot)
  }
}

function watchCards() {
  markCards()
  new MutationObserver(markCards).observe(section, { childList: true, subtree: true })
}

const absolute = (u) => new URL(u, location.href).href

async function exampleOf(card) {
  const list = (await pageApp())?.examples
  if (!Array.isArray(list)) return undefined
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
    const b = e.target.closest?.('button')
    const card = b?.closest('.card')
    const use =
      b?.classList.contains('ex-use') || USE_LABEL.test(b?.textContent.trim())
    if (!card || !use) return
    exampleOf(card)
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
