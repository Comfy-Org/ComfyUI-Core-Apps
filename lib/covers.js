const isCover = (c) =>
  typeof c?.cover === 'string' && c.cover !== '' && typeof c.still === 'string'

const coversOf = (app) =>
  Array.isArray(app?.covers) ? app.covers.filter(isCover) : []

/** A card picture for `app`: a random entry of its `covers` as `{ cover, still }`, or its own `cover` and `still` when it lists none. */
export function pickCover(app, random = Math.random) {
  const covers = coversOf(app)
  if (!covers.length) return { cover: app?.cover, still: app?.still }
  const at = Math.min(covers.length - 1, Math.floor(random() * covers.length))
  return { cover: covers[at].cover, still: covers[at].still }
}

/** A picker that keeps each app's pick for this page load, and picks again only once the app no longer lists it. */
export function coverPicker(random = Math.random) {
  const picks = new Map()
  return (app) => {
    const kept = picks.get(app.id)
    const listed = coversOf(app).some((c) => c.cover === kept?.cover)
    if (kept && (listed || kept.cover === app.cover)) return kept
    const pick = pickCover(app, random)
    picks.set(app.id, pick)
    return pick
  }
}
