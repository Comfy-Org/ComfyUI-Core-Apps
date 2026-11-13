import { t } from './copy.js'

const TEXT = 3

/** Comfy Cloud's run updates over its socket, passed to `onEvent(runId, event)`. */
export function openLive(connect, onEvent) {
  const clientId = crypto.randomUUID()
  let ws = null
  let closed = false
  let wait = 1000

  function read(data) {
    if (typeof data !== 'string') {
      if (data.byteLength < 8) return
      const view = new DataView(data)
      if (view.getUint32(0) !== TEXT) return
      const size = view.getUint32(4)
      const bytes = new Uint8Array(data)
      const decode = new TextDecoder()
      onEvent(null, {
        kind: 'text',
        node: decode.decode(bytes.subarray(8, 8 + size)),
        text: decode.decode(bytes.subarray(8 + size))
      })
      return
    }
    try {
      readMessage(JSON.parse(data), onEvent)
    } catch {}
  }

  async function start() {
    const where = await connect().catch(() => null)
    if (closed || !where?.token) return
    const url = new URL('/ws', where.cloud)
    url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
    url.searchParams.set('clientId', clientId)
    url.searchParams.set('token', where.token)
    ws = new WebSocket(url)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => {
      wait = 1000
    }
    ws.onmessage = (m) => read(m.data)
    ws.onclose = () => {
      if (closed) return
      setTimeout(start, wait)
      wait = Math.min(wait * 2, 30_000)
    }
  }

  void start()
  return {
    clientId,
    close() {
      closed = true
      ws?.close()
    }
  }
}

/** One ComfyUI socket message as a run update for `onEvent(runId, event)`. */
export function readMessage(msg, onEvent) {
  const d = msg.data ?? {}
  const id = d.prompt_id
  switch (msg.type) {
    case 'notification':
      if (d.id) onEvent(d.id, { kind: 'note', text: d.value })
      break
    case 'execution_start':
      onEvent(id, { kind: 'start', at: d.timestamp })
      break
    case 'executing':
      onEvent(id, { kind: 'node', node: d.node ?? null })
      break
    case 'progress':
      onEvent(id, {
        kind: 'progress',
        node: d.node,
        value: d.value,
        max: d.max
      })
      break
    case 'progress_state':
      for (const [node, s] of Object.entries(d.nodes ?? {}))
        onEvent(id, { kind: 'progress', node, value: s.value, max: s.max })
      break
    case 'execution_success':
      onEvent(id, { kind: 'success' })
      break
    case 'execution_error':
      onEvent(id, { kind: 'error', text: d.exception_message })
      break
    case 'execution_interrupted':
      onEvent(id, { kind: 'error', text: t('runStopped') })
      break
  }
}
