import { cloudClient } from '../lib/cloud-client.js'
import { cloudOutput } from '../lib/cloud-output.js'
import { copyReady, goSignIn, inDesktop, signInToRun, webAuth, webSignedIn } from '../lib/hub-session.js'
import { openLive } from '../lib/live.js'
import { cloudRunState } from '../lib/run-state.js'
import { cloudPrompt, failStep } from '../lib/track.js'
import { installedFilename } from './workflows.js'

const streams = new Map()

function validationDetail(result) {
  const details = Object.values(result?.node_errors ?? {}).flatMap((node) =>
    (node.errors ?? []).map((error) => error.details || error.message),
  )
  return details.filter(Boolean).join(' · ') || result?.error?.message
}

function cloudFailure(status, body) {
  const fallback = 'Comfy Cloud returned ' + status + '. ' + body.slice(0, 450)
  if (status !== 400) return fallback
  let result
  try {
    result = JSON.parse(body)
  } catch {
    return fallback
  }
  const detail = result?.node_errors && validationDetail(result)
  return detail ? 'Comfy Cloud rejected the workflow. ' + detail.slice(0, 450) : fallback
}

export class CloudSignInCancelled extends Error {
  constructor() {
    super('Cloud run cancelled. Sign-in was skipped.')
  }
}

async function whileActive(signal, work) {
  if (!signal) return work()
  signal.throwIfAborted()
  const stopped = Promise.withResolvers()
  const stop = () => stopped.reject(signal.reason)
  signal.addEventListener('abort', stop, { once: true })
  try {
    return await Promise.race([work(), stopped.promise])
  } finally {
    signal.removeEventListener('abort', stop)
  }
}

async function signInForRun(signal) {
  if (!inDesktop()) return goSignIn()
  // Closing the external browser can leave Desktop's OAuth request waiting for a callback.
  const returned = Promise.withResolvers()
  const events = new AbortController()
  const unsubscribe = window.comfyDesktopAuth.onChanged?.((state) => {
    if (state?.status === 'signed_out') returned.resolve(false)
  })
  let left = false
  window.addEventListener('blur', () => { left = true }, { signal: events.signal })
  window.addEventListener('focus', () => {
    if (!left) return
    left = false
    webSignedIn().then((who) => {
      if (who === 'none') returned.resolve(false)
    }, returned.reject)
  }, { signal: events.signal })
  try {
    const result = await whileActive(signal, () => Promise.race([goSignIn(), returned.promise]))
    return result !== false && result?.status !== 'signed_out'
  } catch (error) {
    signal?.throwIfAborted()
    if (error?.name === 'AbortError' || error?.reason === 'cancelled' || /\baccess_denied\b/i.test(error?.message)) return false
    throw error
  } finally {
    events.abort()
    unsubscribe?.()
  }
}

// Concurrent jobs in one workspace share a socket and submit with its client ID.
function watchRuns(account, listener) {
  let stream = streams.get(account)
  if (!stream) {
    const listeners = new Set()
    const socket = openLive(async () => {
      const auth = await webAuth()
      return auth.kind === 'account' && JSON.stringify(auth.scope) === account
        ? { cloud: auth.cloud, token: auth.headers.Authorization.slice(7) }
        : null
    }, (id, event) => {
      for (const receive of listeners) receive(id, event)
    })
    stream = { socket, listeners }
    streams.set(account, stream)
  }
  stream.listeners.add(listener)
  return {
    clientId: stream.socket.clientId,
    close() {
      stream.listeners.delete(listener)
      if (!stream.listeners.size) {
        stream.socket.close()
        streams.delete(account)
      }
    },
  }
}

export async function cloudConnection(status, signal) {
  let auth = await whileActive(signal, webAuth)
  if (auth.kind !== 'account' && status && auth.canSignIn) {
    await whileActive(signal, copyReady)
    const signIn = {
      signIn: () => signInForRun(signal),
      signedIn: async () => Array.isArray(await whileActive(signal, webSignedIn)),
    }
    const completed = await signInToRun(signIn, status, { propagateError: true })
    if (!completed) throw new CloudSignInCancelled()
    auth = await whileActive(signal, webAuth)
  }
  const signInFirst = 'Sign in to Comfy Cloud to use this destination.'
  if (auth.kind !== 'account' || !auth.scope) throw failStep(new Error(signInFirst), 'sign_in')
  const account = JSON.stringify(auth.scope)
  const api = cloudClient({
    async auth() {
      const current = await webAuth()
      if (current.kind === 'account' && JSON.stringify(current.scope) !== account)
        throw new Error('The Comfy Cloud account changed. Switch back to access this run.')
      return current
    },
    signInFirst,
    signInAgain: 'Comfy Cloud could not authorize this request. Check your sign-in and workspace.',
    busy: 'Comfy Cloud is busy. Try this run again shortly.',
    tooBig: 'This input is too large for Comfy Cloud.',
    failed: cloudFailure,
    noName: 'Comfy Cloud did not return a filename for the uploaded image.',
    uploadName: (file) => [file.subfolder, file.name].filter(Boolean).join('/'),
  })
  const { request } = api
  const json = async (path, init) => {
    const res = await request(path, init)
    if (!res.ok) throw new Error('Comfy Cloud could not find ' + path + '.')
    return res.json()
  }
  let definitions
  return {
    cloud: true,
    request,
    json,
    upload: api.upload,
    async nodeInfo(name) {
      definitions ??= json('/object_info?include_user_models=true', { signal })
      const all = await definitions
      return all[name]
    },
    async files(folder, choices, filename) {
      const names = new Set(choices)
      const known = () => filename && installedFilename([...names], [filename])
      if (known()) return [...names]
      const index = await request('/experiment/models/' + folder, { signal })
      if (index.ok) {
        for (const file of await index.json()) names.add(file.name)
        if (known()) return [...names]
      }

      // Some public weights and workspace uploads are listed only in the asset library.
      const query = new URLSearchParams({
        include_tags: 'models,' + folder,
        exclude_tags: 'missing',
        include_public: 'true',
        include_total: 'false',
        limit: '500',
      })
      const folderPrefix = 'models/' + folder + '/'
      const seenCursors = new Set()
      for (;;) {
        const response = await request('/assets?' + query, { signal })
        if (response.status === 404) break
        const page = await response.json()
        for (const asset of page.assets) {
          const relativePath = asset.file_path?.startsWith(folderPrefix) ? asset.file_path.slice(folderPrefix.length) : undefined
          const path = [asset.loader_path, relativePath, asset.user_metadata?.filename, asset.metadata?.filename, asset.name]
            .find((value) => typeof value === 'string' && value.length > 0)
          if (path) names.add(path)
        }
        if (known() || !page.has_more) break
        const cursor = page.next_cursor
        if (!cursor || seenCursors.has(cursor)) throw new Error('Comfy Cloud returned an incomplete model list. Try again.')
        seenCursors.add(cursor)
        query.set('after', cursor)
      }
      return [...names]
    },
    image: (file) => cloudOutput(request, file),
    watch: (listener) => watchRuns(account, listener),
    async run(graph, clientId) {
      const response = await api.submit(cloudPrompt(graph, clientId))
      if (!response.ok) throw failStep(new Error('Comfy Cloud could not start this workflow.'), response.status)
      const result = await response.json()
      if (!result.prompt_id) {
        const detail = validationDetail(result) || JSON.stringify(result.node_errors ?? result.error ?? '')
        throw failStep(new Error('Comfy Cloud rejected this workflow. ' + detail), 'rejected')
      }
      return result.prompt_id
    },
    async result(id, status) {
      const job = await request('/jobs/' + id)
      if (job.ok) {
        const summary = await job.json()
        if (['pending', 'in_progress'].includes(summary.status)) {
          status(summary.status === 'pending' ? 'Queued on Comfy Cloud…' : 'Running on Comfy Cloud…')
          return null
        }
      }
      const run = await cloudRunState(request, id)
      if (run.state === 'failed') throw Object.assign(new Error(run.error), { cancelled: run.cause === 'cancelled' })
      return run.state === 'done' ? run.outputs : null
    },
    async cancel(id) {
      const res = await request('/jobs/' + id + '/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      if (!res.ok) throw new Error('Comfy Cloud could not cancel this job.')
    },
  }
}
