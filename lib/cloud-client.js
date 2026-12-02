import * as check from './cloud-check.js'
import * as credits from './credits.js'
import { webAuth } from './hub-session.js'
import { failStep } from './track.js'

/** Sends `init` to Comfy Cloud's `/api` `path` with the sign-in `auth`, and nothing else: no error handling and no check before a run. Only for asks that must not set off the refusal handling, such as the billing capabilities. */
export const cloudFetch = (auth, path, init = {}) =>
  fetch(`${auth.cloud}/api${path}`, {
    ...init,
    credentials: 'omit',
    headers: { ...(init.headers ?? {}), ...auth.headers }
  })

const said = (words, ...args) =>
  typeof words === 'function' ? words(...args) : words

function answerOf(x) {
  const text = x.responseText ?? ''
  return {
    status: x.status,
    ok: x.status >= 200 && x.status < 300,
    text: async () => text,
    json: async () => JSON.parse(text)
  }
}

function sendWithProgress(auth, form, onProgress) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest()
    x.open('POST', `${auth.cloud}/api/upload/image`)
    for (const [k, v] of Object.entries(auth.headers)) x.setRequestHeader(k, v)
    x.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(e.loaded, e.total)
    x.onload = () => ok(answerOf(x))
    x.onerror = () => no(new Error('upload stopped'))
    x.send(form)
  })
}

/**
 * One app's way to Comfy Cloud: `request(path, init, scope)` for any `/api` path, `submit(init, scope)` for
 * `POST /api/prompt`, and `upload(blob, name, onProgress)`, which gives the name Cloud keeps the file under and
 * reports how far it got through `onProgress(sent, total)` when given. Set `uploadName(file)` to use the
 * subfolder from Cloud's upload response when constructing a workflow input. Each carries the sign-in from `auth`.
 * Cloud's refusals become errors in the app's words: `signInFirst`, `signInAgain` (401, 403), `tooBig` (413),
 * `busy` (429), `failed(status, body)` for any other error but a 404, and `refusal()` for a 402; with no
 * `failed`, an error answer comes back as it is. An upload uses `uploadTooBig`, `uploadFailed`,
 * `uploadStopped` and `noName` where given. A word is text or a function giving it. `moved()` is the error
 * for a `scope` that is no longer the account signed in; `answered` marks every error as Cloud's answer.
 * Before an upload or a run, a saved "can't run" from `cloud-check.js` is asked again, and a refusal that
 * stands throws the error a 402 would.
 */
export function cloudClient({
  auth = webAuth,
  signInFirst,
  signInAgain,
  tooBig,
  busy,
  failed,
  uploadTooBig = tooBig,
  uploadFailed = failed,
  uploadStopped,
  uploadName = (file) => file.name,
  noName,
  moved,
  answered = false
} = {}) {
  const mark = (err) => (answered ? Object.assign(err, { answered }) : err)
  const make = (words) => (words instanceof Error ? words : mark(new Error(words)))

  async function account(scope) {
    const now = await auth()
    if (now.kind === 'none')
      throw failStep(make(said(signInFirst)), 'sign_in')
    if (moved && scope && JSON.stringify(now.scope) !== JSON.stringify(scope))
      throw moved()
    return now
  }

  async function mustRun() {
    if (typeof check.blockBeforeRun !== 'function') return
    if (typeof credits.refusalFor !== 'function') return
    const block = await check.blockBeforeRun().catch(() => null)
    if (block) throw failStep(mark(credits.refusalFor(block)), 402)
  }

  async function read(res, words) {
    const { status } = res
    if (status === 401 || status === 403)
      throw failStep(make(said(signInAgain)), 'sign_in')
    if (status === 402) throw failStep(mark(await credits.refusal(res)), 402)
    if (status === 413 && words.tooBig)
      throw failStep(make(said(words.tooBig)), 413)
    if (status === 429 && busy)
      throw failStep(Object.assign(make(said(busy)), { busy: true }), 429)
    if (!res.ok && (status !== 404 || words.notFound) && words.failed)
      throw failStep(
        make(words.failed(status, await res.text().catch(() => ''))),
        status
      )
    return res
  }

  async function request(path, init = {}, scope) {
    const now = await account(scope)
    const opts = typeof init === 'function' ? init(now) : init
    return read(await cloudFetch(now, path, opts), { tooBig, failed })
  }

  async function submit(init, scope) {
    const now = await account(scope)
    await mustRun()
    const opts = typeof init === 'function' ? init(now) : init
    return read(await cloudFetch(now, '/prompt', opts), { tooBig, failed })
  }

  async function upload(blob, name, onProgress) {
    const now = await account()
    await mustRun()
    const form = new FormData()
    form.append('image', blob, name.replace(/[^A-Za-z0-9._-]/g, '_'))
    form.append('overwrite', 'true')
    let res
    try {
      res = onProgress
        ? await sendWithProgress(now, form, onProgress)
        : await cloudFetch(now, '/upload/image', { method: 'POST', body: form })
    } catch (err) {
      if (uploadStopped === undefined) throw err
      throw make(said(uploadStopped))
    }
    await read(res, { tooBig: uploadTooBig, failed: uploadFailed, notFound: true })
    if (noName === undefined) return uploadName(await res.json())
    const got = await res.json().catch(() => null)
    if (!got?.name) throw make(said(noName))
    return uploadName(got)
  }

  return { request, submit, upload }
}
