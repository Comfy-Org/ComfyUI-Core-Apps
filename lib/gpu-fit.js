import { t } from './copy.js'
import { onAuthChange } from './hub-session.js'
import { icon } from './icons.js'

const OFTEN_FAILS = {
  'character-swap': { underGb: 12, onMac: true },
  'extend-picture': { underGb: 8, onMac: false }
}

const oftenFails = OFTEN_FAILS[location.pathname.split('/').at(-2)]
let facts = null

async function askDesktop() {
  facts = await window.comfyDesktopLocal.machine().catch(() => null)
}

/** Settles once Comfy Desktop has told about this computer. Null when this app needs no warning, or Desktop does not tell. */
export const machineTold =
  oftenFails && window.comfyDesktopLocal?.machine ? askDesktop() : null

/** True when runs of this app often fail on a computer like this one. A page whose This computer model can be a partner model, which needs no GPU here, marks it in `data-local-partner` on `#where`. */
export function weakHere() {
  if (!facts || document.getElementById('where')?.dataset.localPartner) return false
  if (facts.platform === 'darwin') return oftenFails.onMac
  return !!facts.noGpu || facts.gpuMemoryGb < oftenFails.underGb
}

const onMac = () => facts.platform === 'darwin'
const gb = () => facts.gpuMemoryGb || '<1'
const nameWithNoGb = () =>
  onMac()
    ? t('whereGpuMac', {}, 'Mac')
    : facts.noGpu && t('whereGpuNone', {}, 'No GPU')

/** Where runs often fail, for This computer in the Run on menu. */
export function localWarning() {
  const { underGb } = oftenFails
  return onMac()
    ? t('whereLocalWeakMac', {}, 'Runs often fail on a Mac.')
    : t(
        'whereLocalWeak',
        { gb: underGb },
        `Runs often fail on computers with less than ${underGb} GB of GPU memory.`
      )
}

/** What this computer is, with a warning icon, for the Run on row. */
export function memoryBadge() {
  const name =
    nameWithNoGb() || t('whereGpuMemory', { gb: gb() }, `${gb()} GB`)
  return el('span', { class: 'where-warn' }, icon('triangleAlert', 14), name)
}

/** The lines of the Run on row's tooltip that say why This computer has a warning. */
export function memoryTip() {
  if (onMac()) return [localWarning()]
  const title = t('whereGpuTipTitle', { gb: gb() }, `${gb()} GB of GPU memory`)
  return [nameWithNoGb() || title, localWarning()]
}

const WORDS = {
  memory: () => ({
    title: t('memoryFailTitle', {}, 'Not enough GPU memory'),
    withCloud: t(
      'memoryFailBody',
      {},
      'This run needed more GPU memory than this computer had free. Use Comfy Cloud instead.'
    ),
    alone: t(
      'memoryFailNoCloud',
      {},
      'This run needed more GPU memory than this computer had free.'
    )
  }),
  ram: () => ({
    title: t('ramFailTitle', {}, 'Not enough memory'),
    withCloud: t(
      'ramFailBody',
      {},
      'This run needed more memory than this computer had free. Use Comfy Cloud instead.'
    ),
    alone: t(
      'ramFailNoCloud',
      {},
      'This run needed more memory than this computer had free.'
    )
  }),
  crashed: () => ({
    title: t('crashFailTitle', {}, 'ComfyUI crashed'),
    withCloud: t(
      'crashFailBody',
      {},
      'ComfyUI closed during the run. Use Comfy Cloud instead.'
    ),
    alone: t('crashFailNoCloud', {}, 'ComfyUI closed during the run.')
  })
}

const cloudHelps = (take) =>
  !!window.comfyDesktopLocal && take.where === 'local' && take.cause in WORDS

let held = null

/** Notes the inputs the newest run on this computer was made with, so the stage knows when the panel still holds them. */
export function holdInputs(id, inputs) {
  held = { id, inputs }
}

const sameValues = (a, b) =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]))

const panelHoldsRun = (take, offer) =>
  !!offer.restore ||
  (held?.id === take.id && sameValues(held.inputs, offer.inputs()))

const pressed = new WeakSet()

function drawButton(button) {
  button.toggleAttribute('disabled', pressed.has(button))
}

async function runOnCloud(take, offer, button) {
  const markPressed = (on) => {
    if (on) pressed.add(button)
    else pressed.delete(button)
    drawButton(button)
  }
  markPressed(true)
  try {
    if (offer.restore) {
      const back = await offer.restore()
      if (back) await offer.run(back)
    } else if (panelHoldsRun(take, offer)) {
      await offer.run(() => panelHoldsRun(take, offer))
    }
  } finally {
    markPressed(false)
  }
}

const offers = new Map()
const drawOf = new WeakMap()
let following = false
const account = { cloud: null, signedIn: false }

async function readAccount() {
  const { cloud } = account
  let signedIn = false
  try {
    signedIn = !!(await cloud.signedIn())
  } catch {
    signedIn = false
  }
  if (cloud !== account.cloud) return
  account.signedIn = signedIn
  drawOffers()
}

function followAccount(cloud) {
  if (account.cloud === cloud) return
  if (!account.cloud) onAuthChange(readAccount)
  account.cloud = cloud
  void readAccount()
}

function drawOffers() {
  for (const [id, offer] of offers) {
    const node = offer.deref()
    if (node) drawOf.get(node)()
    else offers.delete(id)
  }
}

function followPanel() {
  if (following) return
  following = true
  new MutationObserver(drawOffers).observe(document.querySelector('.panel'), {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true
  })
  const drawSoon = () => setTimeout(drawOffers)
  for (const type of ['input', 'change']) addEventListener(type, drawSoon, true)
}

function el(tag, attrs, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  node.append(...kids)
  return node
}

function write(node, words) {
  if (node.textContent !== words) node.textContent = words
}

function offerNode(take, offer, drawWords) {
  const go = el('button', { type: 'button', class: 'ds-button', 'data-variant': 'primary', 'data-size': 'lg' })
  go.textContent = t('runOnCloud', {}, 'Run on Comfy Cloud')
  go.addEventListener('click', () => void runOnCloud(take, offer, go))
  const money = el('small', {}, t('memoryFailNote', {}, 'Uses credits.'))
  const changes = offer.changes ? [el('p', {})] : []
  const node = el('div', { class: 'memory-fail-offer' }, ...changes, go, money)
  const draw = () => {
    node.hidden = !account.signedIn || !panelHoldsRun(take, offer)
    drawWords(!node.hidden)
    for (const line of changes) {
      const words = offer.changes()
      write(line, words)
      line.hidden = !words
    }
    drawButton(go)
  }
  draw()
  drawOf.set(node, draw)
  offers.set(take.id, new WeakRef(node))
  if (held?.id === take.id) followPanel()
  followAccount(offer.cloud)
  return node
}

/** In Comfy Desktop, the stage message for a run on this computer that ran out of memory or whose ComfyUI crashed, with Run on Comfy Cloud from the page's `offer` (see the website AGENTS.md); else null. It says to use Comfy Cloud only while that button shows. */
export function memoryFail(take, offer) {
  if (!cloudHelps(take)) return null
  const words = WORDS[take.cause]()
  const body = el('p', {}, words.alone)
  const drawWords = (offered) =>
    write(body, offered ? words.withCloud : words.alone)
  return el(
    'div',
    { class: 'memory-fail' },
    el('span', { class: 'memory-fail-icon' }, icon('circleAlert', 24)),
    el('h2', {}, words.title),
    body,
    ...(offer ? [offerNode(take, offer, drawWords)] : [])
  )
}
