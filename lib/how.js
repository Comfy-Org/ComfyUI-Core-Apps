import { t } from './copy.js'
import { copyReady } from './hub-session.js'
import { licenseList } from './licenses.js'

const ICONS = {
  imagePlus: '<path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  frame: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
}

function icon(name, size) {
  const span = document.createElement('span')
  span.className = 'how-icon'
  span.setAttribute('aria-hidden', 'true')
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`
  return span
}

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value)
  }
  node.append(...kids.filter((kid) => kid != null))
  return node
}

/** The site's line for `key` with `values`, or `english` when the site copy has none. */
function said(key, english, values) {
  const line = key ? t(key, values) : key
  return line && line !== key ? line : english
}

/** Puts the site copy into each `[data-line]` of the short help, with the line's other data attributes as its values. */
function drawLines(root) {
  for (const node of root.querySelectorAll('[data-line]'))
    node.textContent = said(node.dataset.line, node.textContent, { ...node.dataset })
}

const SHEET_GAP = 8
const SHEET_MIN_HEIGHT = 320

function mountHow() {
  const open = document.getElementById('how-open')
  const short = document.getElementById('how-short')
  const full = document.getElementById('how')
  if (!open || !short) return
  const drawOpen = () => {
    const label = said('howItWorks', open.getAttribute('aria-label') ?? '')
    open.title = label
    open.setAttribute('aria-label', label)
  }
  drawOpen()
  for (const step of short.content.querySelectorAll('[data-icon]')) step.prepend(icon(step.dataset.icon, 22))
  const close = el('button', { type: 'button', class: 'how-close', 'aria-label': said('howClose', 'Close') }, icon('x', 16))
  const details = el('details', { class: 'how-details' }, el('summary', {}, said('howDetails', 'All the details')), el('div', { class: 'how-full' }))
  details.addEventListener('toggle', () => {
    if (details.open && full) details.lastChild.replaceChildren(...full.cloneNode(true).childNodes)
  })
  const start = el('button', { type: 'button', class: 'how-start' }, said('startCreating', 'Start creating'))
  const title = el('h2', { id: 'how-title' }, said(short.dataset.titleLine, short.dataset.title ?? ''))
  const steps = short.content.cloneNode(true)
  drawLines(steps)
  const sheet = el(
    'aside',
    { id: 'how-sheet', class: 'how-sheet', 'data-open': 'false', 'aria-labelledby': 'how-title' },
    el('div', { class: 'how-head' }, title, close),
    steps,
    licenseList(short.dataset.models),
    full ? details : null,
    start
  )
  function placeUnderButton() {
    const button = open.getBoundingClientRect()
    const widest = innerWidth - sheet.offsetWidth - SHEET_GAP
    const below = innerHeight - button.bottom - 2 * SHEET_GAP
    const top = below >= SHEET_MIN_HEIGHT ? button.bottom + SHEET_GAP : SHEET_GAP
    sheet.style.left = `${Math.round(Math.max(SHEET_GAP, Math.min(button.left, widest)))}px`
    sheet.style.top = `${Math.round(top)}px`
    sheet.style.maxHeight = `${Math.round(innerHeight - top - SHEET_GAP)}px`
  }
  function toggle(on = sheet.dataset.open !== 'true', instant = false) {
    if (String(on) === sheet.dataset.open) return
    if (on) placeUnderButton()
    if (instant) sheet.classList.add('how-instant')
    sheet.dataset.open = String(on)
    open.setAttribute('aria-expanded', String(on))
    if (on) close.focus({ preventScroll: true })
    else if (sheet.contains(document.activeElement)) open.focus({ preventScroll: true })
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.remove('how-instant')))
  }
  open.addEventListener('click', () => toggle())
  close.addEventListener('click', () => toggle(false))
  start.addEventListener('click', () => {
    toggle(false)
    document.querySelector('.tabs [data-tab="history"]')?.click()
  })
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheet.dataset.open === 'true') toggle(false, true)
  })
  addEventListener('resize', () => {
    if (sheet.dataset.open === 'true') placeUnderButton()
  })
  document.querySelector('.main')?.append(sheet)
  addEventListener('comfyappscopy', () => {
    drawOpen()
    close.setAttribute('aria-label', said('howClose', close.getAttribute('aria-label') ?? ''))
    details.firstChild.textContent = said('howDetails', details.firstChild.textContent)
    start.textContent = said('startCreating', start.textContent)
    title.textContent = said(short.dataset.titleLine, title.textContent)
    drawLines(sheet)
  })
}

await copyReady()
mountHow()
