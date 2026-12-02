import { png } from './canvas.js'

// The filmstrip displays each version in a 72 × 54 CSS pixel button.
function previewSize({ width, height }) {
  const scale = Math.min(1, 160 / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export function thumbnailFromBitmap(bitmap) {
  const canvas = Object.assign(document.createElement('canvas'), previewSize(bitmap))
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return png(canvas)
}

export function mountFilmstrip(strip, idb, signal) {
  const entries = new WeakMap()
  const visible = new Set()
  let running = false

  async function preview(entry) {
    if (entry.thumbnail) return entry.thumbnail
    const key = 'riff:thumbnail:' + entry.id
    const cached = await idb.get('files', key)
    if (cached) return cached
    signal.throwIfAborted()
    const { width, height } = previewSize(entry)
    const bitmap = await createImageBitmap(entry.blob, { resizeWidth: width, resizeHeight: height, resizeQuality: 'medium' })
    try {
      const blob = await thumbnailFromBitmap(bitmap)
      signal.throwIfAborted()
      // A full cache must not prevent the user from seeing or selecting this version.
      await idb.put('files', key, blob).catch(() => {})
      return blob
    } finally {
      bitmap.close()
    }
  }

  async function loadVisible() {
    if (running) return
    running = true
    try {
      // Older projects only have originals. Decode one visible version at a time.
      for (const image of visible) {
        visible.delete(image)
        const entry = entries.get(image)
        observer.unobserve(image)
        try {
          const blob = await preview(entry)
          if (signal.aborted) return
          entry.thumbnailUrl = URL.createObjectURL(blob)
          image.src = entry.thumbnailUrl
        } catch {
          if (signal.aborted) return
          image.src = entry.url
        }
      }
    } finally {
      running = false
    }
  }

  const observer = new IntersectionObserver((changes) => {
    for (const { target, isIntersecting } of changes.reverse()) {
      if (isIntersecting) visible.add(target)
      else visible.delete(target)
    }
    loadVisible()
  }, { root: strip })
  signal.addEventListener('abort', () => {
    observer.disconnect()
    visible.clear()
  }, { once: true })

  return (image, entry) => {
    entries.set(image, entry)
    image.decoding = 'async'
    observer.observe(image)
  }
}
