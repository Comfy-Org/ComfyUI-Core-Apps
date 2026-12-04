import { t } from './copy.js'
import { inQueue } from './local-queue.js'
import { memoryCause } from './memory-cause.js'

const HISTORY_TRIES = 3
const LOST_RUN_WAIT_MS = 3000
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const CANCELLED = { cause: 'cancelled' }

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
    const stopped = st.messages?.some((m) => m[0] === 'execution_interrupted')
    return {
      state: 'failed',
      error: readable(msg?.exception_message) || failed,
      ...(stopped ? CANCELLED : memoryCause(msg ?? {}))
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
        t(rec.status === 'cancelled' ? 'runCancelled' : 'runFailed'),
      ...(rec.status === 'cancelled' ? CANCELLED : {})
    }
  return { state: 'waiting' }
}

/**
 * Where a This computer run stands, from ComfyUI's history and then its queue, in the shape of `cloudRunState`, with
 * the `cause` of a run that ran out of memory. A run that is in neither, as after ComfyUI restarts, ends as failed.
 * When its ComfyUI does not answer, it first gives a Comfy Desktop that says why a run was lost the time to say it.
 */
export async function localRunState(local, id, wait = pause) {
  try {
    return await readLocalRun(local, id)
  } catch (err) {
    if (err.off && window.comfyDesktopLocal?.machine) await wait(LOST_RUN_WAIT_MS)
    throw err
  }
}

async function readLocalRun(local, id) {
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
 * ComfyUI it runs on (keeping it unfinished), mark it 'closed' because the page closed before it was sent, or
 * mark it 'lost' because the ComfyUI it was sent to has stopped, which drops every run it had.
 * A This computer run keeps the ComfyUI it was sent to as `place`. `at.place` is the ComfyUI the page is connected
 * to and `at.stopped` a Comfy Desktop build the page found stopped. Only a run sent to that build is lost: Comfy
 * Desktop finds a run's own build by its id, so a run sent to another build is watched, while a run sent to another
 * ComfyUI address waits until the page connects there again. A run saved before runs kept their `place` is also
 * watched when a build is found stopped, so Comfy Desktop finds it by its id or it ends as failed.
 * @param {{ place?: string, stopped?: string }} [at]
 */
export function reopenAs(take, localReady, at = {}) {
  if (!take.runId) return 'closed'
  if (take.where !== 'local') return 'watch'
  const own = take.place ?? ''
  const desktop = own.startsWith('desktop:')
  if (own && own === at.stopped) return 'lost'
  if ((desktop || !own) && at.stopped) return 'watch'
  if (!localReady) return 'connect'
  return own && at.place && own !== at.place && !desktop
    ? 'connect'
    : 'watch'
}
