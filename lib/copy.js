/** The page's message for `key`, formatted with `values` by the site's translations. */
export function t(key, values = {}) {
  const format = window.comfyAppsCopy
  return typeof format === 'function' ? format(key, values) : key
}
