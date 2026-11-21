import { cardMedia } from './card-media.js'

const SLOTS = 6
const CLIP_SIZE_OR_FRAME_WAIT_MS = 5000

function slots() {
  const row = document.createElement('div')
  row.className = 'ex-slots'
  row.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < SLOTS; i++) {
    const slot = document.createElement('div')
    slot.className = 'wait'
    row.append(slot)
  }
  return row
}

function settle(card, state) {
  if (card.dataset.load !== 'wait') return
  card.dataset.load = state
  card.inert = false
  card.querySelector(':scope > .ex-shine')?.remove()
}

const nearScreenRuns = new WeakMap()
let nearScreen

function whenNearScreen(el, run) {
  nearScreen ??= new IntersectionObserver(
    (seen) => {
      for (const e of seen) {
        const go = e.isIntersecting && nearScreenRuns.get(e.target)
        if (!go) continue
        nearScreenRuns.delete(e.target)
        nearScreen.unobserve(e.target)
        go()
      }
    },
    { rootMargin: '200px' }
  )
  nearScreenRuns.set(el, run)
  nearScreen.observe(el)
}

function watchVideo(card, video) {
  let timer
  const done = (state) => {
    clearTimeout(timer)
    settle(card, state)
  }
  const ready = () => done('ready')
  if (video.readyState >= 2) return ready()
  const poster = video.getAttribute('poster')
  let noStill = !poster
  video.addEventListener('loadeddata', ready, { once: true })
  video.addEventListener(
    'error',
    () => {
      if (noStill) done('failed')
    },
    { once: true }
  )
  if (!poster) return
  const still = new Image()
  still.addEventListener('load', ready, { once: true })
  still.addEventListener(
    'error',
    () => {
      noStill = true
      if (video.error) return done('failed')
      video.addEventListener('loadedmetadata', ready, { once: true })
      whenNearScreen(video, () => {
        if (video.preload === 'none') video.preload = 'metadata'
        timer = setTimeout(() => done('failed'), CLIP_SIZE_OR_FRAME_WAIT_MS)
      })
    },
    { once: true }
  )
  still.src = poster
}

function watchPicture(card, img) {
  if (img.complete && img.naturalWidth > 0) return settle(card, 'ready')
  let tried = img.getAttribute('src')
  img.addEventListener('load', () => settle(card, 'ready'))
  img.addEventListener('error', () =>
    setTimeout(() => {
      const now = img.getAttribute('src')
      if (now === tried) settle(card, 'failed')
      tried = now
    })
  )
}

function watch(card) {
  const media = cardMedia(card)
  if (!media) return
  card.dataset.load = 'wait'
  card.inert = true
  const shine = document.createElement('div')
  shine.className = 'wait ex-shine'
  shine.setAttribute('aria-hidden', 'true')
  card.append(shine)
  if (media.tagName === 'VIDEO') watchVideo(card, media)
  else watchPicture(card, media)
}

function waitForExamples(section) {
  const fill = () => {
    if (!section.childElementCount) section.append(slots())
    if (section.querySelector(':scope > .ex-slots')) section.setAttribute('aria-busy', 'true')
    else section.removeAttribute('aria-busy')
    for (const card of section.querySelectorAll('.card:not([data-load])')) watch(card)
  }
  fill()
  new MutationObserver(fill).observe(section, { childList: true, subtree: true })
}

const examples = document.getElementById('examples')
if (examples) waitForExamples(examples)
