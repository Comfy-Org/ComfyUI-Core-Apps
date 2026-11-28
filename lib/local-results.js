const KINDS = ['image', 'video']
const LIMIT = 48
const SLACK_MS = 60_000
const LISTED = /\.(?:png|jpe?g|webp|gif|avif|bmp|tiff?|mp4|m4v|webm|mov|mkv|avi)$/i

function desktopAssets() {
  const bridge = globalThis.comfyDesktopAssets
  return typeof bridge?.recent === 'function' && typeof bridge?.read === 'function' ? bridge : null
}

const appOf = (subfolder = '') => {
  const [top, app] = subfolder.split(/[\\/]/)
  return top === 'apps' && app ? app : null
}

const listed = (file) =>
  typeof file?.filename === 'string' && LISTED.test(file.filename) && appOf(file.subfolder) !== null

/** What a This computer run keeps of a result file in place of its bytes: its name and subfolder in ComfyUI's output folder, and its size. Null without both. */
export const localFile = (file, blob) =>
  file && blob ? { filename: file.filename, subfolder: file.subfolder ?? '', size: blob.size } : null

const keyOf = (file) => JSON.stringify([file.subfolder ?? '', file.filename, file.size])
const kept = (file) => listed(file) && Number.isFinite(file.size)

const fits = (ref, file, take) =>
  ref?.where === 'local' &&
  ref.app === appOf(file.subfolder) &&
  ref.name === file.filename &&
  ref.size === file.size &&
  !(ref.createdAt > (take.finished ?? Date.now()) + SLACK_MS)

/**
 * The results of an app page's This computer runs, kept as files in ComfyUI's output folder instead of copies in the
 * page. Each slot names a take's result field (`blob`) and the field with its file (`file`, or a function that finds
 * it in the take), both lists when `many`;
 * a run still draws without an `optional` slot whose file is gone. A slot with `list` names a list of results, each
 * with its own `blob` and `file`; an item whose file is gone comes back without its bytes.
 *
 * `stored(take)` is the copy to save: inside a Comfy Desktop that finds app results on disk, a This computer run drops
 * the bytes of each slot whose every file Desktop lists, and keeps them otherwise, as for an EXR or a sound. `fill(takes)`
 * gives the takes back with those bytes read again from the files, found among Desktop's newest app results by app,
 * name and size, and leaves out a run whose file is gone or was written again after the run ended; it changes nothing
 * saved. Only the newest call counts: an earlier call still reading, as for the account before a switch, gives back
 * what the newest call gives, and the bytes held in the page are only those of the newest call's takes.
 * `forget()` lets go of every held result when the owner changes; a call still reading then gives back no takes.
 * `thumb(take)` is Desktop's small picture of a filled run's first file, or null.
 */
export function localResults(slots) {
  let held = new Map()
  let turn = 0
  let latest = null
  const thumbs = new WeakMap()
  const pairs = (take, slot) => {
    if (slot.list) return (take[slot.list] ?? []).map((item) => [item?.[slot.file], item?.[slot.blob]])
    const file = typeof slot.file === 'function' ? slot.file(take) : take[slot.file]
    const files = slot.many ? (file ?? []) : [file]
    const blobs = slot.many ? (take[slot.blob] ?? []) : [take[slot.blob]]
    return files.map((file, i) => [file, blobs[i]])
  }
  const emptied = (take, slot) =>
    slot.list
      ? pairs(take, slot).some(([file, blob]) => blob == null && kept(file))
      : take[slot.blob] == null && pairs(take, slot).some(([file]) => kept(file))
  const wanted = (take) => take.where === 'local' && slots.some((slot) => emptied(take, slot))
  const keysOf = (takes) =>
    new Set(
      takes.flatMap((take) =>
        take.where === 'local'
          ? slots.flatMap((slot) =>
              pairs(take, slot)
                .map(([file]) => file)
                .filter(kept)
                .map(keyOf)
            )
          : []
      )
    )

  function stored(take) {
    const copy = { ...take }
    if (take.where !== 'local' || !desktopAssets()) return copy
    for (const slot of slots) {
      const both = pairs(take, slot)
      if (slot.list) {
        copy[slot.list] = (take[slot.list] ?? []).map((item, i) => {
          const [file, blob] = both[i]
          if (!kept(file) || !(blob instanceof Blob)) return item
          held.set(keyOf(file), blob)
          const rest = { ...item }
          delete rest[slot.blob]
          return rest
        })
        continue
      }
      if (!both.length || !both.every(([file, blob]) => kept(file) && blob instanceof Blob)) continue
      for (const [file, blob] of both) held.set(keyOf(file), blob)
      delete copy[slot.blob]
    }
    return copy
  }

  async function readFile(bridge, refs, file, take, pass) {
    const ref = refs.find((r) => fits(r, file, take))
    if (!ref) return null
    const key = keyOf(file)
    if (!pass.cache.has(key)) {
      const blob = held.get(key) ?? (await bytesOf(bridge, ref, pass))
      if (!blob) return null
      pass.cache.set(key, blob)
    }
    return { blob: pass.cache.get(key), thumb: ref.thumb ?? null }
  }

  async function bytesOf(bridge, ref, pass) {
    if (pass.turn !== turn) return null
    const got = await Promise.resolve()
      .then(() => bridge.read(ref.ref))
      .catch(() => null)
    return got?.bytes ? new Blob([got.bytes], { type: got.mime ?? '' }) : null
  }

  async function found(bridge, refs, take, pass) {
    const copy = { ...take }
    let thumb = null
    for (const slot of slots) {
      if (!emptied(take, slot)) continue
      if (slot.list) {
        const items = take[slot.list]
        const got = await Promise.all(
          pairs(take, slot).map(([file, blob]) =>
            blob == null && kept(file) ? readFile(bridge, refs, file, take, pass) : null
          )
        )
        copy[slot.list] = items.map((item, i) => (got[i] ? { ...item, [slot.blob]: got[i].blob } : item))
        continue
      }
      const got = await Promise.all(
        pairs(take, slot).map(([file]) => (kept(file) ? readFile(bridge, refs, file, take, pass) : null))
      )
      if (got.some((one) => !one)) {
        if (slot.optional) continue
        return null
      }
      copy[slot.blob] = slot.many ? got.map((one) => one.blob) : got[0].blob
      thumb ??= got[0].thumb
    }
    if (thumb) thumbs.set(copy, thumb)
    return copy
  }

  function keep(takes, pass) {
    if (pass.turn !== turn) return
    const next = new Map()
    for (const key of keysOf(takes)) {
      const blob = pass.cache.get(key) ?? held.get(key)
      if (blob) next.set(key, blob)
    }
    held = next
  }

  async function fillNow(takes, pass) {
    if (!takes.some(wanted)) {
      keep(takes, pass)
      return takes
    }
    const bridge = desktopAssets()
    const refs = bridge
      ? await Promise.resolve()
          .then(() => bridge.recent({ kinds: KINDS, where: 'local', limit: LIMIT }))
          .catch(() => [])
      : []
    const list = Array.isArray(refs) ? refs : []
    const filled = await Promise.all(takes.map((take) => (wanted(take) ? found(bridge, list, take, pass) : take)))
    keep(takes, pass)
    return filled.filter(Boolean)
  }

  async function fill(takes) {
    turn += 1
    let work = fillNow(takes, { turn, cache: new Map() })
    latest = work
    let out = await work
    while (work !== latest) {
      work = latest
      out = await work
    }
    return out
  }

  function forget() {
    turn += 1
    held = new Map()
    latest = Promise.resolve([])
  }

  return { stored, fill, forget, thumb: (take) => thumbs.get(take) ?? null }
}
