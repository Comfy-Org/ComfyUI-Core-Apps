import { t } from './copy.js'

/** "Comfy Cloud" or "This computer" for a run's `where`, else null. */
export function whereText(take) {
  if (take?.where === 'cloud') return t('whereCloud')
  if (take?.where === 'local') return t('whereLocal')
  return null
}

/** A span with `whereText(take)`, or null. */
export function whereLabel(take, className = '') {
  const text = whereText(take)
  if (!text) return null
  const n = document.createElement('span')
  if (className) n.className = className
  n.textContent = text
  return n
}
