/** The page's message for `key`, formatted with `values` by the site's translations, or `english` (the key when not given) when the site copy has none, as when it failed to load. */
export function t(key, values = {}, english = key) {
  const format = window.comfyAppsCopy
  const line = typeof format === 'function' ? format(key, values) : key
  return line === key ? english : line
}

const drawn = new Map()
let listening = false

/** Runs `draw` now and keeps it as the drawing for `slot`, running it again when the site's copy arrives late (`comfyappscopy`), so words drawn before then do not stay as bare keys. */
export function drawWords(slot, draw) {
  if (!listening) {
    listening = true
    window.addEventListener('comfyappscopy', () => {
      for (const again of drawn.values()) again()
    })
  }
  drawn.set(slot, draw)
  draw()
}

/** Stops drawing `slot` again when the site's copy arrives, so a drawing that is gone keeps nothing it holds alive. */
export function dropWords(slot) {
  drawn.delete(slot)
}
