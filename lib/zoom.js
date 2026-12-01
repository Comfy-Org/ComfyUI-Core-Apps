const MAX_SCALE = 6
const CLICK_SCALE = 2.5
const MOVE_SLOP = 4
const CONTROLS = 'button, a, input, select, textarea, label'
const PRESSED = 'button, a, .ds-segmented, .ds-check-label, .ds-checkbox, .ds-select, .ds-slider, .ds-input, .ds-textarea'

const zoomTarget = (shot) =>
  shot.querySelector('video')
    ? null
    : shot.querySelector(':scope > .cmp, :scope > img')

const comparing = (shot) =>
  !!shot.querySelector('[data-view="compare"], input[type="range"], .follow')

const zoomed = new WeakMap()
const mark = (node, name, on) => {
  if (node.classList.contains(name) !== on) node.classList.toggle(name, on)
}

export function zoomable(shot) {
  const target = zoomTarget(shot)
  if (!target) return
  const known = zoomed.get(shot)
  if (known) return known()
  const view = { scale: 1, x: 0, y: 0 }
  const draw = () => {
    mark(shot, 'zoomable', true)
    mark(target, 'zoom-target', true)
    const w = target.offsetWidth
    const h = target.offsetHeight
    view.x = Math.min(0, Math.max(w - w * view.scale, view.x))
    view.y = Math.min(0, Math.max(h - h * view.scale, view.y))
    target.style.transform =
      view.scale > 1
        ? `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
        : ''
    mark(shot, 'zoomed', view.scale > 1)
  }
  zoomed.set(shot, draw)
  new ResizeObserver(draw).observe(target)
  draw()
  const zoomAt = (scale, px, py) => {
    const next = Math.min(MAX_SCALE, Math.max(1, scale))
    view.x = px - ((px - view.x) / view.scale) * next
    view.y = py - ((py - view.y) / view.scale) * next
    view.scale = next
    draw()
  }
  const pointIn = (e) => {
    const box = shot.getBoundingClientRect()
    return [
      e.clientX - box.left - target.offsetLeft,
      e.clientY - box.top - target.offsetTop
    ]
  }
  shot.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoomAt(view.scale * Math.exp(-e.deltaY * 0.0025), ...pointIn(e))
    },
    { passive: false }
  )
  shot.addEventListener('dragstart', (e) => e.preventDefault())
  let drag = null
  let moved = false
  shot.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || e.target.closest(CONTROLS)) return
      moved = false
      drag = { x: e.clientX, y: e.clientY, fromX: view.x, fromY: view.y }
      if (view.scale <= 1) return
      e.stopPropagation()
      shot.setPointerCapture(e.pointerId)
    },
    true
  )
  shot.addEventListener('pointermove', (e) => {
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (Math.hypot(dx, dy) > MOVE_SLOP) moved = true
    if (view.scale <= 1) return
    shot.classList.add('panning')
    view.x = drag.fromX + dx
    view.y = drag.fromY + dy
    draw()
  })
  const stop = () => {
    drag = null
    shot.classList.remove('panning')
  }
  shot.addEventListener('pointerup', stop)
  shot.addEventListener('pointercancel', stop)
  shot.addEventListener(
    'click',
    (e) => {
      if (e.target.closest(PRESSED)) return
      e.stopPropagation()
      if (view.scale <= 1 && comparing(shot)) return
      if (!moved) zoomAt(view.scale > 1 ? 1 : CLICK_SCALE, ...pointIn(e))
    },
    true
  )
}

const history = document.getElementById('history')
const zoomShown = () => {
  for (const shot of history.querySelectorAll('.cs-view .card .shot'))
    zoomable(shot)
}
if (history) {
  new MutationObserver(zoomShown).observe(history, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  })
  zoomShown()
}
