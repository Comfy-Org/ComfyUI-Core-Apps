import { t } from './lib/copy.js'

const view = document.getElementById('view')

let apps = []
const knownIds = new Set()

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v)
  }
  node.append(...children.filter((c) => c != null))
  return node
}

async function readApps() {
  return (
    await (await fetch('/apps/apps.json', { cache: 'no-store' })).json()
  ).filter((a) => Array.isArray(a.steps) || typeof a.page === 'string')
}

function renderList() {
  const fresh = knownIds.size > 0
  const cards = apps.map((app) => {
    const cover = el('div', { class: 'cover' })
    cover.style.setProperty('--a', app.accent?.[0] ?? '#444')
    cover.style.setProperty('--b', app.accent?.[1] ?? '#666')
    if (app.cover) cover.style.backgroundImage = `url("${app.cover}")`
    const isNew = fresh && !knownIds.has(app.id)
    return el(
      'a',
      {
        class: `card${isNew ? ' new' : ''}`,
        href: app.page ?? `#/${app.id}`,
        'data-testid': `app-${app.id}`
      },
      cover,
      el('h3', {}, app.title),
      el('p', {}, app.blurb)
    )
  })
  for (const app of apps) knownIds.add(app.id)
  view.replaceChildren(
    el(
      'p',
      { class: 'intro' },
      t('intro')
    ),
    el('div', { class: 'grid' }, ...cards),
    ...[exploreFeed()].filter(Boolean)
  )
}

const remixHref = (app, ex) =>
  app.page
    ? `${app.page}?example=${encodeURIComponent(ex.id)}`
    : `#/${app.id}?example=${encodeURIComponent(ex.id)}`

const onScreen = new IntersectionObserver(
  (seen) => {
    for (const e of seen) {
      if (e.isIntersecting) e.target.play().catch(() => {})
      else e.target.pause()
    }
  },
  { rootMargin: '200px' }
)
function exampleMedia(ex) {
  if (ex.kind !== 'video')
    return el('img', { src: ex.src, alt: '', loading: 'lazy' })
  const v = el('video', {
    src: ex.src,
    poster: ex.poster ?? '',
    muted: true,
    loop: true,
    playsinline: true,
    preload: 'metadata'
  })
  v.muted = true
  onScreen.observe(v)
  return v
}
function exampleCard(app, ex, { showApp = false } = {}) {
  const card = el(
    'figure',
    {
      class: `ex${ex.kind === 'video' ? ' is-video' : ''}`,
      'data-testid': `example-${app.id}-${ex.id}`
    },
    el(
      'div',
      { class: 'ex-shot' },
      exampleMedia(ex),
      showApp ? el('span', { class: 'ex-tag' }, app.title) : null,
      el(
        'a',
        {
          class: 'btn ex-remix',
          href: remixHref(app, ex),
          'data-testid': `remix-${app.id}-${ex.id}`
        },
        t('remix')
      )
    ),
    el(
      'figcaption',
      {},
      el('b', {}, ex.title),
      ex.made ? el('span', { class: 'hint' }, ex.made) : null
    )
  )
  return card
}

function exploreFeed() {
  const lists = apps.map((a) =>
    (a.examples ?? []).map((ex) => ({ app: a, ex }))
  )
  const mixed = []
  for (let i = 0; lists.some((l) => l[i]); i++)
    for (const l of lists) if (l[i]) mixed.push(l[i])
  if (!mixed.length) return null
  return el(
    'section',
    { class: 'explore', 'data-testid': 'explore' },
    el(
      'h3',
      {},
      t('explore'),
      el('span', { class: 'hint' }, ` ${t('exploreHint')}`)
    ),
    el(
      'div',
      { class: 'ex-grid' },
      ...mixed.map(({ app, ex }) => exampleCard(app, ex, { showApp: true }))
    )
  )
}

function renderShell(app) {
  const examples = (app.examples ?? []).length
    ? el(
        'section',
        { class: 'explore', 'data-testid': 'examples' },
        el(
          'h3',
          {},
          t('examples'),
          el('span', { class: 'hint' }, ` ${t('examplesHint')}`)
        ),
        el(
          'div',
          { class: 'ex-grid' },
          ...app.examples.map((ex) => exampleCard(app, ex))
        )
      )
    : null
  view.replaceChildren(
    el('a', { class: 'back', href: '#/', 'data-testid': 'back' }, t('allApps')),
    el(
      'div',
      { class: 'blocked', 'data-testid': 'app-shell' },
      el('h2', {}, app.title),
      el('p', {}, app.blurb)
    ),
    ...[examples].filter(Boolean)
  )
}

async function show() {
  apps = await readApps()
  const id = location.hash.replace(/^#\/?/, '').replace(/\?.*$/, '')
  const example = new URLSearchParams(location.hash.split('?')[1] ?? '').get(
    'example'
  )
  const app = apps.find((a) => a.id === id)
  if (app?.page)
    return location.assign(
      example ? `${app.page}?example=${encodeURIComponent(example)}` : app.page
    )
  if (app) renderShell(app)
  else renderList()
}

let routing = Promise.resolve()
function route() {
  routing = routing.then(show, show)
  return routing
}

window.addEventListener('hashchange', route)
await route()
