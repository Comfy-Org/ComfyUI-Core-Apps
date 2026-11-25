import { t } from '/apps/lib/copy.js'

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  node.append(...kids.filter((x) => x != null))
  return node
}
const svg = (path) => {
  const box = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const [k, v] of Object.entries({ width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }))
    box.setAttribute(k, String(v))
  box.innerHTML = path
  return box
}

const VERTEX = `#version 300 es
in vec2 p;
out vec2 uv;
void main() {
  uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D hdr;
uniform sampler2D sdr;
uniform mat3 gamut;
uniform float ev, split;
uniform int channel, clip, falseColor, dither, scope;
in vec2 uv;
out vec4 o;
const vec3 W = vec3(0.2126, 0.7152, 0.0722);
vec3 encode(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 band(float s) {
  if (s < -8.0) return vec3(0.22, 0.0, 0.32);
  if (s < -5.0) return vec3(0.12, 0.22, 0.85);
  if (s < -3.0) return vec3(0.0, 0.55, 0.62);
  if (s < -1.0) return vec3(-1.0);
  if (s < 0.0) return vec3(0.25, 0.78, 0.3);
  if (s < 1.0) return vec3(0.98, 0.86, 0.12);
  if (s < 2.0) return vec3(1.0, 0.52, 0.05);
  if (s < 3.0) return vec3(0.92, 0.12, 0.12);
  return vec3(1.0, 0.45, 1.0);
}
float noise(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  bool before = uv.x < split;
  vec3 c = before ? texture(sdr, uv).rgb : gamut * texture(hdr, uv).rgb;
  c *= exp2(ev);
  if (channel == 1) c = vec3(c.r);
  else if (channel == 2) c = vec3(c.g);
  else if (channel == 3) c = vec3(c.b);
  else if (channel == 4) c = vec3(dot(c, W));
  if (scope == 1) { o = vec4(c, 1.0); return; }
  vec3 shown = encode(clamp(c, 0.0, 1.0));
  float l = dot(c, W);
  if (falseColor == 1) {
    vec3 b = band(log2(max(l, 1e-6)));
    shown = b.r >= 0.0 ? b : encode(vec3(clamp(l, 0.0, 1.0)));
  }
  if (clip == 1 && max(c.r, max(c.g, c.b)) > 1.0) shown = vec3(1.0, 0.0, 1.0);
  if (clip == 1 && max(c.r, max(c.g, c.b)) <= 0.0) shown = vec3(0.0, 0.35, 1.0);
  if (dither == 1) shown += (noise(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(shown, 1.0);
}`

const WHITE_NITS = 203
const SCOPE_W = 256
const SCOPE_H = 144
const STOPS_LO = -10
const STOPS_HI = 4
const GAMUTS = [
  ['rec709', 'Rec.709 / sRGB', [1, 0, 0, 0, 1, 0, 0, 0, 1]],
  ['rec2020', 'Rec.2020', [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187]],
  ['p3', 'Display P3', [1.2249, -0.2247, 0, -0.042, 1.0419, 0, -0.0197, -0.0786, 1.0979]],
  ['acescg', 'ACEScg (AP1)', [1.70505, -0.62179, -0.08326, -0.13026, 1.1408, -0.01055, -0.024, -0.12897, 1.15297]],
  ['aces', 'ACES 2065-1 (AP0)', [2.52169, -1.13413, -0.38756, -0.27648, 1.37272, -0.09624, -0.01538, -0.15298, 1.16835]]
]
const CHANNELS = [
  ['rgb', 'hdrStudioRgb'],
  ['r', 'hdrStudioRed'],
  ['g', 'hdrStudioGreen'],
  ['b', 'hdrStudioBlue'],
  ['l', 'hdrStudioLuminance']
]
const VIEWS = [
  ['result', 'hdrStudioResult', 'hdrStudioResultTitle'],
  ['compare', 'hdrStudioCompare', 'hdrStudioCompareTitle'],
  ['original', 'hdrOriginal', 'hdrStudioOriginalTitle']
]
const SCOPES = [
  ['histogram', 'hdrHistogram'],
  ['waveform', 'hdrStudioWaveform'],
  ['parade', 'hdrParade']
]
const BANDS = [
  { to: -8, color: 'rgb(56, 0, 82)' },
  { to: -5, color: 'rgb(31, 56, 217)' },
  { to: -3, color: 'rgb(0, 140, 158)' },
  { to: -1, color: 'rgb(128, 128, 128)' },
  { to: 0, color: 'rgb(64, 199, 77)' },
  { to: 1, color: 'rgb(250, 219, 31)' },
  { to: 2, color: 'rgb(255, 133, 13)' },
  { to: 3, color: 'rgb(235, 31, 31)' },
  { to: Infinity, color: 'rgb(255, 115, 255)' }
]
const EV = { min: -10, max: 6, step: 0.1 }
const nitsOf = (stops) => Math.round(2 ** stops * WHITE_NITS)
const nitsText = (nits) => t('hdrStudioNits', { nits: nits.toLocaleString() })
const columns = ([a, b, c, d, e, f, g, h, i]) => [a, d, g, b, e, h, c, f, i]
const num = (v) => (Number.isFinite(v) ? v.toFixed(4) : String(v))
const said = (text) => (typeof text === 'function' ? text() : text)

const LOOK = `#version 300 es
precision highp float;
uniform sampler2D hdr;
uniform float ev;
in vec2 uv;
out vec4 o;
float noise(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec3 c = clamp(texture(hdr, uv).rgb * exp2(ev), 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  o = vec4(c + (noise(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`

/** The exposure that brings the brightest half percent of a decoded EXR to normal white, in tenths of a stop. */
export function autoEv(data) {
  const lums = new Float32Array(Math.ceil(data.rgb.length / 12))
  for (let i = 0, n = 0; i < data.rgb.length; i += 12, n++) lums[n] = 0.2126 * data.rgb[i] + 0.7152 * data.rgb[i + 1] + 0.0722 * data.rgb[i + 2]
  lums.sort()
  const high = lums[Math.floor(lums.length * 0.995)] ?? 1
  return Math.round(Math.min(EV.max, Math.max(EV.min, -Math.log2(Math.max(high, 1e-4)))) * 10) / 10
}

/** Draws a decoded EXR at an exposure into a picture file, with one shared GPU context for every result on the page. */
export function hdrLook() {
  const canvas = document.createElement('canvas')
  let gl = null
  let at = null
  let current = null
  function start() {
    if (gl) return true
    const ctx = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true })
    if (!ctx) return false
    const shader = (type, source) => {
      const s = ctx.createShader(type)
      ctx.shaderSource(s, source)
      ctx.compileShader(s)
      return s
    }
    const program = ctx.createProgram()
    ctx.attachShader(program, shader(ctx.VERTEX_SHADER, VERTEX))
    ctx.attachShader(program, shader(ctx.FRAGMENT_SHADER, LOOK))
    ctx.linkProgram(program)
    if (!ctx.getProgramParameter(program, ctx.LINK_STATUS)) return false
    ctx.useProgram(program)
    ctx.bindBuffer(ctx.ARRAY_BUFFER, ctx.createBuffer())
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW)
    const p = ctx.getAttribLocation(program, 'p')
    ctx.enableVertexAttribArray(p)
    ctx.vertexAttribPointer(p, 2, ctx.FLOAT, false, 0, 0)
    ctx.activeTexture(ctx.TEXTURE0)
    ctx.bindTexture(ctx.TEXTURE_2D, ctx.createTexture())
    for (const [k, v] of [
      [ctx.TEXTURE_MIN_FILTER, ctx.NEAREST],
      [ctx.TEXTURE_MAG_FILTER, ctx.NEAREST],
      [ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE],
      [ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE]
    ])
      ctx.texParameteri(ctx.TEXTURE_2D, k, v)
    ctx.pixelStorei(ctx.UNPACK_ALIGNMENT, 1)
    ctx.uniform1i(ctx.getUniformLocation(program, 'hdr'), 0)
    at = ctx.getUniformLocation(program, 'ev')
    gl = ctx
    return true
  }
  return {
    render(data, ev, type = 'image/jpeg') {
      if (!data || !start()) return Promise.resolve(null)
      if (current !== data) {
        canvas.width = data.w
        canvas.height = data.h
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, data.w, data.h, 0, gl.RGB, gl.FLOAT, data.rgb)
        current = data
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform1f(at, ev)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      return new Promise((ok) => canvas.toBlob(ok, type, 0.92))
    }
  }
}

function statsOf(rgb) {
  let min = Infinity
  let max = -Infinity
  let sum = 0
  let squares = 0
  for (let i = 0; i < rgb.length; i++) {
    const v = rgb[i]
    if (!Number.isFinite(v)) continue
    if (v < min) min = v
    if (v > max) max = v
    sum += v
    squares += v * v
  }
  const mean = sum / rgb.length
  const lums = new Float32Array(Math.ceil(rgb.length / 12))
  for (let i = 0, n = 0; i < rgb.length; i += 12, n++) lums[n] = 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2]
  lums.sort()
  return { min, max, mean, std: Math.sqrt(Math.max(0, squares / rgb.length - mean * mean)), high: lums[Math.floor(lums.length * 0.995)] ?? 1 }
}

/** Builds the full-size HDR viewer: `view` is the whole screen, `open` and `close` show and hide it, `show` loads a decoded EXR, `clear` drops it, `busy` says what is loading. */
export function hdrStudio() {
  const relabels = []
  const named = (node, key, attr) => {
    const draw = () => (attr ? node.setAttribute(attr, t(key)) : (node.textContent = t(key)))
    relabels.push(draw)
    draw()
    return node
  }
  const canvas = el('canvas', { class: 'hs-canvas' })
  const plane = el('div', { class: 'hs-plane' }, canvas)
  const knob = el('div', { class: 'hs-line' }, el('i'))
  const probe = el('div', { class: 'hs-probe', hidden: '' })
  const legend = el(
    'div',
    { class: 'hs-legend', hidden: '' },
    ...BANDS.map((b, i) => {
      const from = i ? BANDS[i - 1].to : -Infinity
      const swatch = el('i')
      swatch.style.background = b.color
      const words = el('span')
      relabels.push(() => {
        words.textContent = b.to === -1 ? t('hdrStudioMidGrey') : from === -Infinity ? t('hdrStudioUnder', { nits: nitsOf(b.to) }) : b.to === Infinity ? t('hdrStudioOver', { nits: nitsOf(from) }) : `${nitsOf(from)}–${nitsOf(b.to)}`
      })
      return el('span', {}, swatch, words)
    }),
    named(el('span', { class: 'hs-legend-unit' }), 'hdrStudioLegendUnit')
  )
  const loading = el('div', { class: 'hs-loading', hidden: '' })
  const viewButtons = VIEWS.map(([value, label, title]) => {
    const b = named(named(el('button', { type: 'button', 'data-view': value, 'aria-pressed': 'false' }), label), title, 'title')
    b.addEventListener('click', () => {
      state.view = value
      drawViews()
      render()
    })
    return b
  })
  const dock = named(el('div', { class: 'hs-dock', role: 'group' }, el('div', { class: 'seg' }, ...viewButtons)), 'hdrStudioView', 'aria-label')
  const stage = named(el('div', { class: 'hs-stage', tabindex: '0' }, plane, knob, probe, legend, loading, dock), 'hdrStudioPicture', 'aria-label')

  const title = el('b', { class: 'hs-title' })
  const closeButton = named(named(el('button', { type: 'button', class: 'hs-icon' }, svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>')), 'hdrStudioCloseTitle', 'title'), 'hdrStudioClose', 'aria-label')
  const head = el('div', { class: 'hs-head' }, title, closeButton)

  const evLabel = el('span', {})
  const evInput = named(el('input', { type: 'range', min: EV.min, max: EV.max, step: EV.step, value: 0 }), 'hdrExposure', 'aria-label')
  const autoButton = named(named(el('button', { type: 'button', class: 'hs-wide' }), 'hdrStudioAuto'), 'hdrStudioAutoTitle', 'title')
  const pick = (label, items, value, translated = true) => {
    const select = named(el('select', {}, ...items.map(([v, words]) => (translated ? named(el('option', { value: v }), words) : el('option', { value: v }, words)))), label, 'aria-label')
    select.value = value
    return { select, row: el('label', { class: 'hs-field' }, named(el('span'), label), select) }
  }
  const channel = pick('hdrStudioChannel', CHANNELS, 'rgb')
  const gamut = pick('hdrStudioGamut', GAMUTS.map(([v, words]) => [v, words]), 'rec709', false)
  const tick = (label, on, titleText) => {
    const input = el('input', { type: 'checkbox' })
    input.checked = on
    named(el('label', { class: 'hs-tick' }, input, named(el('span'), label)), titleText, 'title')
    return input
  }
  const ditherBox = tick('hdrStudioDither', true, 'hdrStudioDitherTitle')
  const clipBox = tick('hdrStudioClip', false, 'hdrStudioClipTitle')
  const falseBox = tick('hdrStudioFalse', false, 'hdrStudioFalseTitle')
  const scopeSelect = pick('hdrStudioScope', SCOPES, 'histogram')
  const scope = named(el('canvas', { class: 'hs-scope' }), 'hdrScope', 'aria-label')
  const stats = el('dl', { class: 'hs-stats' })
  const note = el('p', { class: 'hs-note' })
  const fitButton = named(el('button', { type: 'button' }), 'hdrStudioFit')
  const saveLink = named(el('a', { class: 'hs-save', download: 'hdr.exr' }), 'hdrStudioDownload')
  const side = el(
    'aside',
    { class: 'hs-side' },
    el('div', { class: 'hs-group' }, el('div', { class: 'hs-ev' }, evLabel, evInput), autoButton),
    el('div', { class: 'hs-group' }, channel.row, gamut.row),
    el('div', { class: 'hs-group hs-ticks' }, ditherBox.parentElement, clipBox.parentElement, falseBox.parentElement),
    el('div', { class: 'hs-group' }, scopeSelect.row, scope),
    stats,
    note,
    el('div', { class: 'hs-foot' }, fitButton, saveLink)
  )
  const view = named(el('div', { class: 'hs', role: 'dialog', 'aria-modal': 'true', hidden: '' }, head, el('div', { class: 'hs-body' }, stage, side)), 'hdrStudioName', 'aria-label')

  const state = { ev: 0, view: 'result', split: 0.5, zoom: 1, x: 0, y: 0, fit: true }
  let gl = null
  let uniform = null
  let textures = null
  let scopeBuffer = null
  let loaded = null
  let hasOriginal = false
  let message = () => ''
  let onClose = null
  let drag = null
  let saveUrl = null

  const drawEv = () => {
    evLabel.textContent = t('hdrStudioExposureAt', { ev: `${state.ev > 0 ? '+' : ''}${state.ev.toFixed(1)}` })
    evInput.value = String(state.ev)
  }
  function setEv(v) {
    state.ev = Math.round(Math.min(EV.max, Math.max(EV.min, v)) * 10) / 10
    drawEv()
    render()
  }
  function drawViews() {
    for (const b of viewButtons) {
      const on = b.dataset.view === state.view
      b.classList.toggle('on', on)
      b.setAttribute('aria-pressed', String(on))
      b.disabled = b.dataset.view !== 'result' && !hasOriginal
    }
    dock.hidden = !hasOriginal
    view.dataset.view = hasOriginal ? state.view : 'result'
  }
  function drawStats() {
    const rows = loaded
      ? [
          ['hdrStudioResolution', `${loaded.w} × ${loaded.h}`],
          ['hdrStudioMin', num(loaded.stats.min)],
          ['hdrStudioMax', num(loaded.stats.max)],
          ['hdrStudioMean', num(loaded.stats.mean)],
          ['hdrStudioStdDev', num(loaded.stats.std)],
          ['hdrStudioBrightest', nitsText(Math.round(loaded.peak * WHITE_NITS))],
          ['hdrStudioAboveWhite', `${(loaded.over * 100).toFixed(loaded.over < 0.001 ? 2 : 1)} %`]
        ]
      : []
    stats.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', {}, t(k)), el('dd', {}, v)]))
    note.textContent = message()
  }

  function place() {
    if (!loaded) return
    const box = stage.getBoundingClientRect()
    if (state.fit) {
      state.zoom = Math.min(box.width / loaded.w, box.height / loaded.h)
      state.x = (box.width - loaded.w * state.zoom) / 2
      state.y = (box.height - loaded.h * state.zoom) / 2
    }
    plane.style.width = `${loaded.w}px`
    plane.style.height = `${loaded.h}px`
    plane.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.zoom})`
    canvas.classList.toggle('px', state.zoom >= 2)
    knob.style.left = `${state.x + loaded.w * state.zoom * state.split}px`
  }
  function zoomAt(factor, cx, cy) {
    if (!loaded) return
    const box = stage.getBoundingClientRect()
    const px = cx ?? box.width / 2
    const py = cy ?? box.height / 2
    const zoom = Math.min(32, Math.max(0.05, state.zoom * factor))
    state.x = px - ((px - state.x) * zoom) / state.zoom
    state.y = py - ((py - state.y) * zoom) / state.zoom
    state.zoom = zoom
    state.fit = false
    place()
  }
  function fitView() {
    state.fit = true
    place()
  }
  const actualSize = () => zoomAt(1 / (window.devicePixelRatio || 1) / state.zoom)
  function drawProbe(e) {
    if (!loaded) return
    const box = stage.getBoundingClientRect()
    const ix = Math.floor((e.clientX - box.left - state.x) / state.zoom)
    const iy = Math.floor((e.clientY - box.top - state.y) / state.zoom)
    const inside = ix >= 0 && iy >= 0 && ix < loaded.w && iy < loaded.h
    probe.hidden = !inside
    if (!inside) return
    const at = (iy * loaded.w + ix) * 3
    const [r, g, b] = loaded.rgb.subarray(at, at + 3)
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const stops = lum > 0 ? Math.log2(lum) : null
    probe.textContent = `${ix}, ${iy}\n${num(r)} ${num(g)} ${num(b)}\n${nitsText(Math.round(lum * WHITE_NITS))}${stops == null ? '' : `  ${t('hdrStudioStops', { stops: `${stops >= 0 ? '+' : '−'}${Math.abs(stops).toFixed(2)}` })}`}`
  }

  stage.addEventListener('wheel', (e) => {
    e.preventDefault()
    const box = stage.getBoundingClientRect()
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - box.left, e.clientY - box.top)
  }, { passive: false })
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !loaded || e.target.closest('button')) return
    stage.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, sx: state.x, sy: state.y, moved: false, slide: view.dataset.view === 'compare' }
    if (drag.slide) slideTo(e)
  })
  const slideTo = (e) => {
    const box = stage.getBoundingClientRect()
    state.split = Math.min(1, Math.max(0, (e.clientX - box.left - state.x) / (loaded.w * state.zoom)))
    render()
  }
  stage.addEventListener('pointermove', (e) => {
    drawProbe(e)
    if (!drag) {
      if (view.dataset.view === 'compare' && loaded && !e.target.closest('.hs-dock')) slideTo(e)
      return
    }
    if (drag.slide) return slideTo(e)
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true
    if (!drag.moved) return
    state.x = drag.sx + dx
    state.y = drag.sy + dy
    state.fit = false
    place()
  })
  const endDrag = () => { drag = null }
  stage.addEventListener('pointerup', endDrag)
  stage.addEventListener('pointercancel', endDrag)
  stage.addEventListener('pointerleave', () => { probe.hidden = true })
  stage.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return
    if (state.fit) actualSize()
    else fitView()
  })
  closeButton.addEventListener('click', () => close())
  fitButton.addEventListener('click', fitView)
  evInput.addEventListener('input', () => setEv(Number(evInput.value)))
  autoButton.addEventListener('click', () => loaded && setEv(autoEv(loaded)))
  for (const control of [channel.select, gamut.select, ditherBox, clipBox, scopeSelect.select]) control.addEventListener('change', render)
  falseBox.addEventListener('change', () => {
    legend.hidden = !falseBox.checked
    render()
  })
  view.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select')) return
    if (e.key === 'Escape') { e.preventDefault(); close() }
    else if (e.key === 'f' || e.key === 'F') fitView()
    else if (e.key === '1') actualSize()
    else if (e.key === '+' || e.key === '=') zoomAt(1.5)
    else if (e.key === '-') zoomAt(1 / 1.5)
    else if (e.key === '[') setEv(state.ev - 0.5)
    else if (e.key === ']') setEv(state.ev + 0.5)
  })
  new ResizeObserver(() => place()).observe(stage)
  addEventListener('comfyappscopy', () => {
    for (const draw of relabels) draw()
    drawEv()
    drawStats()
    render()
  })

  function reset() {
    state.ev = 0
    state.view = 'result'
    state.split = 0.5
    channel.select.value = 'rgb'
    gamut.select.value = 'rec709'
    ditherBox.checked = true
    clipBox.checked = false
    falseBox.checked = false
    legend.hidden = true
    drawEv()
    drawViews()
  }

  function start() {
    if (gl) return true
    const ctx = canvas.getContext('webgl2', { antialias: false })
    if (!ctx) return false
    const shader = (type, source) => {
      const s = ctx.createShader(type)
      ctx.shaderSource(s, source)
      ctx.compileShader(s)
      return s
    }
    const program = ctx.createProgram()
    ctx.attachShader(program, shader(ctx.VERTEX_SHADER, VERTEX))
    ctx.attachShader(program, shader(ctx.FRAGMENT_SHADER, FRAGMENT))
    ctx.linkProgram(program)
    if (!ctx.getProgramParameter(program, ctx.LINK_STATUS)) return false
    ctx.useProgram(program)
    ctx.bindBuffer(ctx.ARRAY_BUFFER, ctx.createBuffer())
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW)
    const at = ctx.getAttribLocation(program, 'p')
    ctx.enableVertexAttribArray(at)
    ctx.vertexAttribPointer(at, 2, ctx.FLOAT, false, 0, 0)
    const texture = (unit) => {
      const tex = ctx.createTexture()
      ctx.activeTexture(ctx.TEXTURE0 + unit)
      ctx.bindTexture(ctx.TEXTURE_2D, tex)
      for (const [k, v] of [
        [ctx.TEXTURE_MIN_FILTER, ctx.LINEAR],
        [ctx.TEXTURE_MAG_FILTER, ctx.NEAREST],
        [ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE],
        [ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE]
      ])
        ctx.texParameteri(ctx.TEXTURE_2D, k, v)
      return tex
    }
    textures = { hdr: texture(0), sdr: texture(1) }
    const names = ['hdr', 'sdr', 'gamut', 'ev', 'split', 'channel', 'clip', 'falseColor', 'dither', 'scope']
    uniform = Object.fromEntries(names.map((n) => [n, ctx.getUniformLocation(program, n)]))
    ctx.uniform1i(uniform.hdr, 0)
    ctx.uniform1i(uniform.sdr, 1)
    ctx.pixelStorei(ctx.UNPACK_ALIGNMENT, 1)
    if (ctx.getExtension('EXT_color_buffer_float')) {
      const target = ctx.createTexture()
      ctx.activeTexture(ctx.TEXTURE2)
      ctx.bindTexture(ctx.TEXTURE_2D, target)
      ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA32F, SCOPE_W, SCOPE_H, 0, ctx.RGBA, ctx.FLOAT, null)
      const frame = ctx.createFramebuffer()
      ctx.bindFramebuffer(ctx.FRAMEBUFFER, frame)
      ctx.framebufferTexture2D(ctx.FRAMEBUFFER, ctx.COLOR_ATTACHMENT0, ctx.TEXTURE_2D, target, 0)
      if (ctx.checkFramebufferStatus(ctx.FRAMEBUFFER) === ctx.FRAMEBUFFER_COMPLETE) scopeBuffer = { frame, pixels: new Float32Array(SCOPE_W * SCOPE_H * 4) }
      ctx.bindFramebuffer(ctx.FRAMEBUFFER, null)
    }
    gl = ctx
    return true
  }

  function render() {
    place()
    if (!gl || !loaded) return
    const shown = hasOriginal ? state.view : 'result'
    const split = shown === 'result' ? 0 : shown === 'original' ? 2 : state.split
    gl.uniformMatrix3fv(uniform.gamut, false, columns(GAMUTS.find(([id]) => id === gamut.select.value)?.[2] ?? GAMUTS[0][2]))
    gl.uniform1f(uniform.ev, state.ev)
    gl.uniform1i(uniform.channel, CHANNELS.findIndex(([id]) => id === channel.select.value))
    gl.uniform1i(uniform.clip, clipBox.checked ? 1 : 0)
    gl.uniform1i(uniform.falseColor, falseBox.checked ? 1 : 0)
    gl.uniform1i(uniform.dither, ditherBox.checked ? 1 : 0)
    gl.uniform1i(uniform.scope, 0)
    gl.uniform1f(uniform.split, split)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (!scopeBuffer) return
    gl.uniform1i(uniform.scope, 1)
    gl.uniform1f(uniform.split, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, scopeBuffer.frame)
    gl.viewport(0, 0, SCOPE_W, SCOPE_H)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.readPixels(0, 0, SCOPE_W, SCOPE_H, gl.RGBA, gl.FLOAT, scopeBuffer.pixels)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    drawScope(scopeBuffer.pixels)
  }

  function drawScope(px) {
    const c = scope.getContext('2d')
    const ratio = window.devicePixelRatio || 1
    const W = Math.max(64, Math.round(scope.clientWidth * ratio))
    const H = Math.round(W * 0.66)
    if (scope.width !== W || scope.height !== H) Object.assign(scope, { width: W, height: H })
    const label = `${Math.round(10 * ratio)}px sans-serif`
    const span = STOPS_HI - STOPS_LO
    const spot = (v) => (v > 0 ? (Math.min(STOPS_HI, Math.max(STOPS_LO, Math.log2(v))) - STOPS_LO) / span : 0)
    const white = -STOPS_LO / span
    const kind = scopeSelect.select.value
    c.globalCompositeOperation = 'source-over'
    c.clearRect(0, 0, W, H)
    if (kind === 'histogram') {
      const N = 256
      const bins = [new Float32Array(N), new Float32Array(N), new Float32Array(N)]
      for (let i = 0; i < px.length; i += 4) for (let ch = 0; ch < 3; ch++) bins[ch][Math.min(N - 1, (spot(px[i + ch]) * N) | 0)]++
      let top = 1
      for (const b of bins) for (let i = 1; i < N; i++) if (b[i] > top) top = b[i]
      c.fillStyle = 'rgba(255, 255, 255, 0.06)'
      c.fillRect(white * W, 0, W - white * W, H)
      c.globalCompositeOperation = 'lighter'
      for (const [ch, color] of ['rgba(230, 60, 60, 0.8)', 'rgba(60, 200, 90, 0.8)', 'rgba(70, 110, 255, 0.8)'].entries()) {
        c.beginPath()
        c.moveTo(0, H)
        for (let i = 0; i < N; i++) c.lineTo(((i + 0.5) / N) * W, H - Math.min(1, Math.sqrt(bins[ch][i] / top)) * (H - 4))
        c.lineTo(W, H)
        c.fillStyle = color
        c.fill()
      }
      c.globalCompositeOperation = 'source-over'
      c.fillStyle = 'rgba(255, 255, 255, 0.6)'
      c.fillRect(white * W, 0, 1, H)
      c.font = label
      c.fillText(t('hdrNormalWhite'), white * W + 4 * ratio, 12 * ratio)
      return
    }
    const img = c.createImageData(W, H)
    const lanes = kind === 'parade' ? 3 : 1
    const lane = W / lanes
    for (let i = 0, n = 0; i < px.length; i += 4, n++) {
      const x = n % SCOPE_W
      if (lanes === 1) {
        const lum = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
        const at = ((H - 1 - ((spot(lum) * (H - 1)) | 0)) * W + (((x / SCOPE_W) * W) | 0)) * 4
        for (let ch = 0; ch < 3; ch++) img.data[at + ch] = Math.min(255, img.data[at + ch] + 60)
        img.data[at + 3] = 255
        continue
      }
      for (let ch = 0; ch < 3; ch++) {
        const at = ((H - 1 - ((spot(px[i + ch]) * (H - 1)) | 0)) * W + ((ch * lane + (x / SCOPE_W) * lane) | 0)) * 4
        img.data[at + ch] = Math.min(255, img.data[at + ch] + 90)
        img.data[at + 3] = 255
      }
    }
    c.putImageData(img, 0, 0)
    c.fillStyle = 'rgba(255, 255, 255, 0.6)'
    c.font = label
    for (const stops of [0, 2]) {
      const y = H - 1 - ((stops - STOPS_LO) / span) * (H - 1)
      c.fillRect(0, y, W, 1)
      c.fillText(stops ? nitsText(nitsOf(stops)) : t('hdrNormalWhite'), 4 * ratio, y - 3 * ratio)
    }
  }

  function clear() {
    loaded = null
    hasOriginal = false
    message = () => ''
    loading.hidden = true
    probe.hidden = true
    if (saveUrl) URL.revokeObjectURL(saveUrl)
    saveUrl = null
    saveLink.removeAttribute('href')
    saveLink.setAttribute('aria-disabled', 'true')
    drawViews()
    drawStats()
    scope.getContext('2d').clearRect(0, 0, scope.width, scope.height)
    if (!gl) return
    for (const [unit, texture] of [
      [gl.TEXTURE0, textures.hdr],
      [gl.TEXTURE1, textures.sdr]
    ]) {
      gl.activeTexture(unit)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  async function show({ data, original, what, file, ev }) {
    clear()
    reset()
    if (Number.isFinite(ev)) setEv(ev)
    if (file?.blob) {
      saveUrl = URL.createObjectURL(file.blob)
      saveLink.href = saveUrl
      saveLink.download = file.name ?? 'hdr.exr'
      saveLink.removeAttribute('aria-disabled')
    }
    if (!data || !start()) {
      message = () => (data ? t('hdrCannotDraw') : t('hdrCannotRead'))
      drawStats()
      return
    }
    canvas.width = data.w
    canvas.height = data.h
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, textures.hdr)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, data.w, data.h, 0, gl.RGB, gl.FLOAT, data.rgb)
    loaded = { ...data, stats: statsOf(data.rgb) }
    const share = data.over * 100
    message = () =>
      data.over
        ? t('hdrStudioReal', { nits: Math.round(data.peak * WHITE_NITS), share: share < 0.1 ? t('hdrUnderTenth') : share.toFixed(1), what: said(what), white: WHITE_NITS })
        : t('hdrNoExtra', { what: said(what), white: WHITE_NITS })
    state.fit = true
    drawStats()
    render()
    if (!original) return
    try {
      const bitmap = await createImageBitmap(original)
      if (loaded?.rgb !== data.rgb) return
      const flat = el('canvas', { width: data.w, height: data.h })
      flat.getContext('2d').drawImage(bitmap, 0, 0, data.w, data.h)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, textures.sdr)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, flat)
      hasOriginal = true
      drawViews()
    } catch {}
  }

  function open({ name, closed }) {
    title.textContent = name ?? ''
    onClose = closed ?? null
    if (!view.isConnected) document.body.append(view)
    view.hidden = false
    document.body.classList.add('hs-open')
    stage.focus({ preventScroll: true })
    place()
  }
  function close() {
    if (view.hidden) return
    view.hidden = true
    document.body.classList.remove('hs-open')
    const done = onClose
    onClose = null
    done?.(state.ev)
  }

  reset()
  return {
    view,
    show,
    clear,
    open,
    close,
    exposure: (ev) => setEv(ev),
    busy: (text) => {
      clear()
      message = () => said(text)
      loading.textContent = said(text)
      loading.hidden = false
      drawStats()
    }
  }
}
