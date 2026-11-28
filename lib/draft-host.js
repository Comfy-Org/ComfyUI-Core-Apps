const PREVIEW_HOST = /^comfy-website-preview-pr-([1-9][0-9]{0,6})\.vercel\.app$/
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

export function previewPr(place) {
  if (place.protocol !== 'https:' || place.port !== '') return null
  return PREVIEW_HOST.exec(place.hostname)?.[1] ?? null
}

export const localHost = (place) => LOCAL_HOSTS.has(place.hostname)

export const draftHost = (place) =>
  previewPr(place) !== null || localHost(place)
