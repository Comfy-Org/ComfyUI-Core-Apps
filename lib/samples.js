import { pageApp } from './track.js'

const EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov'
}

const text = (v) => (typeof v === 'string' ? v : '')

const isSample = (s) =>
  typeof s?.title === 'string' &&
  typeof s.src === 'string' &&
  Array.isArray(s.files) &&
  typeof s.values === 'object' &&
  s.values !== null

/** This page's samples from the content catalog, each `{ title, kind, src, files, values }`; an empty list when the catalog has none. */
export async function appSamples() {
  const app = await pageApp()
  return Array.isArray(app?.samples) ? app.samples.filter(isSample) : []
}

const named = (f) => typeof f?.field === 'string' && f.field !== ''

/** The catalog's picks for the page field `field` as `{ src, label, kind }`, every file of every sample that fills it, or `committed` when none does. A file fills `field` when its field is `field` or one of its items, such as `refs[0]`, or when it has no field and is of `kind`. */
export async function samplesFor(field, committed, kind) {
  const fills = (f) =>
    named(f) ? f.field === field || f.field.startsWith(`${field}[`) : Boolean(kind) && f?.kind === kind
  const picks = (await appSamples()).flatMap((sample) =>
    sample.files
      .filter((f) => fills(f) && typeof f.src === 'string')
      .map((file, i) => ({ src: file.src, label: i ? `${sample.title} ${i + 1}` : sample.title, kind: text(file.kind) }))
  )
  return picks.length ? picks : committed
}

/** A catalog sample's values with `field` as the list of every file that fills it: a file whose field is `field[n]` at place n, then one whose field is `field` and each file with no field and of `kind`, in order, in the places left. */
export function sampleValues(sample, field, kind) {
  const placed = []
  const rest = []
  for (const f of sample.files) {
    if (typeof f?.src !== 'string') continue
    if (!named(f)) {
      if (f.kind === kind) rest.push(f.src)
      continue
    }
    const [name, at, ...more] = f.field.match(/[^.[\]]+/g) ?? []
    if (name !== field || more.length || (at !== undefined && !/^\d+$/.test(at))) continue
    if (at !== undefined && placed[Number(at)] === undefined) placed[Number(at)] = f.src
    else rest.push(f.src)
  }
  const list = Array.from(placed, (src) => src ?? rest.shift()).filter((src) => src !== undefined)
  return { ...sample.values, [field]: [...list, ...rest] }
}

/** Reads a sample's file as `[blob, name]`. A catalog address has no file name, so the name comes from `label` and the file's type. */
export async function sampleFile({ src, label = '' }) {
  const blob = await (await fetch(src)).blob()
  const last = src.split('/').pop() ?? ''
  if (/\.\w+$/.test(last)) return [blob, last]
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'sample'
  const ext = EXTENSIONS[blob.type]
  return [blob, ext ? `${base}.${ext}` : base]
}
