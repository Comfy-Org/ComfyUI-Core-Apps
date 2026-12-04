import { localDesk } from '../lib/apps-build.js'
import { instanceDesk } from './local-instances.js'
import { comboOptions } from '../lib/object-info.js'
import { readMessage } from '../lib/live.js'
import { failStep, reportRunFailures, runFinished, track } from '../lib/track.js'
import { visionReference } from './canvas.js'
import { maxReferences, chooseVisionWriter, moodWorkflow, readMood } from './mood.js'
import { cloudConnection } from './cloud.js'
import { installedFilename, models, validateEditReferences, workflow } from './workflows.js'
import { chooseWriter, rewrittenPrompts, writerWorkflow } from './prompt-writer.js'

const loaders = {
  diffusion_models: ['UNETLoader', 'unet_name'],
  text_encoders: ['CLIPLoader', 'clip_name'],
  vae: ['VAELoader', 'vae_name'],
  loras: ['LoraLoader', 'lora_name'],
}
const fileLabels = { diffusion_models: 'Model', text_encoders: 'Text encoder', vae: 'VAE', loras: 'LoRA' }
const outputStages = {
  decode: 'Decoding image…',
  resize: 'Resizing edit…',
  composite: 'Applying edit…',
  outputSize: 'Resizing image…',
  save: 'Saving image…',
  text: 'Reading prompt…',
}
// Wake the polling loop immediately so it can cancel the accepted prompt by ID.
function pause(ms, signal) {
  if (signal.aborted) return
  return new Promise((resolve) => {
    const timer = setTimeout(finish, ms)
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    signal.addEventListener('abort', finish, { once: true })
  })
}

async function startLocal(desktop) {
  const build = await desktop.startLocal({})
  if (build.state !== 'running') throw new Error(build.error || 'A local ComfyUI installation is required.')
}

async function downloadFiles(desktop, files, { signal, status }, whileInstalling = false) {
  signal.throwIfAborted()

  const progress = new Map(files.map(({ name }) => [name, 'queued']))
  function report() {
    const parts = files.map(({ folder, name }) => `${fileLabels[folder]} ${progress.get(name)}`)
    const waitingForStartup = whileInstalling && files.every(({ name }) => progress.get(name) === 'ready')
    status(waitingForStartup ? 'Model files ready · waiting for ComfyUI…' : parts.join(' · '))
  }
  function update(name, value) {
    if (!progress.has(name) || signal.aborted || progress.get(name) === value) return
    progress.set(name, value)
    report()
  }
  const off = desktop.onLocalEvent(({ type, data }) => {
    if (type === 'download' && data?.total > 0)
      update(data.name, `${Math.round((100 * data.done) / data.total)}%`)
  })
  const cancelled = Promise.withResolvers()
  const abort = () => cancelled.reject(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  try {
    report()
    const pending = files.map(async (file) => {
      const answer = await desktop.localDownload(file)
      if (whileInstalling && answer.state === 'failed') {
        update(file.name, 'retry after startup')
        return
      }
      if (answer.state !== 'done') throw new Error(`${file.name} · ${answer.error || 'Download stopped.'}`)
      update(file.name, 'ready')
    })
    if (whileInstalling) pending.push(startLocal(desktop))
    await Promise.race([Promise.all(pending), cancelled.promise])
  } finally {
    progress.clear()
    off()
    signal.removeEventListener('abort', abort)
  }
}

async function comfyRequest(desktop, address, path, init = {}) {
  let response
  if (desktop) {
    const answer = await desktop.localFetch({
      path,
      method: init.method ?? 'GET',
      body: init.body,
      fileName: init.fileName,
    })
    response = new Response(answer.body, {
      status: answer.status,
      headers: { 'Content-Type': answer.contentType },
    })
  } else {
    try {
      response = await fetch(address + path, init)
    } catch (error) {
      throw new Error(
        `Cannot reach ComfyUI at ${address}. Start it with --enable-cors-header ${location.origin} or open Prompt to Image in Comfy Desktop.`,
        { cause: error },
      )
    }
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 450)
    const error = new Error(`${path.split('?')[0]} returned ${response.status}. ${detail}`)
    throw failStep(error, response.status)
  }
  return response
}

async function ensureRunning(desktop) {
  if (!desktop) return
  const build = await desktop.getLocal({})
  if (build.state === 'unsupported') throw new Error(build.error || 'Install ComfyUI in Desktop.')
  if (build.state !== 'running') await startLocal(desktop)
}

const localAddress = 'http://127.0.0.1:8188'

async function connection(options, controls) {
  if (options.where === 'cloud') {
    const client = await cloudConnection(controls?.status, controls?.signal)
    return reportRunFailures(client, 'cloud')
  }
  return reportRunFailures(comfyClient(instanceDesk(localDesk(), options.build), options.address ?? localAddress), 'local')
}

async function modelFiles(client, folder, filename, loader = loaders[folder][0]) {
  const [, field] = loaders[folder]
  const info = await client.nodeInfo(loader)
  if (!info) throw new Error(loader + ' is unavailable on the selected destination.')
  const choices = comboOptions(info.input?.required?.[field])
  return client.cloud ? client.files(folder, choices, filename) : choices
}

export async function installedLoras(where, build) {
  const client = await connection({ where, build })
  await ensureRunning(client.desktop)
  return modelFiles(client, 'loras')
}

async function uploadImage(client, blob) {
  const cap = client.cloud ? 20 : 50
  if (!blob || blob.size > cap * 1_000_000)
    throw new Error('Use a source or selection smaller than ' + cap + ' MB.')
  const fileName = `prompt-to-image-${crypto.randomUUID()}.png`
  return client.upload(blob, fileName)
}

export async function render(options, controls) {
  const { signal, status } = controls
  const model = models[options.model]
  const references = options.editReferences ?? []
  validateEditReferences(model, references.length, options.source && options.mode !== 'create')
  if (references.some((blob) => !blob))
    throw new Error('An edit reference is unavailable. Reconnect it to the edit.')
  const client = await connection(options, controls)
  const { desktop } = client
  status('Connecting to ComfyUI…')
  let approvedDuringInstall = false
  if (desktop) {
    const build = await desktop.getLocal({})
    signal.throwIfAborted()
    if (build.state === 'unsupported') throw new Error(build.error || 'Install or update ComfyUI in Desktop.')
    if (build.state === 'installing') {
      await confirmFiles(desktop, model.files, controls)
      approvedDuringInstall = true
      await downloadFiles(desktop, model.files, controls, true)
    } else if (build.state !== 'running') {
      status('Starting local ComfyUI…')
      await startLocal(desktop)
    }
  }
  const filenames = {},
    missing = []
  if (!client.cloud && options.loras?.length) {
    const available = await modelFiles(client, 'loras')
    const missingLora = options.loras.find(({ name }) => !available.includes(name))
    if (missingLora)
      throw new Error(
        `LoRA “${missingLora.name}” is unavailable on this destination. Remove it or choose another LoRA.`,
      )
  }
  const editNode = { qwen: 'TextEncodeQwenImage21', minimax: 'MiniMaxH3ImageConditioning' }[options.model]
  if (editNode && !(await client.nodeInfo(editNode)))
    throw new Error(`The selected destination needs a ComfyUI build with ${editNode} for this model.`)
  for (const file of model.files) {
    signal.throwIfAborted()
    if (file.folder === 'text_encoders') {
      const clipTypes = comboOptions((await client.nodeInfo('CLIPLoader'))?.input?.required?.type)
      if (clipTypes.length && !clipTypes.includes(model.clip))
        throw new Error(model.label + ' needs a newer ComfyUI build on this destination.')
    }
    const loader = file.folder === 'loras' ? 'LoraLoaderModelOnly' : undefined
    const names = await modelFiles(client, file.folder, file.name, loader)
    const match = installedFilename(names, [file.name, ...(file.aliases ?? [])])
    // Cloud validates the preset filename on submission even when its catalogs omit it.
    if (match) filenames[file.name] = match
    else if (!client.cloud) missing.push(file)
  }
  if (missing.length) {
    if (!approvedDuringInstall) await confirmFiles(desktop, missing, controls)
    await downloadFiles(desktop, missing, controls)
  }
  signal.throwIfAborted()
  const source = options.source ? await uploadImage(client, options.source) : null
  const mask = options.mask ? await uploadImage(client, options.mask) : null
  const editReferences = []
  for (const blob of references) {
    signal.throwIfAborted()
    status('Uploading edit reference ' + (editReferences.length + 1) + ' of ' + references.length + '…')
    editReferences.push(await uploadImage(client, blob))
  }
  signal.throwIfAborted()
  const graph = workflow({ ...options, source, editReferences, mask, filenames })
  runStarted(client, options.model)
  return executeGraph(client, graph, controls, {
    output: 'save',
    use: async (output, runId) => {
      const file = output.images?.[0]
      if (!file) throw new Error('ComfyUI finished without returning an image.')
      status('Retrieving image…')
      const blob = await client.image(file, runId)
      signal.throwIfAborted()
      return { blob, graph }
    },
  })
}

export class ModelSetupCancelled extends Error {
  constructor() {
    super('Model setup cancelled.')
  }
}

async function confirmFiles(desktop, files, { signal, requestFiles }) {
  signal.throwIfAborted()
  const approved = await requestFiles(files, Boolean(desktop), signal)
  signal.throwIfAborted()
  if (!approved || !desktop) throw new ModelSetupCancelled()
}

function comfyClient(desktop, server) {
  const address = server.replace(/\/+$/, '')
  const request = (path, init) => comfyRequest(desktop, address, path, init)
  const json = async (path, init) => (await request(path, init)).json()
  async function run(graph) {
    const result = await json('/prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: graph,
        client_id: crypto.randomUUID(),
        extra_data: { comfy_app: { name: 'Prompt to Image' } },
      }),
    })
    if (!result.prompt_id)
      throw failStep(new Error('ComfyUI rejected the workflow. Check your build and model files.'), 'rejected')
    return result.prompt_id
  }
  async function upload(blob, fileName) {
    let body
    if (desktop) body = new Uint8Array(await blob.arrayBuffer())
    else {
      body = new FormData()
      body.append('image', blob, fileName)
    }
    const result = await json('/upload/image', { method: 'POST', body, fileName })
    return [result.subfolder, result.name].filter(Boolean).join('/')
  }
  const definitions = new Map()
  const nodeInfo = (name) => {
    if (!definitions.has(name))
      definitions.set(
        name,
        json('/object_info/' + name).then((info) => info[name]),
      )
    return definitions.get(name)
  }
  async function image(file, runId) {
    const params = new URLSearchParams({
      filename: file.filename,
      subfolder: file.subfolder || '',
      type: file.type || 'output',
      prompt_id: runId,
    })
    return (await request('/view?' + params)).blob()
  }
  return { desktop, request, json, run, upload, nodeInfo, image }
}

async function prepareWriter(options, controls, vision) {
  const client = await connection(options, controls)
  const { desktop } = client
  const { signal, status } = controls
  status(vision ? 'Looking for an installed vision model…' : 'Looking for an installed prompt writer…')
  await ensureRunning(desktop)
  signal.throwIfAborted()
  const [names, generator] = await Promise.all([
    modelFiles(client, 'text_encoders'),
    client.nodeInfo('TextGenerateV2'),
  ])
  if (!generator) throw new Error('The selected destination needs a build with Generate Text V2.')
  const { writer, filename, installed } = vision
    ? chooseVisionWriter(names, options.visionModel)
    : chooseWriter(names, options.writer)
  if (!installed) {
    if (client.cloud)
      throw new Error(
        vision
          ? writer.label +
              ' is unavailable in this Cloud workspace. Choose another vision model or This computer.'
          : 'This prompt writer is unavailable in this Cloud workspace. Choose another writer or This computer.',
      )
    await confirmFiles(desktop, [writer.file], controls)
    await downloadFiles(desktop, [writer.file], controls)
  }
  return { client, writer, filename }
}

export async function suggestVariations(options, controls) {
  const refs = options.references ?? [{ blob: options.source }]
  if (
    !refs.length ||
    refs.length > maxReferences ||
    refs.some((ref) => !ref.blob) ||
    (options.direction === 'mix' && refs.length < 2)
  )
    throw new Error('Choose the reference images before writing prompts.')
  const { client, writer, filename } = await prepareWriter(options, controls, true)
  const files = []
  for (const ref of refs) {
    controls.signal.throwIfAborted()
    controls.status('Preparing reference ' + (files.length + 1) + ' of ' + refs.length + '…')
    const blob = ref.width && ref.height ? await visionReference(ref) : ref.blob
    controls.signal.throwIfAborted()
    files.push(await uploadImage(client, blob))
  }
  runStarted(client, 'describe')
  for (let attempt = 0; ; attempt++) {
    const graph = moodWorkflow(filename, files, options)
    try {
      return await executeGraph(client, graph, {
        ...controls,
        status: (phase, fraction) => controls.status(writer.label + ' · ' + phase, fraction),
      }, {
        output: 'text',
        use: (output) => ({
          ...readMood(output.text, options.count, options.direction, options.imageModel,
            options.guidance, options.negativePrompt, options.previousPrompts),
          writer: writer.label,
        }),
      })
    } catch (error) {
      if (!error.retryRewrite || attempt || client.cloud) throw error
      controls.status('Rewriting the mood prompts with visible details…')
    }
  }
}

export async function expandPrompt(options, controls) {
  const { client, writer, filename } = await prepareWriter(options, controls, false)
  const { status } = controls
  let retry
  runStarted(client, 'enhance')
  for (;;) {
    const graph = writerWorkflow(writer, filename, { ...options, retry })
    try {
      return await executeGraph(client, graph, {
        ...controls,
        status: (phase, fraction) => status(writer.label + ' · ' + phase, fraction),
      }, {
        output: 'text',
        use: (output) => ({ ...rewrittenPrompts(output.text, writer, options), writer: writer.label }),
      })
    } catch (error) {
      if (!error.retryRewrite || retry || client.cloud) throw error
      retry = error.message
      status('Trying a fresh rewrite…')
    }
  }
}

const whereOf = (client) => (client.cloud ? 'cloud' : 'local')

const runStarted = (client, model) => track('run_started', { where: whereOf(client), model })

async function executeGraph(client, graph, { signal, status, accepted }, { output: outputNode, use }) {
  const { desktop, json, request } = client
  const writing = outputNode === 'text'
  const stepNode = writing ? 'write' : 'sample'
  let runId, failure, node
  let state = 'failed'
  let cancelled = false
  let live = false
  function onEvent(id, event) {
    if (!runId || id !== runId || signal.aborted) return
    if (event.kind === 'error') {
      failure = event.text || 'The run stopped.'
      cancelled = event.cause === 'cancelled'
    }
    if (event.kind === 'start' || (event.kind === 'node' && event.node)) {
      node = event.node
      live = true
      if (event.kind === 'start') status('Starting workflow…')
      else if (node === stepNode) status(writing ? 'Writing prompt…' : 'Sampling…')
      else status(outputStages[node] ?? 'Preparing model inputs…')
    }
    if (
      event.kind === 'progress' &&
      (!event.node || event.node === stepNode) && !outputStages[node] &&
      Number.isFinite(event.max) && event.max > 1 &&
      Number.isFinite(event.value) && event.value >= 0 && event.value <= event.max
    ) {
      live = true
      status(`${writing ? 'Writing' : 'Sampling'} · ${event.value} / ${event.max}`, event.value / event.max)
    }
  }
  const unsubscribe = desktop?.onLocalEvent((event) => {
    if (event.type === 'run_failed')
      onEvent(event.data?.prompt_id, { kind: 'error', text: event.data?.reason })
    else readMessage(event, onEvent)
  })
  const stream = client.watch?.(onEvent)
  try {
    signal.throwIfAborted()
    status('Sending workflow…')
    runId = await client.run(graph, stream?.clientId)
    accepted?.(runId, graph)
    status(client.cloud ? 'Queued on Comfy Cloud…' : 'Queued in ComfyUI…')
    const started = Date.now()
    let lastQueueCheck = 0,
      missingChecks = 0
    while (Date.now() - started < 2 * 60 * 60 * 1000) {
      if (signal.aborted && client.cloud) {
        await client.cancel(runId)
        signal.throwIfAborted()
      }
      if (signal.aborted) {
        await request('/queue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ delete: [runId] }),
        })
        await request('/interrupt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt_id: runId }),
        })
        signal.throwIfAborted()
      }
      if (failure) throw new Error(failure)
      if (client.cloud) {
        const outputs = await client.result(runId, (phase) => {
          if (!live) status(phase)
        })
        if (outputs) {
          signal.throwIfAborted()
          if (!outputs[outputNode]) throw new Error('Comfy Cloud finished without the requested output.')
          const made = await use(outputs[outputNode], runId)
          state = 'done'
          return made
        }
        await pause(1500, signal)
        continue
      }
      const history = (await json('/history/' + runId))[runId]
      const output = history?.outputs?.[outputNode]
      if (output) {
        signal.throwIfAborted()
        return await use(output, runId)
      }
      if (history?.status?.completed || history?.status?.status_str === 'error') {
        const message = history.status.messages?.find(([kind]) => kind === 'execution_error')?.[1]
          ?.exception_message
        throw new Error(message || 'ComfyUI finished without returning the requested output.')
      }
      if (!history && Date.now() - lastQueueCheck > 3500) {
        lastQueueCheck = Date.now()
        const queue = await json('/queue')
        const running = desktop ? queue.running.map((r) => r.id) : queue.queue_running.map((r) => r[1])
        const pending = desktop ? queue.pending.map((r) => r.id) : queue.queue_pending.map((r) => r[1])
        const place = pending.indexOf(runId)
        if (place >= 0 && !live) {
          const ahead = running.length + place
          status(ahead ? 'Queued · ' + ahead + ' ahead' : 'Queued · up next')
        } else if (running.includes(runId) && !live)
          status(outputNode === 'text' ? 'Writing prompt…' : 'Running in ComfyUI…')
        missingChecks = running.includes(runId) || place >= 0 ? 0 : missingChecks + 1
        if (missingChecks >= 2) throw new Error('This run was removed from the ComfyUI queue.')
      }
      await pause(900, signal)
    }
    throw new Error('Timed out waiting for ComfyUI. Check the queue in Desktop.')
  } catch (error) {
    cancelled ||= error.cancelled === true
    throw error
  } finally {
    runFinished({ where: whereOf(client), runId, state, stopped: signal.aborted || cancelled })
    unsubscribe?.()
    stream?.close()
  }
}
