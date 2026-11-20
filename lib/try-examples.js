import { recentAvailable, recentRow, watchRecent } from './asset-pick.js'
import { t } from './copy.js'

/** The most samples the shortcut button shows as small cards. */
export const PEEK_CARDS = 3
const GAP = 8
const EDGE = 8
const CLOSE_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...kids.filter((kid) => kid != null))
  return node
}

export function placePopover(pop, anchor, align = 'center') {
  const at = anchor.getBoundingClientRect()
  const box = pop.getBoundingClientRect()
  const below = at.bottom + GAP
  const top =
    below + box.height <= innerHeight - EDGE || at.top - GAP - box.height < EDGE
      ? below
      : at.top - GAP - box.height
  const wanted =
    align === 'start' ? at.left : at.left + at.width / 2 - box.width / 2
  const left = Math.min(
    Math.max(EDGE, wanted),
    innerWidth - EDGE - box.width
  )
  pop.style.left = `${Math.round(left)}px`
  pop.style.top = `${Math.round(Math.max(EDGE, top))}px`
}

export function popoverFor(button, pop, { align = 'center', onOpen } = {}) {
  pop.setAttribute('popover', 'auto')
  button.popoverTargetElement = pop
  button.setAttribute('aria-expanded', 'false')
  pop.addEventListener('beforetoggle', (e) => {
    if (e.newState === 'open') pop.removeAttribute('data-placed')
  })
  pop.addEventListener('toggle', (e) => {
    const open = e.newState === 'open'
    button.setAttribute('aria-expanded', String(open))
    if (!open) return
    placePopover(pop, button, align)
    pop.setAttribute('data-placed', '')
    onOpen?.()
  })
  if (!pop.isConnected) document.body.append(pop)
  return pop
}

function cardMedia(sample) {
  if (sample.thumb) {
    const img = el('img', { src: sample.thumb, alt: '', decoding: 'async' })
    img.addEventListener('error', () => img.replaceWith(cardMedia({ ...sample, thumb: undefined })), { once: true })
    return img
  }
  if (sample.kind === 'video') {
    const video = el('video', {
      src: `${sample.src}#t=0.5`,
      muted: true,
      playsinline: true,
      preload: 'metadata',
      'aria-hidden': 'true'
    })
    video.muted = true
    return video
  }
  return el('img', { src: sample.src, alt: '' })
}

function stop(e) {
  e.preventDefault()
  e.stopPropagation()
}

function doorLabel(samples, recent) {
  if (!samples.length) return t('recentTitle', {}, 'Recent')
  return recent ? t('examplesAndRecent', {}, 'Examples and recent') : t('examples', {}, 'Examples')
}

function examplePicks(samples, onPick, shut) {
  return samples.map((sample) => {
    const pick = el(
      'button',
      { type: 'button', class: 'try-pick', 'data-track': 'example' },
      cardMedia(sample),
      el('span', {}, sample.label)
    )
    pick.addEventListener('click', () => {
      shut()
      onPick(sample)
    })
    return pick
  })
}

function recentPicks(recent, shut) {
  const row = recentRow(recent)
  const panel = el('div', { class: 'try-recent' }, row)
  panel.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('.recent-pick')) shut()
    },
    true
  )
  return panel
}

let tabIds = 0

function tabbed(tabs) {
  const list = el('div', { class: 'tabs try-tabs', role: 'tablist' })
  const show = (shown, focus = false) => {
    for (const tab of tabs) {
      const on = tab === shown
      tab.button.setAttribute('aria-selected', String(on))
      tab.button.tabIndex = on ? 0 : -1
      tab.button.classList.toggle('on', on)
      tab.panel.hidden = !on
    }
    if (focus) shown.button.focus()
  }
  for (const tab of tabs) {
    const id = `try-tab-${++tabIds}`
    tab.button = el('button', { type: 'button', role: 'tab', id, 'aria-controls': `${id}-panel` }, tab.name)
    Object.assign(tab.panel, { id: `${id}-panel` })
    tab.panel.setAttribute('role', 'tabpanel')
    tab.panel.setAttribute('aria-labelledby', id)
    tab.button.addEventListener('click', () => show(tab))
    tab.button.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      show(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length], true)
    })
    list.append(tab.button)
  }
  show(tabs[0])
  return list
}

function openPicker({ samples, onPick, recent, withRecent }) {
  if (!samples.length && !withRecent) return
  const close = el('button', { type: 'button', class: 'try-close', 'aria-label': t('howClose', {}, 'Close') })
  close.innerHTML = CLOSE_ICON
  const shut = () => {
    if (dialog.open) dialog.close()
    dialog.remove()
  }
  const tabs = [
    withRecent && { name: t('recentTitle', {}, 'Recent'), panel: recentPicks(recent, shut) },
    samples.length > 0 && { name: t('examples', {}, 'Examples'), panel: el('div', { class: 'try-grid' }, ...examplePicks(samples, onPick, shut)) }
  ].filter(Boolean)
  const title = doorLabel(samples, withRecent)
  const head = tabs.length > 1 ? tabbed(tabs) : el('h2', {}, title)
  const dialog = el(
    'dialog',
    { class: 'try-dialog', 'aria-label': title },
    el('div', { class: 'try-head' }, head, close),
    el('div', { class: 'try-body' }, ...tabs.map((tab) => tab.panel))
  )
  close.addEventListener('click', shut)
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom
    if (!inside) shut()
  })
  dialog.addEventListener('close', shut, { once: true })
  document.body.append(dialog)
  dialog.showModal()
}

/**
 * The one shortcut of an empty drop zone: a small button that shows the first samples as tilted cards and opens a
 * window with the app's examples and, in Comfy Desktop, a Recent tab of results Desktop has for where the run goes
 * (`recent` takes the options of `recentRow`). Recent comes first when it lists anything. Null when there is nothing
 * to offer; without samples the button stays hidden while Desktop lists no recent result for where the run goes.
 */
export function tryExamples({ samples = [], onPick, recent = null }) {
  if (!samples.length && !(recent && recentAvailable())) return { door: null }
  const label = el('span', {}, doorLabel(samples, false))
  const door = el(
    'button',
    { type: 'button', class: 'try-door', 'aria-haspopup': 'dialog', hidden: !samples.length },
    samples.length
      ? el('span', { class: 'try-peek', 'aria-hidden': 'true' }, ...samples.slice(0, PEEK_CARDS).map((sample) => el('span', { class: 'try-face' }, cardMedia(sample))))
      : null,
    label
  )
  let withRecent = false
  door.addEventListener('click', (e) => {
    stop(e)
    if (!document.querySelector('dialog.try-dialog[open]')) openPicker({ samples, onPick, recent, withRecent })
  })
  if (recent)
    watchRecent(door, recent, (has) => {
      withRecent = has
      label.textContent = doorLabel(samples, has)
      door.hidden = !samples.length && !has
    })
  return { door }
}
