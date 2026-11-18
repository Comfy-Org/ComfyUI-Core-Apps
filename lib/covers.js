export const COVER_HOLD_MS = 5000
export const COVER_FADE_MS = 700

const isCover = (c) =>
  typeof c?.cover === 'string' && c.cover !== '' && typeof c.still === 'string'

/** Every cover `app` can show, as `{ cover, still }`: its `covers`, or its own `cover` and `still` when it lists none. */
export function coversOf(app) {
  const listed = Array.isArray(app?.covers) ? app.covers.filter(isCover) : []
  const covers = []
  for (const c of listed)
    if (!covers.some((kept) => kept.cover === c.cover))
      covers.push({ cover: c.cover, still: c.still })
  if (covers.length) return covers
  return app?.cover ? [{ cover: app.cover, still: app.still }] : []
}

/** A card picture for `app`: a random entry of its covers as `{ cover, still }`. */
export function pickCover(app, random = Math.random) {
  const covers = coversOf(app)
  const at = Math.min(covers.length - 1, Math.floor(random() * covers.length))
  return covers[at] ?? { cover: app?.cover, still: app?.still }
}

/** A picker that keeps each app's pick for this page load, and picks again only once the app no longer lists it. */
export function coverPicker(random = Math.random) {
  const picks = new Map()
  return (app) => {
    const kept = picks.get(app.id)
    if (kept && coversOf(app).some((c) => c.cover === kept.cover)) return kept
    const pick = pickCover(app, random)
    picks.set(app.id, pick)
    return pick
  }
}

/** `items` in a random order that does not start with `notFirst`. */
export function shuffle(items, random = Math.random, notFirst) {
  const order = [...items]
  for (let at = order.length - 1; at > 0; at--) {
    const swap = Math.min(at, Math.floor(random() * (at + 1)))
    ;[order[at], order[swap]] = [order[swap], order[at]]
  }
  if (order.length > 1 && order[0] === notFirst) order.push(order.shift())
  return order
}

/**
 * Plays `app`'s covers in `box`, one after another, in an order drawn again every pass.
 * Each holds for about one loop while the next loads behind it, then the next fades in.
 * It waits while `box` is off screen or the page is hidden, and with `still` shows one still.
 * Returns a function that stops it.
 */
export function playCovers(
  box,
  app,
  {
    still = false,
    random = Math.random,
    holdMs = COVER_HOLD_MS,
    fadeMs = COVER_FADE_MS
  } = {}
) {
  let covers = coversOf(app)
  let deck = []
  let shown = null
  let next = null
  let timer = 0
  let due = false
  let first = true
  let onScreen = true
  let stopped = false

  const playing = () =>
    !stopped && onScreen && document.visibilityState !== 'hidden'

  function draw() {
    for (let tries = 0; tries < 2; tries++) {
      while (deck.length) {
        const c = deck.shift()
        if (covers.includes(c) && c !== shown?.cover) return c
      }
      deck = shuffle(covers, random, shown?.cover)
    }
    return null
  }

  function layer(cover) {
    if (!cover) return null
    const img = document.createElement('img')
    const made = { cover, img, loaded: false }
    img.alt = ''
    img.decoding = 'async'
    img.draggable = false
    img.addEventListener('load', () => loaded(made))
    img.addEventListener('error', () => failed(made))
    img.src = still ? cover.still || cover.cover : cover.cover
    box.append(img)
    return made
  }

  function under(made) {
    if (!still && made?.cover.still && !made.loaded)
      box.style.backgroundImage = `url("${made.cover.still}")`
  }

  function loaded(made) {
    made.loaded = true
    if (made === shown) {
      made.img.classList.add('on', 'ahead')
      box.style.backgroundImage = ''
      hold()
    } else if (made === next) advance()
  }

  function failed(made) {
    covers = covers.filter((c) => c !== made.cover)
    made.img.remove()
    if (made === shown) {
      clearTimeout(timer)
      due = false
      shown = next ?? layer(draw())
      under(shown)
      next = still || covers.length < 2 ? null : layer(draw())
      if (shown?.loaded) loaded(shown)
    } else if (made === next) next = layer(draw())
  }

  function hold() {
    clearTimeout(timer)
    if (!playing() || due || !shown?.loaded || !next) return
    const wait = first ? holdMs * (0.5 + random()) : holdMs
    timer = setTimeout(() => {
      if (!box.isConnected) return stop()
      first = false
      due = true
      advance()
    }, wait)
  }

  function advance() {
    if (!due || !playing() || !next?.loaded) return
    due = false
    const was = shown
    shown = next
    shown.img.classList.add('on', 'ahead')
    was.img.classList.remove('ahead')
    setTimeout(() => was.img.remove(), fadeMs)
    next = layer(draw())
    hold()
  }

  const watcher =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((seen) => {
          onScreen = seen.some((e) => e.isIntersecting)
          resume()
        })
      : null

  function resume() {
    if (!playing()) return clearTimeout(timer)
    if (due) advance()
    else hold()
  }

  function stop() {
    stopped = true
    clearTimeout(timer)
    watcher?.disconnect()
    document.removeEventListener('visibilitychange', resume)
  }

  shown = layer(draw())
  under(shown)
  if (still || covers.length < 2) return stop
  next = layer(draw())
  watcher?.observe(box)
  document.addEventListener('visibilitychange', resume)
  return stop
}
