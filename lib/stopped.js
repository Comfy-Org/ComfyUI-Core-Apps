import { t } from './copy.js'
import { icon } from './icons.js'

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'class') node.className = value
    else node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...kids.flat().filter((kid) => kid != null && kid !== false))
  return node
}

function shown(node) {
  return node?.checkVisibility?.({ visibilityProperty: true }) ?? !!node
}

function focusWhereTheRunShows(runsShowIn) {
  const go = document.getElementById('go')
  if (shown(go)) return go.focus()
  const place = runsShowIn ?? document.querySelector('.cs-stage')
  if (!place) return
  place.tabIndex = -1
  place.focus()
}

function runAgainFrom(again, runsShowIn) {
  return () => {
    focusWhereTheRunShows(runsShowIn)
    again()
  }
}

/** The stage's card for a run the person stopped: a quiet stop icon, "You stopped this run", and Run again when `again` is given. Run again moves focus first, because the card goes away once the new run starts: to the page's Run button, or, when Run is hidden in the closed inputs sheet on a phone, to `runsShowIn`, the part of the page where the new run shows (the stage by default). Takes the place of a failed run's card, which reads as an error. */
export function stoppedCard({ again, runsShowIn } = {}) {
  return el(
    'div',
    { class: 'fail stopped' },
    el('span', { class: 'stopped-icon' }, icon('circleStop', 24)),
    el('p', {}, t('stageYouStopped')),
    again ? el('button', { type: 'button', class: 'ds-button', 'data-size': 'sm', onclick: runAgainFrom(again, runsShowIn) }, t('stageRunAgain')) : null
  )
}
