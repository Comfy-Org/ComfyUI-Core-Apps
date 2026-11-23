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

const WAIT_MS = 2500
const DOWNLOAD_PAGE = '/download/'

const SHADE_STYLE = [
  'position:fixed',
  'inset:0',
  'z-index:1000',
  'display:flex',
  'align-items:center',
  'justify-content:center',
  'padding:16px',
  'background:oklch(0 0 0 / 0.6)'
].join(';')

const POPUP_STYLE = [
  'box-sizing:border-box',
  'width:100%',
  'max-width:380px',
  'padding:20px',
  'border:1px solid oklch(0.3 0.006 286)',
  'border-radius:12px',
  'background:oklch(0.21 0.006 286)',
  'color:oklch(0.95 0.003 286)',
  'font-size:14px',
  'line-height:1.5',
  'box-shadow:0 12px 32px oklch(0 0 0 / 0.5)',
  'outline:none'
].join(';')

const TITLE_STYLE = [
  'margin:0 0 12px',
  'font-size:16px',
  'font-weight:600'
].join(';')

const STEPS_STYLE = [
  'display:grid',
  'gap:6px',
  'margin:0 0 20px',
  'padding-left:20px'
].join(';')

const LINK_STYLE = [
  'color:oklch(0.85 0.12 85)',
  'text-decoration:underline'
].join(';')

const ROW_STYLE = [
  'display:flex',
  'justify-content:flex-end',
  'gap:8px'
].join(';')

const AGAIN_STYLE = [
  'padding:6px 12px',
  'border:0',
  'border-radius:8px',
  'background:oklch(0.95 0.03 85)',
  'color:oklch(0.2 0.03 85)',
  'font:inherit',
  'font-weight:600',
  'cursor:pointer'
].join(';')

const CLOSE_STYLE = [
  'padding:6px 12px',
  'border:1px solid oklch(0.4 0.006 286)',
  'border-radius:8px',
  'background:none',
  'color:inherit',
  'font:inherit',
  'cursor:pointer'
].join(';')

function onLeave(doc, leave) {
  const gone = () => {
    stop()
    leave()
  }
  const hidden = () => {
    if (doc.visibilityState === 'hidden') gone()
  }
  const stop = () => {
    window.removeEventListener('blur', gone)
    window.removeEventListener('pagehide', gone)
    doc.removeEventListener('visibilitychange', hidden)
  }
  window.addEventListener('blur', gone)
  window.addEventListener('pagehide', gone)
  doc.addEventListener('visibilitychange', hidden)
  return stop
}

function button(doc, text, style) {
  const b = doc.createElement('button')
  b.type = 'button'
  b.style.cssText = style
  b.textContent = text
  return b
}

function showFallback(open, doc) {
  if (doc.querySelector('.draft-fallback')) return
  const shade = doc.createElement('div')
  shade.className = 'draft-fallback'
  shade.style.cssText = SHADE_STYLE
  const popup = doc.createElement('div')
  popup.setAttribute('role', 'dialog')
  popup.setAttribute('aria-modal', 'true')
  popup.setAttribute('aria-labelledby', 'draft-fallback-title')
  popup.tabIndex = -1
  popup.style.cssText = POPUP_STYLE
  const title = doc.createElement('h2')
  title.id = 'draft-fallback-title'
  title.style.cssText = TITLE_STYLE
  title.textContent = t('draftNotOpened', {}, "Comfy Desktop didn't open")
  const get = doc.createElement('a')
  get.href = DOWNLOAD_PAGE
  get.target = '_blank'
  get.rel = 'noopener'
  get.style.cssText = LINK_STYLE
  get.textContent = t(
    'draftGetDesktop',
    {},
    'Download and install Comfy Desktop'
  )
  const install = doc.createElement('li')
  install.append(get)
  const signIn = doc.createElement('li')
  signIn.textContent = t('draftSignIn', {}, 'Open it and sign in')
  const steps = doc.createElement('ol')
  steps.style.cssText = STEPS_STYLE
  steps.append(install, signIn)
  const close = button(doc, t('draftClose', {}, 'Close'), CLOSE_STYLE)
  const again = button(doc, t('draftTryAgain', {}, 'Try again'), AGAIN_STYLE)
  const row = doc.createElement('div')
  row.style.cssText = ROW_STYLE
  row.append(close, again)
  popup.append(title, steps, row)
  shade.append(popup)
  const keys = (e) => {
    const at = doc.activeElement
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      shut()
    } else if (e.key === 'Tab' && e.shiftKey && (at === get || at === popup)) {
      e.preventDefault()
      again.focus()
    } else if (e.key === 'Tab' && !e.shiftKey && at === again) {
      e.preventDefault()
      get.focus()
    }
  }
  const stopLeave = onLeave(doc, () => shut())
  const shut = () => {
    stopLeave()
    doc.removeEventListener('keydown', keys, true)
    shade.remove()
    open.focus()
  }
  doc.addEventListener('keydown', keys, true)
  shade.addEventListener('click', (e) => {
    if (e.target === shade) shut()
  })
  get.addEventListener('click', () => stopLeave())
  close.addEventListener('click', () => shut())
  again.addEventListener('click', () => {
    shut()
    open.click()
  })
  doc.body.append(shade)
  popup.focus()
}

function watchOpen(open, doc) {
  let stop = () => {}
  open.addEventListener('click', () => {
    stop()
    const timer = setTimeout(() => {
      stop()
      showFallback(open, doc)
    }, WAIT_MS)
    const stopLeave = onLeave(doc, () => stop())
    stop = () => {
      clearTimeout(timer)
      stopLeave()
    }
  })
}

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
  watchOpen(open, doc)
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
