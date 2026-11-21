/** The page's message for `key`, formatted with `values` by the site's translations, or `english` (the key when not given) when the site copy has none, as when it failed to load. */
export function t(key, values = {}, english = key) {
  const format = window.comfyAppsCopy
  const line = typeof format === 'function' ? format(key, values) : key
  return line === key ? english : line
}

const within = (root, selector) => [
  ...(root.matches?.(selector) ? [root] : []),
  ...root.querySelectorAll(selector)
]

/**
 * Puts the page's messages into `root` and the elements under it that name one, so a button passed as `root` fills
 * its own label. `data-copy` replaces the element's first text, so a label keeps its Optional tag;
 * `data-copy-placeholder` and `data-copy-title` replace that attribute, and the title also replaces an `aria-label`.
 * The page's own English stays until the site's copy has come.
 */
export function fillCopy(root = document) {
  const found = (key) => {
    const text = t(key)
    return text === key ? null : text
  }
  for (const n of within(root, '[data-copy]')) {
    const text = found(n.dataset.copy)
    const at = [...n.childNodes].find((c) => c.nodeType === Node.TEXT_NODE && c.nodeValue.trim())
    if (text && at) at.nodeValue = text
  }
  for (const n of within(root, '[data-copy-placeholder]')) {
    const text = found(n.dataset.copyPlaceholder)
    if (text) n.placeholder = text
  }
  for (const n of within(root, '[data-copy-title]')) {
    const text = found(n.dataset.copyTitle)
    if (!text) continue
    n.title = text
    if (n.hasAttribute('aria-label')) n.setAttribute('aria-label', text)
  }
  for (const n of within(root, '[data-copy-label]')) {
    const text = found(n.dataset.copyLabel)
    if (text) n.setAttribute('aria-label', text)
  }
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
