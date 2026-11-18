import { t } from './copy.js'
import { copyReady } from './hub-session.js'
import { cardMedia, previewOnHover } from './outputs.js'
import { pageApp, track, tracking } from './track.js'

const TILES = 8
const GOLDEN_ANGLE = 137.5
const USE_LABEL = /^(recreate|use)/i

const section = document.getElementById('examples')
const appId = location.pathname.split('/').filter(Boolean).at(-2)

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

const firstSentence = (text) =>
  (text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text).trim()

function markCards(tiles) {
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
    card.append(el('span', { className: 'ex-title' }, title))
    if (use) {
      use.textContent = t('exampleUse')
      use.className = 'ex-use'
      use.dataset.track = 'example'
      card.append(use)
    }
  }
  const sources = [...section.querySelectorAll('.example-media')]
    .map((m) => (m.tagName === 'VIDEO' ? m.poster : m.currentSrc || m.src))
    .filter(Boolean)
    .slice(0, TILES)
  if (sources.join() === tiles.dataset.sources) return
  tiles.dataset.sources = sources.join()
  tiles.hidden = sources.length === 0
  tiles.replaceChildren(
    ...sources.map((src) => el('img', { src, alt: '', loading: 'lazy' }))
  )
}

async function heroText() {
  try {
    const apps = await (await fetch('/apps/apps.json')).json()
    const at = apps.findIndex((a) => a.id === appId)
    return {
      line: at < 0 ? '' : firstSentence(apps[at].blurb ?? ''),
      hue: ((at < 0 ? 0 : at) * GOLDEN_ANGLE) % 360
    }
  } catch {
    return { line: '', hue: 0 }
  }
}

async function addHero() {
  const tiles = el('div', { className: 'ex-tiles', ariaHidden: 'true' })
  const start = el(
    'button',
    {
      className: 'ex-learn',
      type: 'button',
      onclick: () => document.querySelector('.tabs [data-tab="history"]')?.click()
    },
    t('startCreating')
  )
  const learn = el(
    'button',
    {
      className: 'ex-more',
      type: 'button',
      onclick: () => document.getElementById('how-open')?.click()
    },
    t('learnMore')
  )
  const title = el('h2', {})
  const hero = el(
    'div',
    { className: 'ex-hero', hidden: section.hidden },
    el('div', { className: 'ex-hero-text' }, title, el('div', { className: 'ex-actions' }, start, learn)),
    tiles
  )
  section.before(hero)
  markCards(tiles)
  new MutationObserver(() => markCards(tiles)).observe(section, {
    childList: true,
    subtree: true
  })
  new MutationObserver(() => (hero.hidden = section.hidden)).observe(section, {
    attributes: true,
    attributeFilter: ['hidden']
  })
  const { line, hue } = await heroText()
  title.textContent = line
  hero.style.setProperty('--hero-hue', hue)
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
  addHero()
}
