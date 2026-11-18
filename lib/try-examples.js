import { t } from './copy.js'

/** The most sample cards a drop zone's fan shows. Try examples still lists every sample. */
export const FAN_CARDS = 4
const GAP = 8
const EDGE = 8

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

function angles(count) {
  if (count < 2) return [-4]
  return Array.from({ length: count }, (_, i) => -10 + (21 * i) / (count - 1))
}

function cardMedia(sample) {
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

const CLOSE_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'

let dialogs = 0

function examplesDialog(samples, onPick) {
  const titleId = `try-title-${++dialogs}`
  const close = el('button', {
    type: 'button',
    class: 'try-close',
    'aria-label': t('howClose')
  })
  close.innerHTML = CLOSE_ICON
  const picks = samples.map((sample, i) => {
    const pick = el(
      'button',
      {
        type: 'button',
        class: 'try-pick',
        'data-track': 'example',
        autofocus: i === 0,
        'aria-label': t('useExample', { name: sample.label })
      },
      cardMedia(sample),
      el('span', { 'aria-hidden': 'true' }, sample.label)
    )
    pick.addEventListener('click', () => {
      dialog.close()
      onPick(sample)
    })
    return pick
  })
  const dialog = el(
    'dialog',
    { class: 'try-dialog', 'aria-labelledby': titleId },
    el(
      'div',
      { class: 'try-head' },
      el('h2', { id: titleId }, t('examplesTitle')),
      close
    ),
    el('div', { class: 'try-grid' }, ...picks)
  )
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close()
  })
  document.body.append(dialog)
  return dialog
}

export function tryExamples({ samples, onPick }) {
  const open = (e) => {
    e.preventDefault()
    e.stopPropagation()
    const dialog = examplesDialog(samples, onPick)
    dialog.addEventListener(
      'close',
      () => {
        dialog.remove()
        if (button.isConnected) button.focus()
      },
      { once: true }
    )
    dialog.showModal()
  }
  const shown = samples.slice(0, FAN_CARDS)
  const angle = angles(shown.length)
  const middle = (shown.length - 1) / 2
  const cards = shown.map((sample, i) =>
    el(
      'span',
      {
        class: 'try-card',
        title: t('tryExamples'),
        style: `--r: ${angle[i].toFixed(1)}deg; --y: ${(Math.abs(i - middle) * 3).toFixed(1)}px`
      },
      cardMedia(sample)
    )
  )
  const fan = el('span', { class: 'try-fan', 'aria-hidden': 'true' }, ...cards)
  for (const card of cards) card.addEventListener('click', open)
  const button = el('button', { type: 'button', class: 'try-btn', 'aria-haspopup': 'dialog' }, t('tryExamples'))
  button.addEventListener('click', open)
  return { fan, button }
}
