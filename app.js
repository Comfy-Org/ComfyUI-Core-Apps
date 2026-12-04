import { pickRunner } from './lib/runner.js'
import {
  widget,
  knowsWidget,
  viewerFor,
  NeedsNewerPage
} from './lib/registry.js'
import { versionsStore } from './lib/versions.js'
import {
  priceRun,
  creditsAmount,
  creditsText,
  dollarsText,
  GPU_CREDITS_PER_SECOND
} from './lib/estimate.js'
import { evaluatePrice, onAuthChange } from './lib/hub-session.js'
import { t } from './lib/copy.js'
import { payLink } from './lib/credits.js'
import { blockWords, reportBlock, watchCloud } from './lib/cloud-check.js'
import { runFailed, runFinished, track } from './lib/track.js'
import * as coverPlayer from './lib/covers.js'

const FORMAT = 1
const GIVE_UP_MS = 24 * 60 * 60 * 1000

const runner = pickRunner()
const view = document.getElementById('view')
const account = document.getElementById('account')
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

let apps = []
let stopCovers = []
let auth = { signedIn: false }
let owner = null
let ownerKey
const knownIds = new Set()

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v)
  }
  node.append(...children.filter((c) => c != null))
  return node
}

async function readApps() {
  const list = await fetch('/apps/apps.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
  return Array.isArray(list)
    ? list.filter((a) => Array.isArray(a.steps) || typeof a.page === 'string')
    : null
}

async function refreshAuth() {
  auth = await runner.authState().catch(() => ({ signedIn: false }))
  const now = await runner.scope().catch(() => null)
  const changed = ownerKey !== undefined && JSON.stringify(now) !== ownerKey
  owner = now
  ownerKey = JSON.stringify(now)
  renderAccount()
  document.dispatchEvent(new Event('auth-changed'))
  if (changed) {
    const was = leave
    leave = null
    was?.()
    forget()
    await route()
  }
}

async function signIn() {
  auth = await runner.signIn()
  renderAccount()
  document.dispatchEvent(new Event('auth-changed'))
  return auth.signedIn
}

function renderAccount() {
  account.replaceChildren()
  if (auth.signedIn) {
    account.append(
      el(
        'span',
        { class: 'who', 'data-testid': 'signed-in-as' },
        auth.who ?? t('signedIn')
      )
    )
  } else {
    account.append(
      el('span', {}, t('notSignedIn')),
      el(
        'button',
        { class: 'btn', 'data-testid': 'sign-in', onclick: () => signIn() },
        t('signIn')
      )
    )
  }
}

const BADGE_STYLES = new Set(['crown', 'chip', 'label'])
const MOST_BADGES = 4

function badgeWords(text) {
  const en = typeof text?.en === 'string' ? text.en.trim() : ''
  const zh = text?.['zh-CN']
  const local =
    document.documentElement.lang.startsWith('zh') && typeof zh === 'string'
      ? zh.trim()
      : ''
  return en && (local || en)
}

function cardBadges(app) {
  const shown = (Array.isArray(app.badges) ? app.badges : [])
    .filter((b) => BADGE_STYLES.has(b?.style) && badgeWords(b.text))
    .slice(0, MOST_BADGES)
  if (!shown.length) return { badges: null, about: [] }
  const about = []
  const badges = shown.map((b, i) => {
    const text = badgeWords(b.text)
    const description = badgeWords(b.description)
    const crown = b.style === 'crown'
    const id = `badge-${app.id}-${i}`
    if (description) about.push(el('span', { id, hidden: true }, description))
    return el(
      'span',
      {
        class: `badge badge-${b.style}`,
        title: description || null,
        role: crown ? 'img' : null,
        'aria-label': crown ? text : null,
        'data-testid': 'badge'
      },
      crown ? '\u265B' : text
    )
  })
  return { badges: el('div', { class: 'badges' }, ...badges), about }
}

function stopListCovers() {
  for (const stop of stopCovers) stop()
  stopCovers = []
}

function renderList() {
  stopListCovers()
  const fresh = knownIds.size > 0
  const covers = []
  const cards = apps.map((app) => {
    const cover = el('div', { class: 'cover' })
    const { badges, about } = cardBadges(app)
    if (badges) cover.append(badges)
    cover.style.setProperty('--a', app.accent?.[0] ?? '#444')
    cover.style.setProperty('--b', app.accent?.[1] ?? '#666')
    const stop = coverPlayer.playCovers?.(cover, app, {
      still: reducedMotion.matches
    })
    if (stop) covers.push(stop)
    const isNew = fresh && !knownIds.has(app.id)
    return el(
      'a',
      {
        class: `card${isNew ? ' new' : ''}`,
        href: app.page ?? `#/${app.id}`,
        'data-testid': `app-${app.id}`,
        'aria-describedby': about.map((note) => note.id).join(' ') || null
      },
      cover,
      el('h3', {}, app.title),
      el('p', {}, app.blurb),
      ...about
    )
  })
  stopCovers = covers
  for (const app of apps) knownIds.add(app.id)
  const mine = el('section', {
    class: 'mine',
    'data-testid': 'recent',
    hidden: true
  })
  view.replaceChildren(
    el(
      'p',
      { class: 'intro' },
      t('intro')
    ),
    el('div', { class: 'grid' }, ...cards),
    mine,
    ...[exploreFeed()].filter(Boolean)
  )
  drawRecent(mine)
}

const remixHref = (app, ex) =>
  app.page
    ? `${app.page}?example=${encodeURIComponent(ex.id)}`
    : `#/${app.id}?example=${encodeURIComponent(ex.id)}`

const onScreen = new IntersectionObserver(
  (seen) => {
    for (const e of seen) {
      if (e.isIntersecting) e.target.play().catch(() => {})
      else e.target.pause()
    }
  },
  { rootMargin: '200px' }
)
function exampleMedia(ex) {
  if (ex.kind !== 'video')
    return el('img', { src: ex.src, alt: '', loading: 'lazy' })
  const v = el('video', {
    src: ex.src,
    poster: ex.poster ?? '',
    muted: true,
    loop: true,
    playsinline: true,
    preload: 'metadata'
  })
  v.muted = true
  onScreen.observe(v)
  return v
}
function exampleCard(app, ex, { showApp = false } = {}) {
  const card = el(
    'figure',
    {
      class: `ex${ex.kind === 'video' ? ' is-video' : ''}`,
      'data-testid': `example-${app.id}-${ex.id}`
    },
    el(
      'div',
      { class: 'ex-shot' },
      exampleMedia(ex),
      showApp ? el('span', { class: 'ex-tag' }, app.title) : null,
      el(
        'a',
        {
          class: 'btn ex-remix',
          href: remixHref(app, ex),
          'data-testid': `remix-${app.id}-${ex.id}`
        },
        t('remix')
      )
    ),
    el(
      'figcaption',
      {},
      el('b', {}, ex.title),
      ex.made ? el('span', { class: 'hint' }, ex.made) : null
    )
  )
  return card
}

function exploreFeed() {
  const lists = apps.map((a) =>
    (a.examples ?? []).map((ex) => ({ app: a, ex }))
  )
  const mixed = []
  for (let i = 0; lists.some((l) => l[i]); i++)
    for (const l of lists) if (l[i]) mixed.push(l[i])
  if (!mixed.length) return null
  return el(
    'section',
    { class: 'explore', 'data-testid': 'explore' },
    el(
      'h3',
      {},
      t('explore'),
      el('span', { class: 'hint' }, ` ${t('exploreHint')}`)
    ),
    el(
      'div',
      { class: 'ex-grid' },
      ...mixed.map(({ app, ex }) => exampleCard(app, ex, { showApp: true }))
    )
  )
}

async function drawRecent(box) {
  const made = []
  for (const app of apps.filter((a) => Array.isArray(a.steps) && !a.page)) {
    const data = await runner.readIndex(app.id, owner).catch(() => null)
    for (const [stepId, s] of Object.entries(data?.steps ?? {})) {
      for (const v of s.versions ?? []) {
        if (!v.ok) continue
        const pic = Object.values(v.outputs ?? {}).find(
          (o) => (o.kind === 'image' || o.kind === 'video') && o.path
        )
        if (pic) made.push({ app, stepId, v, pic })
      }
    }
  }
  if (!made.length) return
  made.sort((a, b) =>
    String(b.v.created ?? '').localeCompare(String(a.v.created ?? ''))
  )
  const tiles = made.slice(0, 8).map(({ app, v, pic }) => {
    const shot = el('div', { class: 'ex-shot' })
    urlOf(pic)
      .then((src) =>
        shot.replaceChildren(
          pic.kind === 'video'
            ? el('video', {
                src: `${src}#t=0.5`,
                muted: true,
                preload: 'metadata',
                playsinline: true
              })
            : el('img', { src, alt: '' })
        )
      )
      .catch(() => {})
    const card = el(
      'a',
      { class: 'ex', href: `#/${app.id}` },
      shot,
      el(
        'figcaption',
        {},
        el('b', {}, app.title),
        el('span', { class: 'hint' }, whenOf(v.created))
      )
    )
    card.addEventListener('mouseenter', () =>
      card
        .querySelector('video')
        ?.play()
        .catch(() => {})
    )
    card.addEventListener('mouseleave', () =>
      card.querySelector('video')?.pause()
    )
    return card
  })
  box.replaceChildren(
    el('h3', {}, t('recent')),
    el('div', { class: 'ex-grid small' }, ...tiles)
  )
  box.hidden = false
}

const whenOf = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      })
}

function savedLine(saved) {
  if (!saved) return null
  return el(
    'div',
    { class: 'saved', 'data-testid': 'saved' },
    el('span', { title: saved }, runner.describe(saved)),
    el(
      'button',
      {
        class: 'btn ghost sm',
        type: 'button',
        'data-testid': 'show-in-folder',
        onclick: () => runner.reveal(saved, owner)
      },
      runner.revealLabel
    )
  )
}

function callsFor(app) {
  const calls = [
    'getAuthState',
    'signIn',
    'run',
    'getRun',
    'getOutput',
    'readSaved',
    'showInFolder',
    'saveVersions',
    'readVersions'
  ]
  const steps = app.steps
  if (
    steps.some(
      (s) =>
        (s.inputs ?? []).some(
          (i) => i.kind === 'image' || i.kind === 'images'
        ) || s.view
    )
  )
    calls.push('uploadFile')
  if (
    steps.some(
      (s) =>
        s.view ||
        (s.outputs ?? []).some((o) => o.widget || o.from.endsWith('.text'))
    )
  )
    calls.push('saveFile')
  if (
    steps.some((s) =>
      (s.inputs ?? []).some((i) => (i.options ?? []).some((o) => o.price?.node))
    )
  )
    calls.push('getNodePrice')
  return calls
}
const unknownWidgets = (app) =>
  app.steps
    .flatMap((s) => [s.view?.widget, ...(s.outputs ?? []).map((o) => o.widget)])
    .filter((w) => w && !knowsWidget(w))

function blocked(app) {
  if ((app.format ?? 1) > FORMAT || unknownWidgets(app).length)
    return t('needsNewerPage')
  if (runner.lacks(callsFor(app)).length) return t('updateDesktop')
  return null
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const message = (err) => String(err?.message ?? err)
const stubbed = () => localStorage.getItem('apps:stub') === '1'

function pick(values, dotted, index) {
  let v = values
  for (const k of dotted.split('.')) {
    if (v == null) return undefined
    if (Array.isArray(v) && index != null && !/^\d+$/.test(k)) v = v[index]
    v = v?.[k]
  }
  return v
}
const matches = (when, values) =>
  Object.entries(when ?? {}).every(([k, v]) => {
    const x = pick(values, k)
    return x === v || (Array.isArray(v) && v.includes(x))
  })
async function thumbOf(url, height = 96) {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.height = height
  c.width = Math.round((img.naturalWidth / img.naturalHeight) * height)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.7)
}
function fillRefs(node, values, index) {
  if (typeof node === 'string') {
    const whole = node.match(/^\{\{([\w.]+)\}\}$/)
    if (whole) return pick(values, whole[1], index)
    return node.replace(/\{\{([\w.]+)\}\}/g, (_, k) => {
      const v = pick(values, k, index)
      return typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v)
    })
  }
  if (Array.isArray(node)) return node.map((n) => fillRefs(n, values, index))
  if (node && typeof node === 'object')
    return Object.fromEntries(
      Object.entries(node).map(([k, v]) => [k, fillRefs(v, values, index)])
    )
  return node
}

function expand(workflow, values, index) {
  const out = {}
  const blocks = {}
  for (const [id, node] of Object.entries(workflow)) {
    if (!node.$each) continue
    const items = pick(values, node.$each) ?? []
    if (!Array.isArray(items) || !items.length)
      throw new Error(t('listEmpty', { list: node.$each }))
    let prev = node.start ? [node.start, 0] : null
    const outs = []
    items.forEach((item, i) => {
      const tpl = node.templates ? node.templates[item[node.kind]] : node.nodes
      if (!tpl)
        throw new Error(
          t('unknownKind', { kind: node.kind, name: item[node.kind] })
        )
      const local = new Set(Object.keys(tpl))
      const name = (n) => `${id}_${i}_${n}`
      const scope = { ...values, item, index: i, n: i + 1 }
      const outId = node.templates
        ? (node.out?.[item[node.kind]] ?? node.out)
        : node.out
      for (const [nid, n] of Object.entries(tpl)) {
        const filled = fillRefs(n, scope, i)
        for (const [k, v] of Object.entries(filled.inputs ?? {})) {
          if (!Array.isArray(v) || v.length !== 2 || typeof v[1] !== 'number')
            continue
          if (v[0] === '$prev') filled.inputs[k] = prev ? [prev[0], v[1]] : v
          else if (local.has(v[0])) filled.inputs[k] = [name(v[0]), v[1]]
        }
        out[name(nid)] = filled
      }
      prev = [name(outId), 0]
      outs.push(name(outId))
    })
    blocks[id] = outs
  }
  for (const [id, node] of Object.entries(workflow)) {
    if (node.$each) continue
    const { $all, ...rest } = node.inputs ?? {}
    const filled = fillRefs({ ...node, inputs: rest }, values, index)
    const inputs = {}
    if ($all)
      blocks[$all.block].forEach((nid, i) => {
        inputs[fillRefs($all.key, { index: i, n: i + 1 })] = [
          nid,
          $all.out ?? 0
        ]
      })
    for (const [k, v] of Object.entries(filled.inputs)) {
      if (Array.isArray(v) && blocks[v[0]] && typeof v[1] === 'number')
        inputs[k] = [blocks[v[0]].at(-1), v[1]]
      else inputs[k] = v
    }
    out[id] = { ...filled, inputs }
  }
  return out
}

function refsOf(outputs) {
  const refs = {}
  for (const o of outputs.filter((x) => x.text !== undefined)) {
    refs.text ??= o.text
    refs[o.node] ??= o.text
  }
  for (const o of outputs.filter((x) => x.ref)) {
    refs[o.kind] ??= o.ref
    refs[o.node] ??= o.ref
  }
  return refs
}

async function secondsOf(bytes) {
  const ctx = new OfflineAudioContext(1, 1, 44100)
  const buf = await ctx.decodeAudioData(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  )
  return buf.duration
}

async function priceOf(price) {
  if (!price) return null
  if (price.node) {
    const badge = await runner.nodePrice(price.node).catch(() => null)
    try {
      const p = JSON.parse(badge?.expr ?? '')
      if (p.type === 'usd')
        return {
          text: `$${p.usd.toFixed(2)}${price.per ? ` ${price.per}` : ''}`,
          from: 'Comfy Cloud'
        }
    } catch {}
  }
  if (price.usd != null)
    return {
      text: t('priceAbout', {
        price: `$${price.usd.toFixed(2)}${price.per ? ` ${price.per}` : ''}`
      }),
      from: 'estimate'
    }
  return null
}

const blobUrls = new Map()
const blobKey = (path, scope = owner) => JSON.stringify([scope, path])
async function urlOf(out) {
  if (out.url) return out.url
  const scope = owner
  const key = blobKey(out.path, scope)
  if (!blobUrls.has(key)) {
    let bytes
    try {
      bytes = await runner.readSaved(out.path, scope)
    } catch (err) {
      if (!out.file) throw err
      bytes = (await runner.getOutput(out.file)).bytes
    }
    if (!blobUrls.has(key))
      blobUrls.set(
        key,
        URL.createObjectURL(new Blob([bytes], { type: out.type || '' }))
      )
  }
  return blobUrls.get(key)
}
function forget() {
  for (const url of blobUrls.values()) URL.revokeObjectURL(url)
  blobUrls.clear()
  runner.forget()
}

let leave = null
const sending = new Map()
const sendingKey = (app, key) => JSON.stringify([app.id, key])

async function renderApp(app, exampleId) {
  const shut = (why) =>
    view.replaceChildren(
      el(
        'a',
        { class: 'back', href: '#/', 'data-testid': 'back' },
        t('allApps')
      ),
      el(
        'div',
        { class: 'blocked', 'data-testid': 'blocked' },
        el('h2', {}, app.title),
        el('p', {}, why)
      )
    )
  const why = blocked(app)
  if (why) {
    shut(why)
    return () => {}
  }
  const mine = owner
  const mineKey = ownerKey
  const held = sending.get(sendingKey(app, mineKey))
  if (held) {
    shut(t('stillSending'))
    let left = false
    held.then(() => !left && route())
    return () => {
      left = true
    }
  }
  const store = await versionsStore(runner, app, mine).catch(() => null)
  if (!store) {
    shut(t('historyUnreadable'))
    return () => {}
  }
  track('app_opened', { app: app.id })
  const multi = app.steps.length > 1
  const drafts = {}
  const views = {}
  let stepNow =
    app.steps.find((s) => s.id === store.pending?.step) ?? app.steps[0]
  let running = false
  let gone = false
  const settling = new Set()
  const alive = () => {
    if (gone) throw Object.assign(new Error('detached'), { detached: true })
  }
  const final = (err) => Object.assign(err, { final: true })
  const unsure = () =>
    Object.assign(new Error(t('lostAnswer')), { unsure: true })
  function guard(work) {
    const w = work()
    settling.add(w)
    w.finally(() => settling.delete(w)).catch(() => {})
    return w
  }

  const presetsOf = (step) =>
    (step.presets ?? []).map((p) => ({
      ...p,
      id: `preset:${p.id}`,
      ok: true,
      preset: true
    }))
  const versionsOf = (step) => [
    ...presetsOf(step),
    ...store.listVersions(step.id)
  ]
  function current(stepId) {
    const step = app.steps.find((s) => s.id === stepId)
    const all = versionsOf(step)
    const on = all.find((v) => v.id === store.chosen(stepId))
    return (
      on ??
      [...all].reverse().find((v) => v.ok && !v.preset) ??
      all.find((v) => v.ok) ??
      null
    )
  }
  function get(ref) {
    const [stepId, outId] = ref.split('.')
    const version = current(stepId)
    return {
      version,
      output: version?.outputs?.[outId] ?? version?.picks?.[outId] ?? null
    }
  }
  function chain(stepId, n = 8) {
    const step = app.steps.find((s) => s.id === stepId)
    const all = versionsOf(step)
    const out = []
    for (
      let v = current(stepId);
      v && out.length < n;
      v = all.find((x) => x.id === v.parent)
    )
      out.unshift(v)
    return out
  }
  const titleOf = (step, v) =>
    v.preset
      ? v.title
      : t('versionN', { word: step.versionWord ?? t('version'), n: v.n })
  function valuesOf(v, step) {
    if (!v) return {}
    const chosen = {}
    for (const input of step?.inputs ?? []) {
      const id = v.chose?.[input.id]
      if (input.kind !== 'choice' || input.from || id == null) continue
      Object.assign(
        chosen,
        { [input.id]: id },
        input.options.find((o) => (o.id ?? o.label) === id)?.values
      )
    }
    const outs = Object.fromEntries(
      Object.entries(v.outputs ?? {}).map(([k, o]) => [
        k,
        o.ref ?? o.text ?? o.value ?? o.items?.map((x) => x.ref)
      ])
    )
    const picks = Object.fromEntries(
      Object.entries(v.picks ?? {}).map(([k, p]) => [k, p.values ?? p.label])
    )
    return { ...chosen, ...v.inputs, ...outs, ...picks }
  }
  function earlier(step) {
    const out = {}
    for (const s of app.steps) {
      if (s === step) break
      out[s.id] = valuesOf(current(s.id), s)
    }
    return out
  }

  const strip = el('div', { class: 'steps' })
  const panel = el('div', { class: 'panel' })
  const stage = el('div', { class: 'result', 'data-testid': 'result' })
  const history = el('section', { class: 'history', 'data-testid': 'history' })
  const fromAccount = el('section', {
    class: 'history account-results',
    'data-testid': 'account-results',
    hidden: true
  })
  const examples = (app.examples ?? []).length
    ? el(
        'section',
        { class: 'explore', 'data-testid': 'examples' },
        el(
          'h3',
          {},
          t('examples'),
          el('span', { class: 'hint' }, ` ${t('examplesHint')}`)
        ),
        el(
          'div',
          { class: 'ex-grid' },
          ...app.examples.map((ex) => exampleCard(app, ex))
        )
      )
    : null
  view.replaceChildren(
    el(
      'a',
      { class: 'back', href: '#/', 'data-testid': 'back' },
      t('allApps')
    ),
    ...(multi ? [strip] : []),
    el(
      'div',
      { class: `app${multi || app.steps.some((s) => s.view) ? ' wide' : ''}` },
      panel,
      stage
    ),
    history,
    fromAccount,
    ...(examples ? [examples] : [])
  )

  function drawStrip() {
    strip.replaceChildren(
      ...app.steps.map((s, i) => {
        const v = current(s.id)
        return el(
          'button',
          {
            class: `step${s === stepNow ? ' on' : ''}`,
            type: 'button',
            'data-testid': `step-${s.id}`,
            onclick: () => go(s)
          },
          el('b', {}, `${i + 1}. ${s.title}`),
          el('span', {}, v?.ok ? titleOf(s, v) : t('notMadeYet'))
        )
      })
    )
  }

  function choiceButtons(input, options, chosenOf, onPick) {
    const buttons = options.map((opt) => {
      const b = el(
        'button',
        {
          class: `${chosenOf() === opt ? 'on' : ''}${opt.image ? ' thumb' : ''}`,
          type: 'button',
          disabled: !!opt.disabled,
          title: opt.disabled ?? opt.note ?? '',
          'data-testid': `choice-${input.id}-${opt.label}`,
          onclick: () => {
            onPick(opt)
            for (const x of buttons) x.classList.toggle('on', x === b)
          }
        },
        opt.image ? el('img', { src: opt.image, alt: '' }) : null,
        el('span', {}, opt.label),
        opt.disabled ? el('small', {}, opt.disabled) : null
      )
      if (opt.audio) {
        const audio = el('audio', { src: opt.audio, preload: 'none' })
        b.append(
          audio,
          el(
            'i',
            {
              class: 'play',
              title: t('hearIt'),
              onclick: (e) => {
                e.stopPropagation()
                audio.currentTime = 0
                audio.play()
              }
            },
            '▶'
          )
        )
      }
      if (opt.price) {
        const tag = el('small', { class: 'price' }, '…')
        b.append(tag)
        priceOf(opt.price).then((p) => {
          tag.textContent = p
            ? p.from === 'estimate'
              ? t('priceEstimate', { price: p.text })
              : p.text
            : ''
          tag.title = p
            ? p.from === 'estimate'
              ? t('estimateTitle')
              : t('cloudPriceTitle')
            : ''
        })
      }
      return b
    })
    return buttons
  }

  function fieldsFor(step) {
    const picked = {}
    const fields = []
    const d = (drafts[step.id] ??= {})
    const before = earlier(step)
    const areas = {}
    for (const input of step.inputs ?? []) {
      if (input.when && !matches(input.when, before)) continue
      if (input.kind === 'text') {
        const area = el('textarea', {
          'data-testid': `input-${input.id}`,
          placeholder: input.placeholder ?? ''
        })
        area.value =
          d[input.id] ??
          current(step.id)?.inputs?.[input.id] ??
          input.default ??
          ''
        if (input.chat) area.value = d[input.id] ?? ''
        area.addEventListener('input', () => {
          d[input.id] = area.value
        })
        areas[input.id] = area
        picked[input.id] = () => area.value.trim()
        if (input.chat)
          picked[input.id].clear = () => {
            area.value = ''
            d[input.id] = ''
          }
        fields.push(el('label', { class: 'field' }, input.label, area))
      } else if (input.kind === 'choice' && input.from) {
        const v = current(step.id)
        const list = (
          input.from
            .split('.')
            .reduce((x, k) => x?.[k], { [step.id]: valuesOf(v, step) }) ?? []
        ).map((t) => ({ label: String(t), values: String(t) }))
        let chosen = v?.picks?.[input.id]
        const own = el('input', {
          type: 'text',
          class: 'own',
          placeholder: input.own ?? t('typeOwn'),
          'data-testid': `own-${input.id}`
        })
        if (chosen && !list.some((o) => o.label === chosen.label))
          own.value = chosen.label
        const keep = (p) => {
          if (!v || v.preset) return
          v.picks = { ...(v.picks ?? {}), [input.id]: p }
          store.saveVersion(step.id, v).catch(() => say(t('notSaved'), true))
          drawStrip()
        }
        own.addEventListener('change', () => {
          if (!own.value.trim()) return
          for (const b of buttons) b.classList.remove('on')
          keep({ label: own.value.trim(), values: own.value.trim() })
        })
        const buttons = choiceButtons(
          input,
          list,
          () => list.find((o) => o.label === chosen?.label),
          (opt) => {
            chosen = opt
            own.value = ''
            keep({ label: opt.label, values: opt.values })
          }
        )
        picked[input.id] = () => chosen?.values ?? null
        if (!list.length) continue
        fields.push(
          el(
            'div',
            { class: 'field' },
            el('label', { class: 'field' }, input.label),
            el('div', { class: 'choices list' }, ...buttons),
            input.own ? own : null
          )
        )
      } else if (input.kind === 'choice') {
        const was = current(step.id)?.chose?.[input.id]
        let chosen =
          input.options.find(
            (o) => (o.id ?? o.label) === (d[input.id] ?? was)
          ) ?? input.options.find((o) => !o.disabled)
        picked[input.id] = () => chosen
        if (input.hidden) continue
        const buttons = choiceButtons(
          input,
          input.options,
          () => chosen,
          (opt) => {
            chosen = opt
            d[input.id] = opt.id ?? opt.label
          }
        )
        fields.push(
          el(
            'div',
            { class: 'field' },
            el('label', { class: 'field' }, input.label),
            el(
              'div',
              {
                class: `choices${input.options.some((o) => o.image) ? ' thumbs' : ''}`
              },
              ...buttons
            )
          )
        )
      } else if (input.kind === 'image') {
        const box = el('div', { class: 'drop' }, el('div', { class: 'empty' }))
        const show = (bytes, name, url) => {
          d[input.id] = { bytes, name, url }
          box.replaceChild(el('img', { src: url, alt: '' }), box.firstChild)
        }
        const file = el('input', {
          type: 'file',
          accept: 'image/png,image/jpeg,image/webp',
          hidden: true,
          onchange: async () => {
            const f = file.files?.[0]
            if (f)
              show(
                new Uint8Array(await f.arrayBuffer()),
                f.name,
                URL.createObjectURL(f)
              )
          }
        })
        const sample = async () => {
          const blob = await (
            await fetch(input.sample ?? '/apps/samples/sample.jpg')
          ).blob()
          show(
            new Uint8Array(await blob.arrayBuffer()),
            'sample.jpg',
            URL.createObjectURL(blob)
          )
        }
        if (d[input.id])
          show(d[input.id].bytes, d[input.id].name, d[input.id].url)
        picked[input.id] = () => d[input.id]
        box.append(
          el(
            'button',
            { class: 'btn ghost', type: 'button', onclick: () => file.click() },
            t('chooseImage')
          ),
          el(
            'button',
            {
              class: 'btn ghost',
              type: 'button',
              'data-testid': `sample-${input.id}`,
              onclick: sample
            },
            t('useSample')
          ),
          file
        )
        fields.push(
          el(
            'div',
            { class: 'field' },
            el('label', { class: 'field' }, input.label),
            box
          )
        )
      } else if (input.kind === 'images') {
        const max = input.max ?? 3
        const was = current(step.id)?.inputs?.[input.id]
        const list = (d[input.id] ??= (was ?? []).map((x) => ({
          name: x.file,
          uploaded: x.name,
          thumb: x.thumb,
          url: x.thumb
        })))
        const tiles = el('div', {
          class: 'refs',
          'data-testid': `images-${input.id}`
        })
        const adds = el('div', { class: 'row' })
        const insert = (tag) => {
          const area = []
            .concat(input.chips)
            .map((id) => areas[id])
            .find(Boolean)
          if (!area) return
          const at = area.selectionStart ?? area.value.length
          const end = area.selectionEnd ?? at
          const pad = at > 0 && !/\s$/.test(area.value.slice(0, at)) ? ' ' : ''
          area.value = `${area.value.slice(0, at)}${pad}${tag} ${area.value.slice(end)}`
          area.dispatchEvent(new Event('input'))
          area.focus()
        }
        const draw = () => {
          tiles.replaceChildren(
            ...list.map((x, i) =>
              el(
                'figure',
                { class: 'ref', 'data-testid': `ref-${i + 1}` },
                el('img', { src: x.url, alt: '' }),
                el(
                  'button',
                  {
                    class: 'chip',
                    type: 'button',
                    'data-testid': `chip-${i + 1}`,
                    title: t('putInPrompt'),
                    onclick: () => insert(`@image${i + 1}`)
                  },
                  `@image${i + 1}`
                ),
                el(
                  'button',
                  {
                    class: 'x',
                    type: 'button',
                    title: t('remove'),
                    'data-testid': `remove-${i + 1}`,
                    onclick: () => {
                      list.splice(i, 1)
                      draw()
                    }
                  },
                  '×'
                )
              )
            )
          )
          adds.hidden = list.length >= max
        }
        const add = async (blob, name) => {
          if (list.length >= max) return
          const url = URL.createObjectURL(blob)
          list.push({
            bytes: new Uint8Array(await blob.arrayBuffer()),
            name,
            url,
            thumb: await thumbOf(url)
          })
          draw()
        }
        const file = el('input', {
          type: 'file',
          accept: 'image/png,image/jpeg,image/webp',
          hidden: true,
          onchange: async () => {
            const f = file.files?.[0]
            if (f) await add(f, f.name)
            file.value = ''
          }
        })
        adds.append(
          el(
            'button',
            {
              class: 'btn ghost sm',
              type: 'button',
              onclick: () => file.click()
            },
            t('addPicture')
          ),
          ...(input.samples ?? []).map((sm) =>
            el(
              'button',
              {
                class: 'btn ghost sm',
                type: 'button',
                'data-testid': `sample-${input.id}-${sm.label}`,
                onclick: async () =>
                  add(
                    await (await fetch(sm.src)).blob(),
                    sm.src.split('/').pop()
                  )
              },
              sm.label
            )
          ),
          file
        )
        draw()
        picked[input.id] = () => list
        fields.push(
          el(
            'div',
            { class: 'field' },
            el('label', { class: 'field' }, input.label),
            tiles,
            adds,
            input.hint ? el('span', { class: 'hint' }, input.hint) : null
          )
        )
      }
    }
    return { fields, picked }
  }

  let picked = {}
  const status = el('div', { class: 'status', 'data-testid': 'status' })
  const runButton = el('button', {
    class: 'btn run',
    'data-testid': 'run',
    onclick: () => start()
  })
  const versionList = el('div', {
    class: 'versions',
    'data-testid': 'versions'
  })
  const priceLine = el('div', { class: 'estimate', 'data-testid': 'estimate' })
  const blockLine = el('p', { class: 'status', 'data-testid': 'cloud-block' })
  let block = null
  const drawBlock = () => {
    const shown = auth.signedIn ? block : null
    if (!shown) return blockLine.replaceChildren()
    const link = payLink(shown, { className: 'btn sm' })
    blockLine.replaceChildren(blockWords(shown), ...(link ? [' ', link] : []))
    reportBlock(shown)
  }
  const label = () => {
    const again =
      stepNow.runAgain &&
      current(stepNow.id)?.ok &&
      !current(stepNow.id)?.preset
    runButton.textContent = auth.signedIn
      ? again
        ? stepNow.runAgain
        : (stepNow.run ?? t('run'))
      : t('signInToRun')
    const picksUp = app.steps.some((s) => s.id === store.pending?.step)
    runButton.disabled = running || (auth.signedIn && !!block && !picksUp)
  }
  const onAuth = () => {
    label()
    drawBlock()
  }
  document.addEventListener('auth-changed', onAuth)
  const stopWatching = watchCloud((next) => {
    block = next
    if (gone) return
    label()
    drawBlock()
  })
  function say(text, isError = false) {
    status.textContent = text
    status.classList.toggle('err', isError)
  }

  function drawPanel() {
    const f = fieldsFor(stepNow)
    picked = f.picked
    label()
    panel.replaceChildren(
      el('h2', {}, multi ? `${app.title}: ${stepNow.title}` : app.title),
      el('p', { class: 'blurb' }, multi ? (stepNow.note ?? '') : app.blurb),
      ...f.fields,
      runButton,
      blockLine,
      priceLine,
      status,
      versionList
    )
    drawVersions()
    drawPrice()
  }

  function drawVersions() {
    drawHistory()
    const all = versionsOf(stepNow)
    const on = current(stepNow.id)
    versionList.replaceChildren()
    if (all.length < 2 && !multi && !stepNow.view) return
    if (!all.length) return
    versionList.append(
      el('span', { class: 'hint' }, stepNow.versionsLabel ?? t('versions'))
    )
    for (const v of all) {
      const isOn = v.id === on?.id
      const said = Object.values(v.inputs ?? {}).find(
        (x) => typeof x === 'string' && x
      )
      const firstSaved = Object.values(v.outputs ?? {}).find((o) => o.path)
      const row = el(
        'div',
        {
          class: `version${isOn ? ' on' : ''}${v.ok ? '' : ' bad'}`,
          'data-testid': `version-${v.n ?? v.id}`
        },
        el('b', {}, v.ok ? titleOf(stepNow, v) : t('didNotWork')),
        v.stub ? el('span', { class: 'hint' }, ` ${t('stubTag')}`) : null,
        said
          ? el(
              'p',
              { class: 'ask' },
              said.length > 140 ? `${said.slice(0, 140)}…` : said
            )
          : null,
        thumbsOf(v),
        v.summary || v.error
          ? el(
              'p',
              { class: v.ok ? 'reply' : 'reply err' },
              v.ok ? v.summary : t('nothingChanged', { error: v.error })
            )
          : null
      )
      const buttons = el('div', { class: 'row' })
      if (v.ok && !isOn)
        buttons.append(
          el(
            'button',
            {
              class: 'btn ghost sm',
              type: 'button',
              'data-testid': `use-${v.n ?? v.id}`,
              onclick: () => use(v)
            },
            v.preset
              ? t('useThis')
              : t('goBack', { version: titleOf(stepNow, v).toLowerCase() })
          )
        )
      if (isOn && v.ok)
        buttons.append(el('span', { class: 'hint' }, t('onScreen')))
      if (firstSaved)
        buttons.append(
          el(
            'button',
            {
              class: 'btn ghost sm',
              type: 'button',
              'data-testid': 'show-in-folder',
              title: firstSaved.path,
              onclick: () => runner.reveal(firstSaved.path, mine)
            },
            runner.revealLabel
          )
        )
      row.append(buttons)
      versionList.append(row)
    }
    versionList.scrollTop = versionList.scrollHeight
  }

  function setPath(obj, dotted, value) {
    const keys = dotted.split('.')
    let o = obj
    for (const k of keys.slice(0, -1))
      o = o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {})
    o[keys.at(-1)] = value
  }
  function draftValues(step) {
    const values = { seed: 1 }
    const before = earlier(step)
    for (const input of step.inputs ?? []) {
      if (input.when && !matches(input.when, before)) continue
      const v = picked[input.id]?.()
      if (input.kind === 'images')
        values[input.id] = (v ?? []).map((x, i) => ({
          name: x.uploaded ?? `picture-${i + 1}.png`
        }))
      else if (input.kind === 'image') values[input.id] = 'picture.png'
      else if (input.kind === 'choice' && !input.from) {
        if (v) {
          values[input.id] = v.id ?? v.label
          Object.assign(values, v.values)
        }
      } else values[input.id] = v
    }
    for (const s of app.steps) {
      if (s === step) break
      values[s.id] = valuesOf(current(s.id), s)
    }
    let assumed = false
    for (const [ref, stand] of Object.entries(step.estimate?.assume ?? {})) {
      const now = pick(values, ref)
      if (now == null || now === '' || (Array.isArray(now) && !now.length)) {
        setPath(values, ref, structuredClone(stand))
        assumed = true
      }
    }
    return { values, assumed }
  }
  async function estimateStep(step) {
    const { values, assumed } = draftValues(step)
    const items = []
    for (const g of graphsFor(step, { values })) {
      const list = g.each ? pick(values, g.each) : null
      const times = g.each ? (Array.isArray(list) ? list.length : 0) : 1
      if (!times) continue
      const scope = g.each
        ? { ...values, item: list[0], index: 0, n: 1 }
        : values
      let workflow
      try {
        workflow = expand(g.workflow, scope, g.each ? 0 : undefined)
      } catch {
        continue
      }
      items.push({
        workflow,
        times,
        hints: fillRefs(g.estimate ?? {}, scope),
        gpu: fillRefs(g.gpu ?? null, scope)
      })
    }
    return {
      ...(await priceRun(items, {
        badge: (type) => runner.nodePrice(type),
        evaluate: evaluatePrice
      })),
      assumed
    }
  }
  let priceTimer = null
  let priceTurn = 0
  function drawPrice() {
    clearTimeout(priceTimer)
    priceTimer = setTimeout(async () => {
      const turn = ++priceTurn
      const step = stepNow
      const est = await estimateStep(step).catch(() => null)
      if (turn !== priceTurn || gone) return
      if (!est || !est.parts.length) return priceLine.replaceChildren()
      priceLine.replaceChildren(
        el('b', {}, creditsText(est)),
        el(
          'span',
          { class: 'hint' },
          ` ${dollarsText(est)}${est.assumed && step.estimate?.note ? `, ${step.estimate.note}` : ''}`
        ),
        el(
          'ul',
          {},
          ...est.parts.map((p) =>
            el(
              'li',
              {},
              el('span', {}, p.label),
              el('span', {}, creditsAmount(p))
            )
          )
        )
      )
      priceLine.title = t('estimateHow', { rate: GPU_CREDITS_PER_SECOND })
    }, 200)
  }
  panel.addEventListener('input', drawPrice)
  panel.addEventListener('click', (e) => {
    if (e.target.closest('button') && !e.target.closest('.run')) drawPrice()
  })

  const HISTORY_PAGE = 24
  let historyShown = HISTORY_PAGE
  let historyKey = ''
  const filesOf = (v) =>
    Object.entries(v.outputs ?? {})
      .filter(([, o]) => !o.hidden)
      .flatMap(([id, o]) =>
        o.kind === 'list'
          ? (o.items ?? []).filter(Boolean)
          : [{ ...o, label: o.label ?? id }]
      )
  function wordsOf(value, out = []) {
    if (typeof value === 'string') out.push(value)
    else if (value && typeof value === 'object')
      for (const x of Object.values(value))
        if (out.join(' ').length < 220) wordsOf(x, out)
    return out.join(' · ')
  }
  async function previewOf(files) {
    const pic = files.find((o) => o.kind === 'image' || o.kind === 'video')
    if (pic) {
      const src = await urlOf(pic).catch(() => null)
      if (!src) return el('div', { class: 'h-kind' }, t('fileMoved'))
      if (pic.kind === 'image')
        return el('img', { src, alt: '', loading: 'lazy' })
      const v = el('video', {
        src: `${src}#t=0.5`,
        muted: true,
        loop: true,
        preload: 'metadata',
        playsinline: true
      })
      v.addEventListener('mouseenter', () => v.play().catch(() => {}))
      v.addEventListener('mouseleave', () => v.pause())
      return v
    }
    const text =
      files.find((o) => o.kind === 'text')?.text ??
      wordsOf(files.find((o) => o.kind === 'value')?.value)
    if (text)
      return el(
        'div',
        { class: 'h-text' },
        text.length > 220 ? `${text.slice(0, 220)}…` : text
      )
    const kind = files.find((o) => o.kind === '3d')
      ? t('model3d')
      : files.find((o) => o.kind === 'audio')
        ? t('sound')
        : t('savedData')
    return el('div', { class: 'h-kind' }, kind)
  }
  function drawHistory() {
    const made = app.steps
      .flatMap((step) =>
        store
          .listVersions(step.id)
          .filter((v) => v.ok && !v.preset)
          .map((v) => ({ step, v }))
      )
      .sort((a, b) =>
        String(b.v.created ?? '').localeCompare(String(a.v.created ?? ''))
      )
    const onIds = app.steps.map((s) => current(s.id)?.id).join()
    const key = `${made.map((m) => m.v.id).join()}|${onIds}|${stepNow.id}|${historyShown}`
    if (key === historyKey) return
    historyKey = key
    if (!made.length) {
      history.replaceChildren(
        el('h3', {}, t('myGenerations')),
        el('p', { class: 'hint' }, t('keptHere'))
      )
      return
    }
    const grid = el('div', { class: 'h-grid' })
    for (const { step, v } of made.slice(0, historyShown)) {
      const files = filesOf(v)
      const saved = files.find((o) => o.path)
      const count = files.filter((o) => o.path).length
      const isOn = step === stepNow && current(step.id)?.id === v.id
      const shot = el('div', { class: 'h-shot' })
      const tile = el(
        'figure',
        {
          class: `h-tile${isOn ? ' on' : ''}`,
          'data-testid': `history-${step.id}-${v.n ?? v.id}`
        },
        el(
          'button',
          {
            class: 'h-open',
            type: 'button',
            title: isOn ? t('onScreen') : t('openThis'),
            onclick: () => openVersion(step, v)
          },
          shot
        ),
        el(
          'figcaption',
          {},
          el(
            'b',
            {},
            multi ? `${step.title}: ${titleOf(step, v)}` : titleOf(step, v)
          ),
          el(
            'span',
            { class: 'hint' },
            [
              whenOf(v.created),
              count > 1 ? t('fileCount', { count }) : '',
              isOn ? t('onScreen') : ''
            ]
              .filter(Boolean)
              .join(' · ')
          ),
          saved
            ? el(
                'button',
                {
                  class: 'btn ghost sm',
                  type: 'button',
                  title: saved.path,
                  onclick: () => runner.reveal(saved.path, mine)
                },
                runner.revealLabel
              )
            : null
        )
      )
      grid.append(tile)
      previewOf(files).then((node) => shot.replaceChildren(node))
    }
    const more =
      made.length > historyShown
        ? el(
            'button',
            {
              class: 'btn ghost sm',
              type: 'button',
              'data-testid': 'history-more',
              onclick: () => {
                historyShown += HISTORY_PAGE
                drawHistory()
              }
            },
            t('showMore', {
              count: Math.min(HISTORY_PAGE, made.length - historyShown)
            })
          )
        : null
    history.replaceChildren(
      ...[
        el(
          'h3',
          {},
          t('myGenerations'),
          el(
            'span',
            { class: 'hint' },
            ` ${t('madeCount', { count: made.length })}`
          )
        ),
        grid,
        more
      ].filter(Boolean)
    )
  }
  function openVersion(step, v) {
    if (running && step !== stepNow)
      return say(t('waitForStep'), true)
    stepNow = step
    use(v)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function thumbsOf(v) {
    const thumbs = Object.values(v.inputs ?? {}).flatMap((x) =>
      Array.isArray(x) ? x.map((y) => y?.thumb).filter(Boolean) : []
    )
    return thumbs.length
      ? el(
          'div',
          { class: 'thumbs-row' },
          ...thumbs.map((src) => el('img', { src, alt: '' }))
        )
      : null
  }

  const media = el('div', { class: 'outs' })
  const widgetCtx = {
    get,
    chain,
    urlOf,
    say,
    current: () => current(stepNow.id),
    edit: (patch, summary) => edit(stepNow, patch, summary),
    redo: (what) => start(what)
  }
  async function drawStage() {
    const kids = []
    const def = stepNow.view
    if (def) {
      try {
        const make = await widget(def.widget)
        views[def.widget] ??= make({ app, runner, el })
        kids.push(views[def.widget].el)
        views[def.widget]
          .show({ mode: def.mode, def, ...widgetCtx })
          .catch((e) => say(message(e), true))
      } catch (err) {
        kids.push(
          el(
            'p',
            { class: 'blocked' },
            err instanceof NeedsNewerPage ? err.message : message(err)
          )
        )
      }
    }
    if (def?.mediaFirst) kids.unshift(media)
    else kids.push(media)
    stage.replaceChildren(...kids)
    await drawMedia()
  }
  async function drawMedia() {
    const v = current(stepNow.id)
    const outs = Object.entries(v?.outputs ?? {}).filter(
      ([, o]) => viewerFor(o.kind) && o.kind !== 'text' && !o.hidden
    )
    if (stepNow.view?.hidesMedia) return media.replaceChildren()
    if (!outs.length) {
      const hint =
        v?.ok && stepNow.doneHint
          ? stepNow.doneHint
          : t('resultHere')
      media.replaceChildren(
        stepNow.view ? '' : el('span', { class: 'hint' }, hint)
      )
      return
    }
    const order = stepNow.first
      ? [...outs].sort(([a], [b]) =>
          a === stepNow.first ? -1 : b === stepNow.first ? 1 : 0
        )
      : outs
    const nodes = []
    for (const [id, o] of order) {
      const src = await urlOf(o).catch(() => null)
      if (!src) {
        nodes.push(
          el(
            'p',
            { class: 'hint' },
            t('fileGone', { label: o.label ?? id })
          )
        )
        continue
      }
      const m = viewerFor(o.kind)(el, src, o)
      m.setAttribute('data-testid', 'output')
      m.setAttribute('data-output', id)
      m.setAttribute('data-path', o.path ?? '')
      if (o.kind === 'image') await m.decode().catch(() => {})
      nodes.push(
        el(
          'figure',
          {},
          m,
          multi || outs.length > 1 ? el('figcaption', {}, o.label ?? id) : null,
          o.path ? savedLine(o.path) : null
        )
      )
    }
    media.replaceChildren(...nodes)
  }

  function go(step) {
    if (running && step !== stepNow)
      return say(t('waitForStep'), true)
    stepNow = step
    drawStrip()
    drawPanel()
    drawStage()
  }
  async function use(v) {
    const step = stepNow
    const picks = {}
    for (const [stepId, id] of Object.entries(v.basis ?? {})) {
      if (id && store.loadVersion(stepId, id)?.ok) picks[stepId] = id
      delete drafts[stepId]
    }
    delete drafts[step.id]
    picks[step.id] = v.id
    const saved = await store.choose(picks).then(
      () => true,
      () => false
    )
    if (gone) return
    if (stepNow === step) go(step)
    if (!saved) say(t('notSaved'), true)
  }

  async function start(redo) {
    if (running) return
    running = true
    label()
    if (!stepNow.view) media.replaceChildren(el('div', { class: 'spinner' }))
    try {
      if (!auth.signedIn) {
        say(runner.signInHint)
        const signedIn = await signIn().catch((err) => {
          runFailed('cloud', 'sign_in')
          throw err
        })
        if (!signedIn) {
          runFailed('cloud', 'sign_in')
          return say(t('notSignedInYet'), true)
        }
        alive()
      }
      const now = JSON.stringify(await runner.scope().catch(() => null))
      if (now !== mineKey) {
        if (now === ownerKey) route()
        else refreshAuth()
        return
      }
      alive()
      const kept = store.pending
      const keptStep = kept && app.steps.find((s) => s.id === kept.step)
      if (keptStep) {
        stepNow = keptStep
        say(t('pickingUp'))
        await drive(keptStep, kept)
        return
      }
      const step = stepNow
      const base = redo ? current(step.id) : null
      const values = base?.values ? structuredClone(base.values) : {}
      values.seed = Math.floor(Math.random() * 2 ** 31)
      const inputs = {}
      const chose = {}
      if (!base) {
        const before = earlier(step)
        for (const input of step.inputs ?? []) {
          if (input.when && !matches(input.when, before)) continue
          const v = picked[input.id]?.()
          if (input.kind === 'images') {
            if (!v?.length && !input.optional)
              return say(
                t('addFirst', { what: input.label.toLowerCase() }),
                true
              )
            for (const x of v ?? []) {
              if (x.uploaded) continue
              say(t('uploading'))
              x.uploaded = (await runner.upload(x.bytes, x.name)).name
            }
            values[input.id] = (v ?? []).map((x) => ({ name: x.uploaded }))
            inputs[input.id] = (v ?? []).map((x) => ({
              name: x.uploaded,
              file: x.name,
              thumb: x.thumb
            }))
          } else if (input.kind === 'image') {
            if (!v)
              return say(
                t('pickFirst', { what: input.label.toLowerCase() }),
                true
              )
            say(t('uploading'))
            values[input.id] = (await runner.upload(v.bytes, v.name)).name
          } else if (input.kind === 'choice' && input.from) {
            if (v == null) continue
            values[input.id] = v
          } else if (input.kind === 'choice') {
            values[input.id] = v.id ?? v.label
            Object.assign(values, v.values)
            chose[input.id] = v.id ?? v.label
          } else {
            if (!v && !input.optional)
              return say(
                t('fillFirst', { what: input.label.toLowerCase() }),
                true
              )
            values[input.id] = inputs[input.id] = v
          }
        }
        if (step.view?.widget && views[step.view.widget]?.value)
          values.view = await views[step.view.widget].value((t) => say(t))
      }
      const basis = {}
      for (const s of app.steps) {
        if (s === step) break
        const v = current(s.id)
        basis[s.id] = v?.id ?? null
        values[s.id] = valuesOf(v, s)
      }
      const missing = (step.needs ?? []).find(
        (n) => pick(values, n.ref) == null || pick(values, n.ref) === ''
      )
      if (missing) return say(missing.say, true)
      const p = {
        step: step.id,
        i: 0,
        runIds: null,
        values,
        inputs: base?.inputs ?? inputs,
        chose: base?.chose ?? chose,
        basis,
        parent: current(step.id)?.id ?? null,
        runs: {},
        began: Date.now(),
        redo: redo ?? null
      }
      alive()
      try {
        await store.setPending(p)
      } catch {
        throw new Error(t('notSavedNoRun'))
      }
      track('run_started', { app: app.id, where: 'cloud' })
      await drive(step, p)
      for (const input of step.inputs ?? []) picked[input.id]?.clear?.()
    } catch (err) {
      report(err)
    } finally {
      running = false
      if (!gone) {
        drawStrip()
        drawPanel()
        drawMedia()
      }
    }
  }

  function report(err) {
    if (gone) return
    if (err.unsure) return askAboutLost()
    say(message(err), true)
    const pay = payLink(err.pay ?? err.cause?.pay, { className: 'btn sm' })
    if (pay) status.append(' ', pay)
  }

  function askAboutLost() {
    const p = store.pending
    const step = p && app.steps.find((s) => s.id === p.step)
    if (!step) return
    const choose = (again) => () => {
      if (running || store.pending !== p) return
      p.asking = {}
      if (!again) p.refused = t('notSentAgain')
      resume(step, p)
    }
    say(t('lostAnswer'), true)
    status.append(
      el(
        'div',
        { class: 'row' },
        el(
          'button',
          {
            class: 'btn sm',
            type: 'button',
            'data-testid': 'send-again',
            onclick: choose(true)
          },
          t('sendAgain')
        ),
        el(
          'button',
          {
            class: 'btn ghost sm',
            type: 'button',
            'data-testid': 'send-not',
            onclick: choose(false)
          },
          t('dontSendAgain')
        )
      )
    )
  }

  async function resume(step, p) {
    running = true
    label()
    say(t('pickingUp'))
    try {
      await drive(step, p)
    } catch (err) {
      report(err)
    } finally {
      running = false
      if (!gone) {
        label()
        drawStrip()
        drawVersions()
        drawStage()
      }
    }
  }

  function graphsFor(step, p) {
    const at = p.redo ? step.graphs.findIndex((g) => g.id === p.redo.graph) : 0
    return step.graphs.filter((g, i) => i >= at && matches(g.when, p.values))
  }

  async function drive(step, p) {
    const graphs = graphsFor(step, p)
    const n = graphs.length
    try {
      for (; p.i < n; p.i++, p.runIds = null, p.asking = null) {
        alive()
        const g = graphs[p.i]
        const stub = stubbed() && g.stub
        if (stub) p.stub = true
        const what = stub
          ? t('stubbed', { what: g.title ?? t('running') })
          : (g.title ?? t('running'))
        const items = g.each ? pick(p.values, g.each) : [null]
        if (g.each && (!Array.isArray(items) || !items.length))
          throw final(new Error(t('nothingToMake', { list: g.each })))
        const only =
          p.redo?.graph === g.id ? [p.redo.index] : items.map((_, i) => i)
        p.runIds ??= {}
        p.asking ??= {}
        const itemError = (i, error) =>
          g.each
            ? t('itemFailed', { item: g.itemWord ?? t('item'), n: i + 1, error })
            : error
        if (
          !p.refused &&
          Date.now() - p.began > GIVE_UP_MS &&
          only.some((i) => !p.runIds[i])
        )
          throw final(new Error(t('stoppedWaiting')))
        if (!p.refused && only.some((i) => p.asking[i] && !p.runIds[i]))
          throw unsure()
        if (!p.refused && only.some((i) => !p.runIds[i]))
          say(t('starting', { what }))
        for (const i of only) {
          if (p.refused) break
          if (p.runIds[i]) continue
          const scope = g.each
            ? { ...p.values, item: items[i], index: i, n: i + 1 }
            : p.values
          let workflow
          try {
            workflow = expand(
              stub ? g.stub : g.workflow,
              scope,
              g.each ? i : undefined
            )
          } catch (err) {
            throw final(err)
          }
          alive()
          await guard(async () => {
            p.asking[i] = true
            try {
              await store.setPending(p)
            } catch {
              delete p.asking[i]
              throw new Error(t('notSavedNoRun'))
            }
            if (gone) {
              delete p.asking[i]
              await store.setPending(p).catch(() => {})
              return
            }
            let sent
            try {
              sent = await runner.run(workflow, mine, { app: app.slug ?? app.id })
            } catch (err) {
              if (err.moved) {
                delete p.asking[i]
                await store.setPending(p).catch(() => {})
                throw err
              }
              if (!err.answered) throw unsure()
              delete p.asking[i]
              p.refused = itemError(i, message(err) || t('runFailed'))
              if (err.pay) p.pay = err.pay
              await store.setPending(p).catch(() => {})
              return
            }
            p.runIds[i] = sent.runId
            delete p.asking[i]
            ;(p.allRuns ??= []).push(sent.runId)
            await store.setPending(p)
          })
          alive()
        }
        const watched = only.filter((i) => p.runIds[i])
        const results = {}
        const failed = {}
        const ended = new Set()
        for (;;) {
          let lost = false
          for (const i of watched) {
            if (ended.has(i)) continue
            let run
            try {
              run = await runner.getRun(p.runIds[i], mine)
            } catch (err) {
              if (err.answered && !err.busy) throw err
              lost = true
              run = { state: 'waiting' }
            }
            alive()
            if (run.state === 'failed') {
              failed[i] = itemError(i, run.error || t('runFailed'))
              ended.add(i)
            }
            if (run.state === 'done') {
              results[i] = run.outputs
              ended.add(i)
            }
          }
          if (watched.every((i) => ended.has(i))) break
          if (Date.now() - p.began > GIVE_UP_MS) {
            for (const i of watched)
              if (!ended.has(i)) failed[i] = itemError(i, t('stoppedWaiting'))
            break
          }
          const done = ended.size
          say(
            [
              t('progress', {
                what,
                secs: Math.round((Date.now() - p.began) / 1000)
              }),
              g.each && watched.length > 1
                ? t('progressItems', { done, total: watched.length })
                : '',
              n > 1 ? t('progressGraphs', { at: p.i + 1, total: n }) : '',
              lost ? t('lostTouch') : ''
            ]
              .filter(Boolean)
              .join(' ')
          )
          await sleep(2000)
          alive()
        }
        const why =
          p.refused ?? watched.map((i) => failed[i]).find((e) => e != null)
        if (why) throw final(Object.assign(new Error(why), { pay: p.pay }))
        if (!g.each) {
          p.runs[g.id] = results[0]
          p.values[g.id] = refsOf(results[0])
        } else {
          const list = (p.values[g.id] ??= [])
          p.runs[g.id] ??= {}
          for (const i of only) {
            const refs = refsOf(results[i])
            p.runs[g.id][i] = results[i]
            if (g.measure) {
              const a = results[i].find((o) => o.kind === 'audio')
              if (!a)
                throw final(
                  new Error(
                    t('madeNoSound', { item: g.itemWord ?? t('item'), n: i + 1 })
                  )
                )
              say(
                t('measuring', {
                  item: (g.itemWord ?? t('item')).toLowerCase(),
                  n: i + 1
                })
              )
              const got = await runner.getOutput(
                a,
                {
                  app: app.id,
                  label: `${g.measure.label ?? g.id} ${i + 1}`
                },
                mine
              )
              alive()
              const seconds = await secondsOf(got.bytes)
              alive()
              const frames = Math.ceil(
                (seconds + (g.measure.pad ?? 0)) * g.measure.fps
              )
              Object.assign(refs, {
                seconds,
                frames,
                pad: frames / g.measure.fps - seconds,
                saved: got.saved,
                type: got.type
              })
            }
            list[i] = refs
          }
        }
        await store.setPending(p)
        alive()
      }
      await finish(step, p)
    } catch (err) {
      if (gone || err.detached) return
      if (err.moved) {
        refreshAuth()
        return
      }
      if (err.unsure) throw err
      if (!err.final)
        throw new Error(t('runKept', { why: message(err) }), { cause: err })
      await guard(async () => {
        await addVersion(step, p, {
          ok: false,
          error: message(err).replace(/\.?$/, '.')
        }).catch(() => {})
        await store.setPending(null).catch(() => {})
        runFinished({ where: 'cloud', runId: p.allRuns?.[0], state: 'failed' })
      })
      keepAll(p)
      throw err
    }
  }

  async function addVersion(step, p, extra) {
    const list = store.listVersions(step.id)
    const v = {
      id: (p.runIds && Object.values(p.runIds)[0]) || String(Date.now()),
      n: list.filter((x) => x.ok).length + 1,
      created: new Date().toISOString(),
      inputs: p.inputs,
      chose: p.chose,
      parent: p.parent,
      basis: p.basis,
      runs: p.allRuns,
      stub: p.stub || undefined,
      ...extra
    }
    if (!v.ok) v.n = undefined
    if (list.some((x) => x.id === v.id)) v.id = `${v.id}-${Date.now()}`
    await store.saveVersion(step.id, v)
    return v
  }

  async function edit(step, patch, summary) {
    const base = current(step.id)
    if (!base?.ok) throw new Error(t('nothingToEdit'))
    const outputs = structuredClone(base.outputs)
    for (const [id, value] of Object.entries(patch)) {
      const bytes = new TextEncoder().encode(JSON.stringify(value, null, 1))
      const { saved } = await runner.saveResult(
        bytes,
        app.id,
        `${outputs[id]?.label ?? id} edited`.slice(0, 60),
        'json',
        mine
      )
      outputs[id] = { ...outputs[id], kind: 'value', value, path: saved }
    }
    const v = await addVersion(
      step,
      {
        inputs: base.inputs,
        chose: base.chose,
        parent: base.id,
        basis: base.basis
      },
      {
        ok: true,
        outputs,
        summary,
        edited: true,
        picks: base.picks,
        values: base.values
      }
    ).catch((err) => {
      throw new Error(t('notSaved'), { cause: err })
    })
    say(t('editsKept', { version: titleOf(step, v) }))
    drawStrip()
    drawVersions()
    return v
  }

  async function finish(step, p) {
    say(t('saving'))
    const n = store.listVersions(step.id).filter((x) => x.ok).length + 1
    const base = p.redo ? current(step.id) : null
    const outputs = base ? structuredClone(base.outputs) : {}
    let summary = ''
    const fileOut = async (f, name) => {
      const got = await runner.getOutput(f, { app: app.id, label: name }, mine)
      alive()
      blobUrls.set(
        blobKey(got.saved, mine),
        URL.createObjectURL(new Blob([got.bytes], { type: got.type }))
      )
      return {
        kind: f.kind,
        file: {
          name: f.name,
          subfolder: f.subfolder,
          type: f.type,
          kind: f.kind
        },
        ref: f.ref,
        path: got.saved,
        type: got.type,
        label: name
      }
    }
    for (const o of step.outputs ?? []) {
      const [gid, what] = o.from.split('.')
      const g = step.graphs.find((x) => x.id === gid)
      const r = p.runs[gid]
      if (!r) continue
      const name = fillRefs(o.label ?? o.id, { n })
      if (g?.each) {
        const items = outputs[o.id]?.items ?? []
        for (const [i, outs] of Object.entries(r)) {
          const f = outs.find(
            (x) => x.ref && (x.kind === what || x.node === what)
          )
          const measured = p.values[gid]?.[i]
          if (measured?.saved && f?.kind === 'audio')
            items[i] = {
              kind: 'audio',
              ref: f.ref,
              file: f,
              path: measured.saved,
              type: measured.type,
              seconds: measured.seconds,
              label: `${name} ${+i + 1}`
            }
          else if (f) items[i] = await fileOut(f, `${name} ${+i + 1}`)
        }
        outputs[o.id] = { kind: 'list', items, label: name }
        continue
      }
      const text = r.find(
        (x) => x.text !== undefined && (x.node === what || what === 'text')
      )?.text
      const file = r.find((x) => x.ref && (x.kind === what || x.node === what))
      if (o.widget) {
        const w = await widget(o.widget)
        alive()
        const value = w.read(text, { view: p.values.view, def: o })
        if (!value.ok) throw final(new Error(value.error))
        const s = w.save(value)
        const { saved } = await runner.saveResult(
          s.bytes,
          app.id,
          name,
          s.ext,
          mine
        )
        alive()
        outputs[o.id] = {
          kind: 'value',
          value: value.value ?? {
            keys: value.keys,
            follow: value.follow,
            note: value.note
          },
          path: saved,
          label: name
        }
        summary = value.summary
      } else if (text !== undefined && !file) {
        const { saved } = await runner.saveResult(
          new TextEncoder().encode(text),
          app.id,
          name,
          'txt',
          mine
        )
        alive()
        outputs[o.id] = { kind: 'text', text, path: saved, label: name }
      } else if (file) {
        outputs[o.id] = await fileOut(file, name)
      } else throw final(new Error(t('madeNo', { output: o.id })))
    }
    if (step.view?.output && p.values.view?.path) {
      outputs[step.view.output] = {
        kind: p.values.view.kind ?? 'video',
        path: p.values.view.path,
        label: step.view.output
      }
    }
    Object.assign(outputs, p.values.view?.keep)
    const keepValues = step.graphs.some((g) => g.each) ? p.values : undefined
    alive()
    const v = await guard(async () => {
      let made
      try {
        made = await addVersion(step, p, {
          ok: true,
          outputs,
          summary:
            summary ||
            (p.redo
              ? t('madeAgain', {
                  item:
                    step.graphs.find((g) => g.id === p.redo.graph)?.itemWord ??
                    t('item'),
                  n: p.redo.index + 1
                })
              : ''),
          values: keepValues,
          picks: base?.picks
        })
      } catch (err) {
        throw new Error(t('resultsNotSaved'), { cause: err })
      }
      await store.setPending(null)
      runFinished({ where: 'cloud', runId: p.allRuns?.[0], state: 'done' })
      return made
    })
    const secs = Math.round((Date.now() - p.began) / 1000)
    say(
      t('done', {
        version: titleOf(step, v),
        secs,
        where: runner.savedWhere
      })
    )
    await drawStage()
    keepAll(p)
  }

  function keepAll(p) {
    Promise.all(
      (p.allRuns ?? []).map((id) =>
        runner.keepInAccount(id, app.id).catch(() => false)
      )
    ).then(() => !gone && drawAccount())
  }

  async function drawAccount() {
    const assets = await runner.accountResults(app.id).catch(() => [])
    const here = new Set(
      app.steps.flatMap((s) =>
        store.listVersions(s.id).flatMap((v) => [v.id, ...(v.runs ?? [])])
      )
    )
    const away = assets.filter(
      (a) => !here.has(a.job_id) && /^(image|video)\//.test(a.mime_type ?? '')
    )
    if (!away.length) {
      fromAccount.hidden = true
      return
    }
    const grid = el('div', { class: 'h-grid' })
    for (const a of away) {
      const shot = el(
        'div',
        { class: 'h-shot' },
        el('div', { class: 'h-kind' }, '…')
      )
      const save = el(
        'a',
        { class: 'btn ghost sm', download: a.name, hidden: true },
        t('download')
      )
      grid.append(
        el(
          'figure',
          { class: 'h-tile', 'data-testid': `account-${a.id}` },
          shot,
          el(
            'figcaption',
            {},
            el('b', {}, a.name),
            el('span', { class: 'hint' }, whenOf(a.created_at)),
            save
          )
        )
      )
      runner.accountFile(a).then((src) => {
        if (!src)
          return shot.replaceChildren(
            el('div', { class: 'h-kind' }, t('couldNotLoad'))
          )
        shot.replaceChildren(
          a.mime_type.startsWith('video/')
            ? el('video', {
                src,
                muted: true,
                loop: true,
                playsinline: true,
                controls: true
              })
            : el('img', { src, alt: '' })
        )
        save.href = src
        save.hidden = false
      })
    }
    fromAccount.replaceChildren(
      el(
        'h3',
        {},
        t('inAccount'),
        el(
          'span',
          { class: 'hint' },
          ` ${t('madeElsewhere', { count: away.length })}`
        )
      ),
      grid
    )
    fromAccount.hidden = false
  }

  const example = (app.examples ?? []).find((x) => x.id === exampleId)
  if (example?.remix) {
    const r = example.remix
    const step = app.steps.find((s) => s.id === r.step) ?? app.steps[0]
    const d = (drafts[step.id] = {})
    for (const input of step.inputs ?? []) {
      if (r.inputs?.[input.id] != null) d[input.id] = r.inputs[input.id]
      if (r.chose?.[input.id] != null) d[input.id] = r.chose[input.id]
      const pics = r.images?.[input.id]
      if (pics && input.kind === 'images') {
        d[input.id] = []
        for (const src of pics) {
          const blob = await (await fetch(src)).blob()
          const url = URL.createObjectURL(blob)
          d[input.id].push({
            bytes: new Uint8Array(await blob.arrayBuffer()),
            name: src.split('/').pop(),
            url,
            thumb: await thumbOf(url)
          })
        }
      } else if (pics && input.kind === 'image') {
        const blob = await (await fetch(pics[0])).blob()
        d[input.id] = {
          bytes: new Uint8Array(await blob.arrayBuffer()),
          name: pics[0].split('/').pop(),
          url: URL.createObjectURL(blob)
        }
      }
    }
    stepNow = step
  }

  drawStrip()
  drawPanel()
  drawStage()
  if (example)
    say(
      t('remixing', {
        title: example.title,
        run: (stepNow.run ?? t('run')).toLowerCase()
      })
    )
  drawAccount()
  if (store.pending) {
    const p = store.pending
    const step = app.steps.find((s) => s.id === p.step)
    if (step) resume(step, p)
  }

  return () => {
    gone = true
    document.removeEventListener('auth-changed', onAuth)
    stopWatching()
    for (const w of Object.values(views)) w.dispose?.()
    if (!settling.size) return
    const key = sendingKey(app, mineKey)
    const held = Promise.allSettled([sending.get(key), ...settling]).then(
      () => {
        if (sending.get(key) === held) sending.delete(key)
      }
    )
    sending.set(key, held)
  }
}

async function show() {
  apps = (await readApps()) ?? apps
  const id = location.hash.replace(/^#\/?/, '').replace(/\?.*$/, '')
  const example = new URLSearchParams(location.hash.split('?')[1] ?? '').get(
    'example'
  )
  const app = apps.find((a) => a.id === id)
  if (app?.page)
    return location.assign(
      example ? `${app.page}?example=${encodeURIComponent(example)}` : app.page
    )
  const was = leave
  leave = null
  was?.()
  if (app) {
    stopListCovers()
    leave = await renderApp(app, example)
  }
  else renderList()
}

let routing = Promise.resolve()
function route() {
  routing = routing.then(show, show)
  return routing
}

await refreshAuth()
window.addEventListener('hashchange', route)
window.addEventListener('focus', refreshAuth)
document.addEventListener(
  'visibilitychange',
  () => document.visibilityState === 'visible' && refreshAuth()
)
onAuthChange(refreshAuth)
await route()
