import { t } from './copy.js'
import { inQueue } from './local-queue.js'

const HISTORY_TRIES = 3
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const readable = (text) =>
  (
    text?.match(/"message":\s*"((?:[^"\\]|\\.)*)"/)?.[1] ??
    text ??
    ''
  ).trim()

function fromEntry(entry, failed) {
  const st = entry.status ?? {}
  if (st.status_str === 'error') {
    const msg = st.messages?.find((m) => m[0] === 'execution_error')?.[1]
    return {
      state: 'failed',
      error: readable(msg?.exception_message) || failed
    }
  }
  if (!st.completed) return { state: 'waiting' }
  return { state: 'done', outputs: entry.outputs ?? {} }
}

/**
 * Where a Comfy Cloud run stands, from its history and then its job: `{ state: 'waiting' }`,
 * `{ state: 'failed', error }`, or `{ state: 'done', outputs }` with the history's outputs.
 * A run Cloud no longer has, or whose finished results never reach its history, ends as failed.
 * `web(path)` answers with Cloud's response, a 404 included.
 */
export async function cloudRunState(web, id, wait = pause) {
  const history = async () => {
    const res = await web(`/history_v2/${id}`)
    if (res.status === 404) return null
    const entry = (await res.json())?.[id]
    return entry ? fromEntry(entry, t('runFailed')) : null
  }
  const first = await history()
  if (first) return first
  const job = await web(`/jobs/${id}`)
  const gone = { state: 'failed', error: t('resultsGone') }
  if (job.status === 404) return gone
  if (!job.ok) return { state: 'waiting' }
  const rec = await job.json()
  if (rec.status === 'completed') {
    if (!rec.outputs_count) return { state: 'done', outputs: {} }
    for (let tries = 0; tries < HISTORY_TRIES; tries++) {
      if (tries) await wait(1000)
      const again = await history()
      if (again) return again
    }
    return gone
  }
  if (rec.status === 'failed' || rec.status === 'cancelled')
    return {
      state: 'failed',
      error:
        readable(rec.execution_error?.exception_message) ||
        t(rec.status === 'cancelled' ? 'runCancelled' : 'runFailed')
    }
  return { state: 'waiting' }
}

/**
 * Where a This computer run stands, from ComfyUI's history and then its queue, in the shape of `cloudRunState`.
 * A run that is in neither, as after ComfyUI restarts, ends as failed.
 */
export async function localRunState(local, id) {
  const history = async () =>
    (await (await local(`/history/${id}`)).json())?.[id] ?? null
  const entry = await history()
  if (entry) return fromEntry(entry, t('localRunFailed'))
  if ((await inQueue(local, id)) !== false) return { state: 'waiting' }
  const late = await history()
  if (late) return fromEntry(late, t('localRunFailed'))
  return { state: 'failed', error: t('localRunGone') }
}

/** Why a This computer run ended when ComfyUI stopped answering for it a few times in a row, as after Comfy Desktop restarts. */
export const localRunLost = () => t('localRunGone')

/**
 * What a page does with a saved unfinished run when it draws it again: 'watch' it, wait to 'connect' to the
 * ComfyUI it runs on (keeping it unfinished), or mark it 'closed' because the page closed before it was sent.
 */
export function reopenAs(take, localReady) {
  if (!take.runId) return 'closed'
  if (take.where === 'local' && !localReady) return 'connect'
  return 'watch'
}
