import { t } from './copy.js'

/** How many downloads in a row a finished run's result gets before the page ends the run. */
export const FETCH_TRIES = 3

/** Why a finished run ended without its result on the page, and where the result still is. */
export const fetchFailed = (where) =>
  t(where === 'local' ? 'localFetchFailed' : 'fetchFailed')

/** The body of `res` as a Blob, calling `onProgress(done, total)` as it arrives; `kind` is its type when `res` names none. */
export async function readBlob(
  res,
  onProgress,
  kind = 'application/octet-stream'
) {
  const total = Number(res.headers.get('content-length')) || 0
  const type = res.headers.get('content-type') ?? kind
  if (!res.body || !onProgress) return await res.blob()
  const reader = res.body.getReader()
  const parts = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    got += value.length
    onProgress(got, total)
  }
  return new Blob(parts, { type })
}

async function signedLink(res) {
  if (!/json/.test(res.headers.get('content-type') ?? '')) return null
  const body = await res
    .clone()
    .json()
    .catch(() => null)
  return typeof body?.url === 'string' ? body.url : null
}

/**
 * Comfy Cloud output `f` as a Blob, for a page outside Comfy Desktop. `web(path)` asks Cloud's
 * API with the page's sign-in. Cloud hands back a signed link, which the browser downloads straight
 * from storage with no sign-in headers; when Cloud answers with the file itself, that answer is read.
 * An error answer, a 404 included, throws.
 * `kind` is the file's type when neither answer names one.
 */
export async function cloudOutput(web, f, onProgress, kind) {
  const q = new URLSearchParams({
    filename: f.filename,
    subfolder: f.subfolder ?? '',
    type: f.type ?? 'output'
  })
  const res = await web(`/view?${q}&redirect=false`)
  if (!res.ok) throw new Error(t('answered', { status: res.status }))
  const url = await signedLink(res)
  if (!url) return readBlob(res, onProgress, kind)
  const file = await fetch(url, { credentials: 'omit' })
  if (!file.ok) throw new Error(t('answered', { status: file.status }))
  return readBlob(file, onProgress, kind)
}
