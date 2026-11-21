const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

export const DIVIDER_AT_REST = 25
export const SWEEP_MS = 9000
export const SWEEP_FROM = 15
export const SWEEP_TO = 85

const clamp = (pct) => Math.min(100, Math.max(0, pct))

/** Where the divider sits, in percent of the box, `ms` into its slow sweep: it eases from `SWEEP_FROM` to `SWEEP_TO` and back. */
export function sweepAt(ms) {
  const turn = (1 - Math.cos((2 * Math.PI * ms) / SWEEP_MS)) / 2
  return SWEEP_FROM + (SWEEP_TO - SWEEP_FROM) * turn
}

/** The time into the sweep at which the divider passes `pct` moving right, so a sweep can pick up where a person left the divider. */
export function sweepTimeOf(pct) {
  const share = (Math.min(SWEEP_TO, Math.max(SWEEP_FROM, pct)) - SWEEP_FROM) / (SWEEP_TO - SWEEP_FROM)
  return (Math.acos(1 - 2 * share) / (2 * Math.PI)) * SWEEP_MS
}

const running = new Map()
let frame = 0
const tick = (now) => {
  for (const [box, draw] of running) box.isConnected ? draw(now) : running.delete(box)
  frame = running.size ? requestAnimationFrame(tick) : 0
}
const run = (box, draw) => {
  running.set(box, draw)
  if (!frame) frame = requestAnimationFrame(tick)
}

const boxes = new WeakMap()
const onScreen = new IntersectionObserver(
  (seen) => {
    for (const e of seen) boxes.get(e.target)?.seen(e.isIntersecting)
  },
  { rootMargin: '100px' }
)

/**
 * Makes `box` a before and after slider whose divider is its `--x` property. While no one is pointing at it, the
 * divider sweeps slowly across the box and back, only while the box is on screen; it never moves when reduced motion
 * is preferred. A mouse over the box moves the divider to the pointer, a finger drags it, and the arrow keys move it
 * when the box has keyboard focus. When the person leaves, the sweep picks up from where they left the divider.
 */
export function followPointer(box, label) {
  let at = reducedMotion.matches ? DIVIDER_AT_REST : sweepAt(Math.random() * SWEEP_MS)
  let onPage = false
  let pointing = false
  let keyed = false
  let since = 0
  const draw = (pct) => { at = clamp(pct); box.style.setProperty('--x', `${at.toFixed(2)}%`) }
  const set = (pct) => { draw(pct); box.setAttribute('aria-valuenow', String(Math.round(at))) }
  const track = (e) => { const r = box.getBoundingClientRect(); set((100 * (e.clientX - r.left)) / r.width) }
  const update = () => {
    if (onPage && !pointing && !keyed && !reducedMotion.matches) {
      if (running.has(box)) return
      since = performance.now() - sweepTimeOf(at)
      run(box, (now) => draw(sweepAt(now - since)))
    } else {
      running.delete(box)
      set(at)
    }
  }
  set(at)
  boxes.set(box, { seen: (on) => { onPage = on; update() } })
  onScreen.observe(box)
  reducedMotion.addEventListener?.('change', update)
  Object.assign(box, { tabIndex: 0 })
  for (const [name, value] of [['role', 'slider'], ['aria-label', label], ['aria-valuemin', '0'], ['aria-valuemax', '100']]) box.setAttribute(name, value)
  box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { pointing = true; update() } })
  box.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || box.hasPointerCapture(e.pointerId)) track(e) })
  box.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { box.setPointerCapture(e.pointerId); pointing = true; update() } })
  box.addEventListener('lostpointercapture', () => { pointing = false; update() })
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { pointing = false; update() } })
  box.addEventListener('focus', () => { keyed = box.matches(':focus-visible'); update() })
  box.addEventListener('blur', () => { keyed = false; update() })
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    keyed = true
    update()
    set(at + (e.key === 'ArrowLeft' ? -5 : 5))
  })
}
