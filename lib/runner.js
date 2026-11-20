import { t } from './copy.js'
import { refusal } from './credits.js'
import { goSignIn, webAuth } from './hub-session.js'
import { idb } from './idb.js'
import { appPrompt, deskRun, failStep, reportRunFailures } from './track.js'

const KINDS = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
  video: ['mp4', 'webm', 'mov'],
  audio: ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'opus'],
  '3d': ['glb', 'gltf', 'obj', 'fbx', 'ply'],
  text: ['txt', 'json', 'md', 'csv']
}
export function refused(nodeErrors) {
  const bad = Object.entries(nodeErrors ?? {})
  if (!bad.length) return
  const [node, e] = bad[0]
  const why =
    e?.errors?.[0]?.details || e?.errors?.[0]?.message || t('refusedWhy')
  throw failStep(
    answer(
      t('refused', { node, type: e?.class_type ?? t('unknownType'), why })
    ),
    'rejected'
  )
}

const answer = (message) => Object.assign(new Error(message), { answered: true })
const moved = () =>
  failStep(Object.assign(answer(t('signInFirst')), { moved: true }), 'sign_in')

export function kindOf(filename) {
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  return Object.keys(KINDS).find((k) => KINDS[k].includes(ext)) ?? 'file'
}

/** A run's outputs in the page's shape, from the { files, text } both runners read. */
export function toOutputs({ files = [], text = {} }) {
  const outputs = files.map((f) => ({
    kind: kindOf(f.filename),
    node: f.node,
    name: f.filename,
    subfolder: f.subfolder ?? '',
    type: f.type ?? 'output',
    ref: `${f.subfolder ? `${f.subfolder}/` : ''}${f.filename} [${f.type === 'temp' ? 'temp' : 'output'}]`
  }))
  for (const [node, list] of Object.entries(text))
    for (const t of list) outputs.push({ kind: 'text', node, text: t })
  return outputs
}

function collect(outputs) {
  const files = []
  const text = {}
  for (const [node, out] of Object.entries(outputs ?? {})) {
    for (const [key, list] of Object.entries(out ?? {})) {
      if (!Array.isArray(list)) continue
      if (key === 'text') {
        const t = list.filter((x) => typeof x === 'string')
        if (t.length) text[node] = t
        continue
      }
      for (const f of list) {
        if (
          f &&
          typeof f.filename === 'string' &&
          (f.type === 'output' || f.type === 'temp')
        )
          files.push({ ...f, node })
      }
    }
  }
  return { files, text }
}

function readable(text) {
  if (!text) return undefined
  return (text.match(/"message":\s*"((?:[^"\\]|\\.)*)"/)?.[1] ?? text).trim()
}

const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`
}
const extOf = (type, name = '') =>
  name.split('.').pop() ||
  {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'audio/mpeg': 'mp3'
  }[type] ||
  'bin'

const DESKTOP_REFUSALS = [
  /^That is not a workflow\./,
  /^Sign in to Comfy/,
  /^Comfy Cloud answered 4\d\d\b/,
  /^Comfy Cloud is busy/,
  /^Comfy Cloud would not run node /,
  /^Comfy Cloud did not start the run\./
]
const desktopRefused = (text) => DESKTOP_REFUSALS.some((r) => r.test(text))
const HISTORY_TRIES = 3

function desktopRunner(bridge) {
  const info = bridge.getInfo?.() ?? { bridge: 0, calls: Object.keys(bridge) }
  const clean =
    (fn, refusal = () => false) =>
    async (...a) => {
      try {
        return await fn(...a)
      } catch (err) {
        const text = String(err?.message ?? err).replace(
          /^Error invoking remote method '[^']+': (Error: )?/,
          ''
        )
        const out = new Error(text, { cause: err })
        if (err?.answered || refusal(text)) out.answered = true
        if (err?.busy || /^Comfy Cloud is busy/.test(text)) out.busy = true
        throw out
      }
    }
  return {
    revealLabel: t('showInFinder'),
    savedWhere: t('savedToFolder'),
    uploadCap: 50_000_000,
    authState: clean(async () => {
      const a = await bridge.getAuthState()
      return { signedIn: !!a.signedIn, who: a.email }
    }),
    signIn: clean(async () => {
      const a = await bridge.signIn()
      return { signedIn: !!a.signedIn, who: a.email }
    }),
    signInHint: t('finishSignIn'),
    run: clean(
      (workflow, _scope, opts) => deskRun(bridge, workflow, opts),
      desktopRefused
    ),
    getRun: clean(async (runId) => {
      const r = await bridge.getRun(runId)
      return {
        state: r.state,
        error: r.error,
        outputs:
          r.state === 'done'
            ? toOutputs({ files: r.outputs, text: r.text })
            : []
      }
    }),
    getOutput: clean(async (out, save) => {
      const file = {
        filename: out.name,
        subfolder: out.subfolder ?? '',
        type: out.type ?? 'output'
      }
      const got = await bridge.getOutput(
        file,
        save ?? { app: 'scratch', label: 'output' }
      )
      return { bytes: got.bytes, type: got.type, saved: got.path }
    }),
    upload: clean((bytes, name) => bridge.uploadFile(bytes, name)),
    saveResult: clean(async (bytes, app, label, ext) => ({
      saved: (await bridge.saveFile(bytes, app, label, ext)).path
    })),
    readSaved: clean((saved) => bridge.readSaved(saved)),
    reveal: clean((saved) => bridge.showInFolder(saved)),
    describe: (saved) =>
      t('savedTo', { path: saved.split('/').slice(-3).join('/') }),
    scope: async () => ['desktop'],
    forget: () => {},
    keepIndex: clean((app, obj) =>
      bridge.saveVersions(app, new TextEncoder().encode(JSON.stringify(obj)))
    ),
    readIndex: clean(async (app) => {
      const bytes = await bridge.readVersions(app)
      return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null
    }),
    changeIndex: clean(async (app, change) => {
      const bytes = await bridge.readVersions(app)
      const next = change(
        bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null
      )
      await bridge.saveVersions(
        app,
        new TextEncoder().encode(JSON.stringify(next))
      )
      return next
    }),
    nodePrice: async (node) =>
      info.calls.includes('getNodePrice')
        ? bridge.getNodePrice(node).catch(() => null)
        : null,
    lacks: (calls) => calls.filter((c) => !info.calls.includes(c)),
    keepInAccount: async () => false,
    accountResults: async () => [],
    accountFile: async () => null
  }
}

function webRunner() {
  let badges = null
  const files = new Map()
  const signedIn = async () => (await webAuth()).kind !== 'none'
  async function cloud(path, init = {}, scope) {
    const auth = await webAuth()
    if (auth.kind === 'none')
      throw failStep(answer(t('signInFirst')), 'sign_in')
    if (scope && JSON.stringify(auth.scope) !== JSON.stringify(scope))
      throw moved()
    const opts = typeof init === 'function' ? init(auth) : init
    const res = await fetch(`${auth.cloud}/api${path}`, {
      ...opts,
      credentials: 'omit',
      headers: { ...(opts.headers ?? {}), ...auth.headers }
    })
    if (res.status === 401 || res.status === 403)
      throw failStep(answer(t('signInAgain')), 'sign_in')
    if (res.status === 402)
      throw failStep(
        Object.assign(await refusal(res), { answered: true }),
        402
      )
    if (res.status === 413) throw failStep(answer(t('tooBig')), 413)
    if (res.status === 429)
      throw failStep(Object.assign(answer(t('busy')), { busy: true }), 429)
    return res
  }
  async function failure(res) {
    const body = await res.text().catch(() => '')
    const message =
      body && !body.startsWith('<')
        ? t('answeredWith', { status: res.status, body: body.slice(0, 300) })
        : t('answered', { status: res.status })
    return failStep(
      res.status < 500 ? answer(message) : new Error(message),
      res.status
    )
  }
  async function fromHistory(runId, scope) {
    let res
    try {
      res = await cloud(`/history_v2/${runId}`, {}, scope)
    } catch (err) {
      if (err.busy) return { state: 'waiting', outputs: [] }
      throw err
    }
    if (res.status === 404) return null
    if (!res.ok) throw await failure(res)
    const entry = (await res.json())[runId]
    if (!entry) return { state: 'waiting', outputs: [] }
    const st = entry.status ?? {}
    if (st.status_str === 'error') {
      const msg = st.messages?.find((m) => m[0] === 'execution_error')?.[1]
      return {
        state: 'failed',
        error: readable(msg?.exception_message) ?? t('runFailed'),
        outputs: []
      }
    }
    if (!st.completed) return { state: 'waiting', outputs: [] }
    return { state: 'done', outputs: toOutputs(collect(entry.outputs)) }
  }
  const key = (scope, name) => {
    if (!scope) throw answer(t('signInFirst'))
    return [...scope, name]
  }

  const state = async () => {
    const auth = await webAuth()
    return auth.kind === 'none'
      ? { signedIn: false }
      : { signedIn: true, who: t('yourAccount') }
  }
  const download = (bytes, type, name) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([bytes], { type }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  async function keep(bytes, type, app, label, ext, scope) {
    const saved = `web:${app}/${stamp()} ${label}.${ext}#${Math.random().toString(36).slice(2, 8)}`
    await idb.put('files', key(scope, saved), { bytes, type })
    return saved
  }
  const readFile = (saved, scope) =>
    scope ? idb.get('files', key(scope, saved)) : Promise.resolve(null)

  return {
    revealLabel: t('download'),
    savedWhere: t('keptInBrowser'),
    uploadCap: 20_000_000,
    authState: () => state(),
    signIn: async () => {
      const auth = await webAuth()
      if (auth.kind === 'none' && auth.canSignIn) await goSignIn()
      return state()
    },
    signInHint: t('signInWithComfy'),
    async run(workflow, scope, opts) {
      const res = await cloud('/prompt', appPrompt(workflow, opts), scope)
      if (!res.ok) throw await failure(res)
      const body = await res.json()
      refused(body.node_errors)
      if (!body.prompt_id) throw answer(t('notStarted'))
      return { runId: body.prompt_id }
    },
    async getRun(runId, scope) {
      const run = await fromHistory(runId, scope)
      if (run) return run
      const j = await cloud(`/jobs/${runId}`, {}, scope)
      const gone = { state: 'failed', error: t('resultsGone'), outputs: [] }
      if (j.status === 404) return gone
      if (!j.ok) return { state: 'waiting', outputs: [] }
      const rec = await j.json()
      if (rec.status === 'completed') {
        if (!rec.outputs_count) return { state: 'done', outputs: [] }
        for (let tries = 0; tries < HISTORY_TRIES; tries++) {
          if (tries) await new Promise((r) => setTimeout(r, 1000))
          const again = await fromHistory(runId, scope)
          if (again) return again
        }
        return gone
      }
      if (rec.status === 'failed' || rec.status === 'cancelled') {
        return {
          state: 'failed',
          error:
            readable(rec.execution_error?.exception_message) ??
            t(rec.status === 'cancelled' ? 'runCancelled' : 'runFailed'),
          outputs: []
        }
      }
      return { state: 'waiting', outputs: [] }
    },
    async getOutput(out, save, scope) {
      const q = new URLSearchParams({
        filename: out.name,
        subfolder: out.subfolder ?? '',
        type: out.type ?? 'output'
      })
      const res = await cloud(`/view?${q}`)
      if (!res.ok) throw await failure(res)
      const bytes = new Uint8Array(await res.arrayBuffer())
      const type = res.headers.get('content-type') ?? 'application/octet-stream'
      const saved = save
        ? await keep(
            bytes,
            type,
            save.app,
            save.label,
            extOf(type, out.name),
            scope
          )
        : undefined
      return { bytes, type, saved }
    },
    async upload(bytes, name) {
      if (bytes.byteLength > 20_000_000)
        throw answer(t('underCap', { mb: 20 }))
      const form = new FormData()
      form.append(
        'image',
        new Blob([bytes]),
        name.replace(/[^A-Za-z0-9._-]/g, '_')
      )
      form.append('overwrite', 'true')
      const res = await cloud('/upload/image', { method: 'POST', body: form })
      if (!res.ok) throw await failure(res)
      return { name: (await res.json()).name }
    },
    async saveResult(bytes, app, label, ext, scope) {
      const type =
        {
          json: 'application/json',
          txt: 'text/plain',
          mp4: 'video/mp4',
          png: 'image/png'
        }[ext] ?? 'application/octet-stream'
      return { saved: await keep(bytes, type, app, label, ext, scope) }
    },
    async readSaved(saved, scope) {
      const f = await readFile(saved, scope)
      if (!f) throw new Error(t('noLongerHere'))
      return f.bytes
    },
    async reveal(saved, scope) {
      const f = await readFile(saved, scope)
      if (f)
        download(
          f.bytes,
          f.type,
          saved.replace(/^web:[^/]+\//, '').replace(/#\w+$/, '')
        )
    },
    describe: (saved) =>
      t('inBrowser', {
        name: saved.replace(/^web:/, '').replace(/#\w+$/, '')
      }),
    scope: async () => (await webAuth()).scope ?? null,
    forget() {
      for (const url of files.values())
        url.then((u) => u && URL.revokeObjectURL(u)).catch(() => {})
      files.clear()
    },
    keepIndex: async (app, obj, scope) =>
      idb.put('versions', key(scope, app), obj),
    readIndex: async (app, scope) =>
      scope ? idb.get('versions', key(scope, app)) : null,
    changeIndex: async (app, change, scope) =>
      idb.update('versions', key(scope, app), change),
    async nodePrice(node) {
      if (!(await signedIn())) return null
      badges ??= cloud('/object_info')
        .then(
          async (res) =>
            new Map(
              Object.entries(await res.json())
                .filter(([, n]) => n?.price_badge)
                .map(([k, n]) => [k, n.price_badge])
            )
        )
        .catch(() => {
          badges = null
          return new Map()
        })
      return (await badges).get(node) ?? null
    },
    lacks: () => [],
    async keepInAccount(runId, app) {
      if (!(await signedIn())) return false
      const res = await cloud(`/jobs/${runId}/assets?limit=50`)
      if (!res.ok) return false
      const body = await res.json()
      const assets = Array.isArray(body) ? body : (body.assets ?? [])
      for (const a of assets) {
        await cloud(`/assets/${a.id}/tags`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tags: [`app:${app}`] })
        }).catch(() => null)
      }
      return assets.length > 0
    },
    async accountResults(app, limit = 48) {
      if (!(await signedIn())) return []
      const q = new URLSearchParams({
        tags_all: `app:${app}`,
        limit: String(limit),
        sort: 'created_at',
        order: 'desc'
      })
      const res = await cloud(`/assets?${q}`).catch(() => null)
      if (!res?.ok) return []
      return (await res.json()).assets ?? []
    },
    async accountFile(asset) {
      if (!files.has(asset.id)) {
        files.set(
          asset.id,
          cloud(`/assets/${asset.id}/content`).then(async (res) => {
            if (!res.ok) throw await failure(res)
            return URL.createObjectURL(await res.blob())
          })
        )
      }
      return files.get(asset.id).catch(() => {
        files.delete(asset.id)
        return null
      })
    }
  }
}

export function pickRunner() {
  const bridge = window.comfyDesktopApps
  return reportRunFailures(
    bridge ? desktopRunner(bridge) : webRunner(),
    'cloud'
  )
}
