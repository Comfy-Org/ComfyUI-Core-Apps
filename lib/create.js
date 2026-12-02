import { runBuild, waitingFor } from './apps-build.js'
import { t } from './copy.js'
import { icon } from './icons.js'

const SESSION_KEY = 'apps:session-start'
const PAGE_START = Date.now()

function readSessionStart() {
  try {
    const saved = Number(sessionStorage.getItem(SESSION_KEY))
    if (saved > 0) return saved
    sessionStorage.setItem(SESSION_KEY, String(PAGE_START))
  } catch {}
  return PAGE_START
}

const sessionStart = readSessionStart()
const inSession = (take) => (take?.created ?? 0) >= sessionStart

const RESUMED_KEY = `apps:resumed:${location.pathname}`

/** The stored takes this session found still running, kept for the tab so a reload or a trip to another app keeps them on the stage. */
function readResumed() {
  try {
    const ids = JSON.parse(sessionStorage.getItem(RESUMED_KEY) ?? '[]')
    return Array.isArray(ids) ? ids : []
  } catch {
    return []
  }
}

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'class') node.className = value
    else node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...kids.flat().filter((kid) => kid != null && kid !== false))
  return node
}

const YOURS = {
  image: () => t('stageYourPicture'),
  video: () => t('stageYourVideo'),
  media: () => t('stageYourMedia'),
  audio: () => t('stageYourAudio')
}

const DROP_HERE = {
  image: () => t('stageDropPicture'),
  video: () => t('stageDropVideo'),
  media: () => t('stageDropMedia'),
  audio: () => t('stageDropAudio')
}

const DROP_ICONS = {
  video:
    '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  image:
    '<path d="M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21"/><path d="m14 19.5 3-3 3 3"/><path d="M17 22v-5.5"/><circle cx="9" cy="9" r="2"/>',
  audio:
    '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  media:
    '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>'
}

function dropIcon(kind) {
  const box = el('span', { class: 'cs-drop-icon', 'aria-hidden': 'true' })
  box.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${DROP_ICONS[kind] ?? DROP_ICONS.media}</svg>`
  return box
}

function hintOf(input) {
  if (input.dataset.stageHint) return input.dataset.stageHint
  return input.multiple ? t('stageDropFiles') : DROP_HERE[kindOf(input)]()
}

function kindOf(input) {
  const accept = input.accept ?? ''
  if (accept.includes('audio')) return 'audio'
  if (accept.includes('video') && accept.includes('image')) return 'media'
  if (accept.includes('video')) return 'video'
  return 'image'
}

function labelOf(input) {
  if (input.dataset.stageLabel) return input.dataset.stageLabel
  let node = input
  while (node && !node.classList?.contains('panel')) {
    let prev = node.previousElementSibling
    while (prev) {
      if (prev.classList.contains('label'))
        return prev.firstChild?.textContent?.trim() || prev.textContent.trim()
      prev = prev.previousElementSibling
    }
    node = node.parentElement
  }
  return YOURS[kindOf(input)]()
}

function fileInputs() {
  return [...document.querySelectorAll('.panel input[type="file"]')].filter(
    (input) => !input.closest('[data-stage-skip]')
  )
}

function giveFiles(input, files) {
  const list = new DataTransfer()
  for (const file of [...files].slice(0, input.multiple ? files.length : 1))
    list.items.add(file)
  input.files = list.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function previews(files) {
  if (files.length === 1) return preview(files[0])
  return el(
    'div',
    { class: `cs-previews n${Math.min(files.length, 4)}` },
    ...files.slice(0, 4).map(preview)
  )
}

const previewUrls = new Map()

function previewUrl(file) {
  let url = previewUrls.get(file)
  if (!url) {
    url = URL.createObjectURL(file)
    previewUrls.set(file, url)
  }
  return url
}

/** Forgets inputs that left the page, and releases the preview of each file no input holds any more. */
function release(picked) {
  for (const input of picked.keys())
    if (!input.isConnected) picked.delete(input)
  const held = new Set([...picked.values()].flat())
  for (const [file, url] of previewUrls)
    if (!held.has(file)) {
      URL.revokeObjectURL(url)
      previewUrls.delete(file)
    }
}

function muted(video, quiet) {
  video.muted = quiet
  video.defaultMuted = quiet
  return video
}

function smallPreview(file) {
  if (file.type.startsWith('video/'))
    return muted(
      el('video', {
        src: previewUrl(file),
        preload: 'metadata',
        playsinline: true
      }),
      true
    )
  if (file.type.startsWith('image/'))
    return el('img', { src: previewUrl(file), alt: '' })
  return null
}

function preview(file) {
  if (file.type.startsWith('video/'))
    return muted(
      el('video', {
        src: previewUrl(file),
        playsinline: true,
        autoplay: true,
        loop: true
      }),
      true
    )
  if (file.type.startsWith('image/'))
    return el('img', { src: previewUrl(file), alt: file.name })
  return el('span', { class: 'cs-file' }, file.name)
}

function thumbOf(run) {
  if (run.state === 'waiting')
    return el('span', { class: 'cs-spin', 'aria-hidden': 'true' })
  if (run.state === 'failed' && run.stopped)
    return el(
      'span',
      { class: 'cs-thumb-stopped', role: 'img', 'aria-label': t('stageStopped') },
      icon('circleStop', 16)
    )
  if (run.state === 'failed')
    return el('span', { class: 'cs-thumb-note' }, t('stageFailed'))
  if (run.thumb) return el('img', { src: run.thumb, alt: '' })
  const media =
    run.view?.querySelector('[data-stage-thumb]') ??
    run.view?.querySelector('.cmp .after') ??
    run.view?.querySelector('img, video')
  if (!media)
    return el(
      'span',
      { class: 'cs-thumb-note' },
      run.thumbLabel ?? t('stageResult')
    )
  if (media.tagName === 'VIDEO')
    return muted(
      el('video', {
        src: media.currentSrc || media.src,
        preload: 'metadata',
        playsinline: true
      }),
      true
    )
  return el('img', { src: media.currentSrc || media.src, alt: '' })
}

function currentStep(live) {
  const on = live?.querySelector('.stages li.on')
  const label = on?.querySelector('span:nth-child(2)')?.textContent?.trim()
  return (
    label ||
    live?.querySelector('.live-head b')?.textContent?.trim() ||
    t('stageWorking')
  )
}

function stepPlace(live) {
  const steps = [...(live?.querySelectorAll('.stages li') ?? [])]
  const at = steps.findIndex((step) => step.classList.contains('on'))
  return at < 0 ? {} : { stepIndex: at + 1, stepCount: steps.length }
}

function failedBecause(run) {
  const memory = run.view
    ?.querySelector('.memory-fail h2')
    ?.textContent?.trim()
  if (memory) return memory
  return typeof run.why === 'string' ? run.why.trim() : ''
}

const DESKTOP_PLACES = new Set(['cloud', 'local'])
const MAX_DESKTOP_RUNS = 20

const queued = (live) =>
  !!live?.querySelector('.stages [data-stage="queue"].on')

const RAN_ON_KEY = `apps:ran-on:${location.pathname}`

function savedBuilds() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RAN_ON_KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

function saveBuilds(builds) {
  try {
    sessionStorage.setItem(RAN_ON_KEY, JSON.stringify(builds))
  } catch {}
}

const ranOn = new Map()

function noteRanOn(run) {
  const saved = savedBuilds()
  const build =
    saved[run.id] ??
    (run.created >= PAGE_START && run.where !== 'cloud' ? runBuild() : null)
  ranOn.set(run.id, build)
  if (build && saved[run.id] !== build) saveBuilds({ ...saved, [run.id]: build })
}

function forgetRanOn(...ids) {
  if (!ids.length) return
  for (const id of ids) ranOn.delete(id)
  const saved = savedBuilds()
  const gone = ids.filter((id) => id in saved)
  if (!gone.length) return
  for (const id of gone) delete saved[id]
  saveBuilds(saved)
}

const waitingText = (run, short) =>
  (queued(run?.live) && waitingFor(ranOn.get(run?.id), short)) || null

function stepOf(run, short = false) {
  return waitingText(run, short) || currentStep(run?.live)
}

function nameQueueStep(live, waiting) {
  const label = live?.querySelector(
    '.stages [data-stage="queue"] span:nth-child(2)'
  )
  if (!label) return
  if (waiting) {
    label.dataset.ownLabel ??= label.textContent
    label.textContent = waiting
  } else if (label.dataset.ownLabel != null) {
    label.textContent = label.dataset.ownLabel
    delete label.dataset.ownLabel
  }
}

let toastTitles = 0

function liveFraction(live) {
  const width = parseFloat(
    live?.querySelector('.live-total i')?.style.width ?? ''
  )
  return Number.isFinite(width) ? Math.min(Math.max(width / 100, 0), 1) : 0
}

const MAX_REMOVES = 100

function nearestInput(start) {
  let node = start
  while (node && !node.classList.contains('panel')) {
    const input = node.querySelector('input[type="file"]:not([data-stage-skip])')
    if (input) return input
    node = node.parentElement
  }
  return null
}

export function createStage({
  root,
  empty,
  editor,
  inputPictures,
  onSelect,
  assets
}) {
  const stage = el('div', { class: 'cs-stage' })
  const strip = el('div', {
    class: 'cs-strip',
    role: 'listbox',
    'aria-label': t('stageSession')
  })
  const seeAll =
    typeof assets === 'function'
      ? el(
          'button',
          { class: 'cs-all', type: 'button', onclick: assets },
          t('stageSeeAll')
        )
      : null
  const clearLabel = el('span', {}, t('stageClear'))
  const clear = el(
    'button',
    { class: 'cs-clear', type: 'button', hidden: true },
    icon('x', 16),
    clearLabel
  )
  const actions = el('div', { class: 'cs-foot-actions' }, clear, seeAll)
  const foot = el('div', { class: 'cs-foot' }, strip, actions)
  if (typeof ResizeObserver === 'function')
    new ResizeObserver(() => {
      foot.style.setProperty('--cs-foot-actions', `${actions.offsetWidth}px`)
      foot.classList.toggle('has-actions', actions.offsetWidth > 0)
    }).observe(actions)
  window.addEventListener('comfyappscopy', () => {
    strip.setAttribute('aria-label', t('stageSession'))
    clearLabel.textContent = t('stageClear')
    if (seeAll) seeAll.textContent = t('stageSeeAll')
  })
  const toasts = el('div', { class: 'cs-toasts', 'aria-live': 'polite' })
  root.classList.add('cs')
  root.replaceChildren(stage, foot)
  document.body.append(toasts)

  const picked = new Map()
  let runs = []
  let selected = null
  let showingInput = !editor

  function inputView() {
    const inputs = fileInputs()
    if (!inputs.length)
      return typeof empty === 'function' ? empty() : (empty ?? null)
    const zones = inputs.map((input) => {
      const files = picked.get(input) ?? []
      const zone = el(
        'label',
        { class: `cs-drop${files.length ? ' has' : ''}` },
        files.length ? previews(files) : null,
        el(
          'span',
          { class: 'cs-drop-text' },
          files.length ? null : dropIcon(kindOf(input)),
          el(
            'b',
            {},
            files.length
              ? t('stageReplace', { label: labelOf(input).toLowerCase() })
              : labelOf(input)
          ),
          el(
            'small',
            {},
            files.length ? files.map((f) => f.name).join(', ') : hintOf(input)
          )
        )
      )
      zone.addEventListener('click', (e) => {
        e.preventDefault()
        input.click()
      })
      zone.addEventListener('dragover', (e) => {
        e.preventDefault()
        zone.classList.add('over')
      })
      zone.addEventListener('dragleave', () => zone.classList.remove('over'))
      zone.addEventListener('drop', (e) => {
        e.preventDefault()
        zone.classList.remove('over')
        if (e.dataTransfer?.files?.length)
          giveFiles(input, e.dataTransfer.files)
      })
      return zone
    })
    return el(
      'div',
      { class: `cs-inputs n${Math.min(zones.length, 4)}` },
      ...zones
    )
  }

  function waitNotes(run) {
    const [time, ...notes] = run.wait?.() ?? []
    return el(
      'div',
      {},
      time ? el('b', {}, time) : null,
      notes.map((note) => el('p', {}, note))
    )
  }

  function waitingView(run) {
    return el(
      'div',
      { class: 'cs-wait' },
      el('span', { class: 'cs-spin', 'aria-hidden': 'true' }),
      el('b', {}, waitTitle(run)),
      inLine(run) ? el('div') : waitNotes(run)
    )
  }

  function drawStage() {
    if (editor) {
      if (stage.firstChild !== editor) stage.replaceChildren(editor)
      return
    }
    const run = !showingInput && runs.find((r) => r.id === selected)
    drawFoot()
    if (!run)
      stage.replaceChildren(el('div', { class: 'cs-view' }, inputView()))
    else if (run.state === 'waiting') stage.replaceChildren(waitingView(run))
    else
      stage.replaceChildren(
        el(
          'div',
          { class: `cs-view${run.view?.children.length > 1 ? ' many' : ''}` },
          run.view
        )
      )
  }

  function inputTile() {
    const filled = filledInputs()
    const thumbs = [
      ...filled.flatMap((input) => picked.get(input) ?? []).map(smallPreview),
      ...(inputPictures?.() ?? []).map((src) => el('img', { src, alt: '' }))
    ].filter(Boolean)
    const show = el(
      'button',
      {
        class: 'cs-input',
        type: 'button',
        role: 'option',
        'aria-selected': String(showsInput()),
        'data-stage-key': 'input',
        onclick: () => showInput()
      },
      el(
        'span',
        { class: 'cs-input-thumbs', 'aria-hidden': 'true' },
        ...(thumbs.length
          ? thumbs.slice(0, 3)
          : [el('span', { class: 'cs-input-empty' }, icon('imageUp', 16))])
      ),
      thumbs.length > 1 ? t('stageInputs') : t('stageInput')
    )
    const remove =
      filled.length > 0 &&
      el(
        'button',
        {
          class: 'cs-input-remove',
          type: 'button',
          title: t('stageClear'),
          tabindex: '-1',
          'aria-hidden': 'true',
          onclick: clearAll
        },
        icon('x', 12)
      )
    return el('span', { class: 'cs-input-tile' }, show, remove || null)
  }

  function drawStrip() {
    const focused = strip.contains(document.activeElement)
      ? document.activeElement.dataset.stageKey
      : null
    strip.replaceChildren(
      inputTile(),
      ...runs.map((run) =>
        el(
          'button',
          {
            class: `cs-thumb ${run.state}${inLine(run) ? ' queued' : ''}${run.stopped ? ' stopped' : ''}`,
            type: 'button',
            role: 'option',
            'aria-selected': String(!showingInput && run.id === selected),
            'data-stage-key': run.id,
            title: run.title ?? '',
            onclick: () => select(run.id)
          },
          thumbOf(run)
        )
      )
    )
    if (focused)
      [...strip.querySelectorAll('[data-stage-key]')]
        .find((tile) => tile.dataset.stageKey === focused)
        ?.focus()
    drawFoot()
  }

  function showsInput() {
    return showingInput || !runs.some((r) => r.id === selected)
  }

  function drawFoot() {
    clear.hidden = !showsInput() || !filledInputs().length
  }

  const toastNodes = new Map()
  const removing = new Set()
  let refocus = null
  let toastOpen = false
  let reported = ''
  function desktopRun(run) {
    const base = { id: run.id, where: run.where, startedAt: run.created }
    if (run.state === 'failed' && run.stopped)
      return {
        ...base,
        state: 'stopped',
        ...(run.endedAt ? { endedAt: run.endedAt } : {})
      }
    if (run.state === 'failed') {
      const why = failedBecause(run)
      return { ...base, state: 'failed', ...(why ? { step: why } : {}) }
    }
    if (run.state !== 'waiting') return { ...base, state: run.state }
    const going = {
      ...base,
      step: waitTitle(run, true),
      canStop: !!stopButton(run)
    }
    if (inLine(run) || queued(run.live)) return { ...going, state: 'queued' }
    return {
      ...going,
      state: 'running',
      ...stepPlace(run.live),
      progress: Math.round(liveFraction(run.live) * 100) / 100
    }
  }
  function reportRuns() {
    const desk = window.comfyDesktopRuns
    if (typeof desk?.reportRun !== 'function') return
    const list = runs
      .filter((run) => DESKTOP_PLACES.has(run.where))
      .slice(0, MAX_DESKTOP_RUNS)
      .map(desktopRun)
    const state = { running: toastNodes.size > 0, runs: list }
    const key = JSON.stringify(state)
    if (key === reported || (!reported && !state.running && !list.length))
      return
    reported = key
    desk.reportRun(state)
  }
  window.comfyDesktopRuns?.onStopRequested?.((id) => {
    stopRun(id)
    reportRuns()
  })
  function drawToasts() {
    const waiting = runs.filter((r) => r.state === 'waiting' && r.live)
    const [now, ...next] = [...waiting].sort((a, b) => a.created - b.created)
    for (const [id, node] of toastNodes)
      if (id !== now?.id) {
        node.remove()
        toastNodes.delete(id)
      }
    const gone = [...ranOn.keys()].filter(
      (id) => !waiting.some((r) => r.id === id)
    )
    forgetRanOn(...gone)
    for (const run of waiting) if (!ranOn.has(run.id)) noteRanOn(run)
    if (!now) toastOpen = false
    for (const run of now ? [now] : []) {
      let node = toastNodes.get(run.id)
      if (!node) {
        const title = el('b', {
          class: 'cs-toast-title',
          id: `cs-toast-title-${++toastTitles}`
        })
        const bar = el(
          'span',
          {
            class: 'cs-toast-bar',
            role: 'progressbar',
            'aria-labelledby': title.id,
            'aria-valuemin': '0',
            'aria-valuemax': '100'
          },
          el('i')
        )
        const toggle = el(
          'button',
          {
            class: 'cs-toast-toggle',
            type: 'button',
            'aria-expanded': String(toastOpen)
          },
          toastOpen ? t('stageHide') : t('stageDetails')
        )
        const cancel = el(
          'button',
          { class: 'cs-toast-cancel', type: 'button', hidden: true },
          t('stageCancel')
        )
        cancel.addEventListener('click', () => {
          if (!stopRun(run.id)) return
          cancel.disabled = true
          cancel.textContent = t('stageStopping')
        })
        const more = el('span', { class: 'cs-toast-more', hidden: true })
        const body = el(
          'div',
          { class: 'cs-toast-body', hidden: !toastOpen },
          el('div', { class: 'cs-toast-live' }),
          el('div', { class: 'cs-toast-next' })
        )
        node = el(
          'div',
          { class: 'cs-toast', role: 'status' },
          el(
            'div',
            { class: 'cs-toast-head' },
            el('span', { class: 'cs-spin', 'aria-hidden': 'true' }),
            title,
            more,
            cancel,
            toggle
          ),
          body,
          bar
        )
        toggle.addEventListener('click', () => {
          const open = body.hidden
          toastOpen = open
          body.hidden = !open
          toggle.setAttribute('aria-expanded', String(open))
          toggle.textContent = open ? t('stageHide') : t('stageDetails')
        })
        toastNodes.set(run.id, node)
        toasts.append(node)
      }
      const live = node.querySelector('.cs-toast-live')
      if (live.firstChild !== run.live) live.replaceChildren(run.live)
      drawNext(node, next)
    }
    tick()
  }

  function stopButton(run) {
    const stop = run?.live?.querySelector('.live-stop:not([hidden])')
    return stop && !stop.hasAttribute('disabled') ? stop : null
  }

  function stopRun(id) {
    const stop = stopButton(runs.find((r) => r.id === id))
    if (!stop) return false
    stop.click()
    return true
  }

  function drawNext(node, next) {
    const more = node.querySelector('.cs-toast-more')
    more.hidden = !next.length
    more.textContent = `+${next.length}`
    more.title = t('stageMoreWaiting', { count: next.length })
    const list = node.querySelector('.cs-toast-next')
    const stoppable = (run) => !!run.live?.querySelector('.live-stop:not([hidden])')
    const refused = (run) => removing.has(run.id) && !!stopButton(run)
    const key = next
      .map((r) => [r.id, r.title ?? '', stoppable(r), refused(r)].join('\u0001'))
      .join('\u0002')
    if (list.dataset.key === key) return
    list.dataset.key = key
    for (const id of removing)
      if (!next.some((r) => r.id === id && !refused(r))) removing.delete(id)
    list.replaceChildren(
      ...(next.length
        ? [el('p', { class: 'cs-toast-label' }, t('stageUpNext'))]
        : []),
      ...next.map((run, place) => {
        const remove = stoppable(run)
          ? el(
              'button',
              {
                type: 'button',
                class: 'ds-button cs-toast-remove',
                'data-variant': 'muted-textonly',
                'data-size': 'icon',
                disabled: removing.has(run.id),
                title: t('stageRemoveFromLine')
              },
              icon('x', 14),
              el('span', { class: 'cs-toast-remove-name' }, t('stageRemoveFromLine'))
            )
          : null
        remove?.addEventListener('click', () => {
          const focused = document.activeElement === remove
          if (!stopRun(run.id)) return
          removing.add(run.id)
          remove.setAttribute('disabled', '')
          if (focused) refocus = place
        })
        return el(
          'div',
          { class: 'cs-toast-row', 'data-run': run.id },
          el(
            'span',
            { class: 'cs-toast-what' },
            el('span', { class: 'cs-toast-name' }, run.title || ''),
            el('span', { class: 'cs-toast-step' })
          ),
          remove
        )
      })
    )
    if (refocus === null) return
    const removes = list.querySelectorAll('.cs-toast-remove:not([disabled])')
    const target =
      removes[Math.min(refocus, removes.length - 1)] ??
      node.querySelector('.cs-toast-toggle')
    refocus = null
    target?.focus()
  }

  function inLine(run) {
    return run?.state === 'waiting' && !!run.inLine?.()
  }

  function waitTitle(run, short = false) {
    if (!inLine(run)) return stepOf(run, short)
    return t(run.inLine() === 'build' ? 'stageInLineBuild' : 'stageInLine')
  }

  function tick() {
    for (const [id, node] of toastNodes) {
      const run = runs.find((r) => r.id === id)
      const waiting = waitingText(run, true)
      nameQueueStep(run?.live, waiting)
      const step = waiting || currentStep(run?.live)
      const progress = liveFraction(run?.live)
      node.querySelector('.cs-toast-title').textContent = step
      const bar = node.querySelector('.cs-toast-bar')
      bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)))
      bar.querySelector('i').style.transform = `scaleX(${progress.toFixed(3)})`
      const cancel = node.querySelector('.cs-toast-cancel')
      cancel.hidden = !run?.live?.querySelector('.live-stop:not([hidden])')
      if (cancel.disabled && stopButton(run)) {
        cancel.disabled = false
        cancel.textContent = t('stageCancel')
      }
      for (const row of node.querySelectorAll('.cs-toast-row')) {
        const queued = runs.find((r) => r.id === row.dataset.run)
        row.querySelector('.cs-toast-step').textContent = waitTitle(queued, true)
      }
    }
    for (const tile of strip.querySelectorAll('.cs-thumb.waiting'))
      tile.classList.toggle(
        'queued',
        inLine(runs.find((r) => r.id === tile.dataset.stageKey))
      )
    const wait = stage.querySelector('.cs-wait')
    const run = runs.find((r) => r.id === selected)
    if (wait && run?.state === 'waiting') {
      wait.querySelector('b').textContent = waitTitle(run)
      const notes = inLine(run) ? el('div') : waitNotes(run)
      if (notes.textContent !== wait.lastChild.textContent)
        wait.lastChild.replaceWith(notes)
    }
    reportRuns()
  }
  setInterval(tick, 500)

  function select(id) {
    selected = id
    showingInput = false
    const run = runs.find((r) => r.id === id)
    if (editor && run) onSelect?.(run)
    drawStage()
    drawStrip()
  }

  function draw(next) {
    const known = new Set(runs.map((r) => r.id))
    runs = [...next].sort((a, b) => b.created - a.created)
    const fresh = runs.find((r) => !known.has(r.id))
    if (
      fresh &&
      known.size + 1 >= runs.length &&
      fresh.created >= Date.now() - 60_000
    ) {
      selected = fresh.id
      showingInput = false
    }
    forgetRanOn(...runs.filter((r) => r.state !== 'waiting').map((r) => r.id))
    if (selected && !runs.some((r) => r.id === selected)) selected = null
    if (!selected && !showingInput && runs[0]) selected = runs[0].id
    drawStage()
    drawStrip()
    drawToasts()
  }

  function showInput() {
    showingInput = true
    drawStage()
    drawStrip()
  }

  let keeping = false
  function keepView(redraw) {
    keeping = true
    try {
      redraw()
    } finally {
      keeping = false
    }
  }

  function remember(given, files) {
    const input = given?.dataset.stageFor
      ? document.getElementById(given.dataset.stageFor)
      : given
    if (!input || input.closest('[data-stage-skip]')) return
    const list = [...(files ?? [])]
    if (!list.length) {
      picked.delete(input)
      if (showingInput || !runs.some((r) => r.id === selected)) drawStage()
    } else {
      const next = input.multiple ? list : list.slice(0, 1)
      picked.set(input, next)
      if (!editor && (showingInput || !keeping)) showInput()
    }
    drawStrip()
    release(picked)
  }

  const resumed = new Set(readResumed())
  function resume(take) {
    if (take?.state !== 'waiting' || resumed.has(take.id)) return
    resumed.add(take.id)
    try {
      sessionStorage.setItem(RESUMED_KEY, JSON.stringify([...resumed]))
    } catch {}
  }
  /** Notes every take still running in a stored history, before the page recovers any of them, so one it marks failed (closed during setup or upload) stays on the stage with its Again. */
  function unfinished(takes) {
    for (const take of takes) resume(take)
  }
  /** Whether a stored take goes on the stage: one made this session, one still running when a page in this session read it (and what it ends as), or any take when there is no See all assets to reach older ones from. */
  function shows(take) {
    resume(take)
    return !seeAll || inSession(take) || resumed.has(take?.id)
  }

  function filledInputs() {
    return [...picked]
      .filter(([input, files]) => input.isConnected && files.length)
      .map(([input]) => input)
  }

  function removesOf(input) {
    return [...document.querySelectorAll('.panel [data-media-remove]')].filter(
      (remove) => nearestInput(remove) === input
    )
  }

  function clearAll() {
    const pressed = new Set()
    let input = filledInputs().at(-1)
    while (input && pressed.size < MAX_REMOVES) {
      const remove = removesOf(input).find((button) => !pressed.has(button))
      if (remove) {
        pressed.add(remove)
        remove.click()
      } else remember(input, [])
      input = filledInputs().at(-1)
    }
  }

  clear.addEventListener('click', clearAll)

  window.addEventListener(
    'click',
    (e) => {
      const remove = e.target.closest?.('.panel [data-media-remove]')
      const input = remove && nearestInput(remove)
      if (input && !input.multiple) setTimeout(() => remember(input, []))
    },
    true
  )
  window.addEventListener(
    'click',
    (e) => {
      if (e.target.closest?.('.panel .media-shown > img') && !showsInput())
        showInput()
    },
    true
  )

  drawStage()
  drawStrip()
  return { draw, select, showInput, remember, keepView, shows, unfinished }
}
