import { cardMedia } from './card-media.js'
import { t } from './copy.js'
import { CONTROL_TAGS } from './controls.js'
import { copyReady } from './hub-session.js'
import { whereText } from './where.js'

const MAX_SHOWN = 40
const MAX_SHOWN_BYTES = 80_000_000
const SKIPPED = '.live, .fail, .wait, .hint3d, canvas, audio'
const BUTTONS = 'button, comfy-button'
const CONTROLS = `${BUTTONS}, a, input, select, textarea, label, ${CONTROL_TAGS}`
const PICTURE = '.output-media, .cmp'
const sentByPage = (e, card) => e.target === card && !e.isTrusted

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

export function previewOnHover(card, video) {
  video.removeAttribute('controls')
  Object.assign(video, { muted: true, loop: true, playsInline: true })
  card.addEventListener(
    'mouseenter',
    () => reducedMotion.matches || video.play().catch(() => {})
  )
  card.addEventListener('mouseleave', () => video.pause())
}

const bridge = window.comfyDesktopOutputs ?? window.comfyDesktopApps
const generations = document.getElementById('history')
let shown = []
let opening = false

const outputMedia = (card) =>
  card.matches('.live') || card.querySelector(SKIPPED) ? null : cardMedia(card)
const workflowButton = (card) =>
  card.querySelector('[data-workflow]') ??
  [...card.querySelectorAll(BUTTONS)].find((b) =>
    /open (in comfy|workflow)/i.test(b.textContent)
  )
const downloadLink = (card) =>
  card.querySelector('a.main-dl[download]') ?? card.querySelector('a[download]')
const madeOn = (card, where) =>
  [...card.querySelectorAll('span')].some(
    (s) => s.textContent === whereText({ where })
  )
const folderOf = (file) => file.replace(/[\\/][^\\/]*$/, '')

const savedPath = (card) => outputMedia(card)?.dataset.path || null

export function comfyFileAttr(file) {
  if (typeof file?.filename !== 'string') return {}
  const { filename, subfolder = '', type = 'output' } = file
  return { 'data-comfy-file': JSON.stringify({ filename, subfolder, type }) }
}

function comfyFile(card) {
  const raw =
    outputMedia(card)?.dataset.comfyFile ?? card.dataset.comfyFile ?? null
  if (!raw) return null
  try {
    const { filename, subfolder = '', type = 'output' } = JSON.parse(raw)
    return typeof filename === 'string' ? { filename, subfolder, type } : null
  } catch {
    return null
  }
}

function savedWhere(card) {
  const path = savedPath(card)
  if (path) return { savedOn: 'computer', folder: folderOf(path) }
  const file = comfyFile(card)
  if (file) return { savedOn: 'computer', comfyFile: file }
  if (madeOn(card, 'local')) return { savedOn: 'computer' }
  return madeOn(card, 'cloud') ? { savedOn: 'cloud' } : {}
}

function markCards() {
  for (const card of generations.querySelectorAll('.card:not([data-output])')) {
    const media = outputMedia(card)
    if (!media) continue
    card.dataset.output = 'ready'
    card.classList.add('output')
    card.tabIndex = 0
    card.setAttribute('role', 'button')
    card.setAttribute('aria-label', media.alt || t('openOutput'))
    media.classList.add('output-media')
    if (media.tagName === 'VIDEO') previewOnHover(card, media)
  }
}

async function readOutput(card, i) {
  const media = outputMedia(card)
  if (!media) return null
  try {
    const blob = await (await fetch(media.currentSrc || media.src)).blob()
    const mimeType =
      blob.type.split(';')[0].trim() ||
      (media.tagName === 'VIDEO' ? 'video/mp4' : 'image/png')
    if (!/^(image|video|audio)\//.test(mimeType)) return null
    const name =
      downloadLink(card)?.getAttribute('download') ||
      `output-${i + 1}.${mimeType.split('/')[1].split('+')[0]}`
    return {
      name,
      mimeType,
      bytes: new Uint8Array(await blob.arrayBuffer()),
      tags: [],
      workflow: !!workflowButton(card),
      ...savedWhere(card)
    }
  } catch {
    return null
  }
}

function nearestFirst(cards, at) {
  const want = Math.min(cards.length, MAX_SHOWN)
  const order = [at]
  for (let d = 1; order.length < want; d++)
    for (const i of [at + d, at - d])
      if (order.length < want && i >= 0 && i < cards.length) order.push(i)
  return order
}

async function collect(card) {
  const cards = [...generations.querySelectorAll('.card.output')]
  const picked = new Map()
  let bytes = 0
  for (const i of nearestFirst(cards, cards.indexOf(card))) {
    const item = await readOutput(cards[i], i)
    if (!item) continue
    if (picked.size && bytes + item.bytes.byteLength > MAX_SHOWN_BYTES) break
    bytes += item.bytes.byteLength
    picked.set(i, { card: cards[i], item })
  }
  return [...picked.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, entry]) => entry)
}

async function open(card) {
  if (opening) return
  opening = true
  card.setAttribute('aria-busy', 'true')
  try {
    const entries = await collect(card)
    const index = entries.findIndex((entry) => entry.card === card)
    if (index < 0) return
    await bridge.showOutput({
      items: entries.map((entry) => entry.item),
      index
    })
    shown = entries.map(({ card: c, item }) => ({
      card: c,
      name: item.name,
      path: savedPath(c)
    }))
  } catch {
    card.classList.remove('output')
  } finally {
    opening = false
    card.removeAttribute('aria-busy')
  }
}

async function act({ action, index }) {
  const entry = shown[index]
  if (!entry) return
  if (action === 'open-workflow') return workflowButton(entry.card)?.click()
  if (action === 'show-in-folder')
    return entry.path ? bridge.showInFolder?.(entry.path) : undefined
  const link = downloadLink(entry.card)
  if (link) return link.click()
  const media = outputMedia(entry.card)
  if (!media) return
  const url = URL.createObjectURL(
    await (await fetch(media.currentSrc || media.src)).blob()
  )
  Object.assign(document.createElement('a'), {
    href: url,
    download: entry.name
  }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const assetDetails = document.getElementById('asset-details')
let lastTouched = null
const shownResult = () => {
  if (generations.hidden) return null
  const shown = [...generations.querySelectorAll('.cs-view .card.output')]
  return shown.includes(lastTouched) ? lastTouched : (shown[0] ?? null)
}
function drawAssetDetails() {
  if (assetDetails) assetDetails.hidden = !shownResult()
}

if (generations && typeof bridge?.showOutput === 'function') {
  await copyReady()
  document.body.classList.add('outputs-modal')
  markCards()
  drawAssetDetails()
  new MutationObserver(() => {
    markCards()
    drawAssetDetails()
  }).observe(generations, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden']
  })
  generations.addEventListener(
    'pointerdown',
    (e) => {
      lastTouched = e.target.closest('.card.output') ?? lastTouched
    },
    true
  )
  assetDetails?.addEventListener('click', () => {
    const card = shownResult()
    if (card) open(card)
  })
  generations.addEventListener('click', (e) => {
    const card = e.target.closest('.card.output')
    if (!card) return
    if (sentByPage(e, card) || (!e.target.closest(CONTROLS) && e.target.closest(PICTURE)))
      open(card)
  })
  generations.addEventListener('keydown', (e) => {
    const card = e.target.closest?.('.card.output')
    if (card && e.target === card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      open(card)
    }
  })
  bridge.onOutputAction?.(act)
  window.addEventListener('comfyappscopy', () => {
    for (const card of generations.querySelectorAll('.card.output')) {
      const media = outputMedia(card)
      if (media && !media.alt) card.setAttribute('aria-label', t('openOutput'))
    }
  })
}
