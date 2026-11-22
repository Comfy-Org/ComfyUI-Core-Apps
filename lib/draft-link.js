import { t } from './copy.js'
import { inDesktop } from './hub-session.js'

const PREVIEW_HOST = /^comfy-website-preview-pr-([1-9][0-9]{0,6})\.vercel\.app$/
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

function previewPr(place) {
  if (place.protocol !== 'https:' || place.port !== '') return null
  return PREVIEW_HOST.exec(place.hostname)?.[1] ?? null
}

/** Where this page's draft comes from ('PR 683', or the local host while developing), or null on a published site. */
export function draftSource(place = window.location) {
  const pr = previewPr(place)
  if (pr) return t('draftFromPr', { pr }, `PR ${pr}`)
  return LOCAL_HOSTS.has(place.hostname) ? place.host : null
}

/** The link that asks Comfy Desktop to open this page as a draft app. */
export function desktopLink(place = window.location) {
  const page = place.origin + place.pathname + place.search
  return `comfy://open-app?url=${encodeURIComponent(page)}`
}

const BAR_STYLE = [
  'display:flex',
  'align-items:center',
  'gap:12px',
  'padding:10px 16px',
  'background:oklch(0.3 0.08 85)',
  'color:oklch(0.95 0.03 85)',
  'font-size:13px'
].join(';')

const OPEN_STYLE = [
  'margin-left:auto',
  'padding:6px 12px',
  'border-radius:8px',
  'background:oklch(0.95 0.03 85)',
  'color:oklch(0.2 0.03 85)',
  'font-weight:600',
  'text-decoration:none',
  'white-space:nowrap'
].join(';')

/** Puts the draft bar with its Open in Comfy Desktop button at the top of a draft page opened in a browser. */
export function showDraftBar(doc = document, place = window.location) {
  if (inDesktop() || doc.querySelector('.draft-bar')) return null
  const source = draftSource(place)
  if (!source) return null
  const bar = doc.createElement('div')
  bar.className = 'draft-bar'
  bar.setAttribute('role', 'note')
  bar.style.cssText = BAR_STYLE
  const words = doc.createElement('span')
  words.textContent = t('draftBar', { source }, `Draft app from ${source}. Not published.`)
  const open = doc.createElement('a')
  open.className = 'draft-open'
  open.href = desktopLink(place)
  open.style.cssText = OPEN_STYLE
  open.textContent = t('draftOpenInDesktop', {}, 'Open in Comfy Desktop')
  bar.append(words, open)
  doc.body.prepend(bar)
  const room = () =>
    doc.documentElement.style.setProperty('--draft-bar', `${bar.offsetHeight}px`)
  room()
  if (typeof ResizeObserver === 'function') new ResizeObserver(room).observe(bar)
  return bar
}

if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', () => showDraftBar(), {
    once: true
  })
else showDraftBar()
