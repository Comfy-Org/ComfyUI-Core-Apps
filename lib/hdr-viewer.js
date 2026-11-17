import { t } from './copy.js'

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  node.append(...kids.filter((x) => x != null))
  return node
}

let halfTable = null
function halfFloats() {
  if (halfTable) return halfTable
  halfTable = new Float32Array(65536)
  for (let i = 0; i < 65536; i++) {
    const e = (i >> 10) & 31
    const m = i & 1023
    const v =
      e === 0
        ? m * 2 ** -24
        : e === 31
          ? m
            ? NaN
            : Infinity
          : (1 + m / 1024) * 2 ** (e - 15)
    halfTable[i] = i & 0x8000 ? -v : v
  }
  return halfTable
}
const inflate = async (bytes) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
    ).arrayBuffer()
  )
function unzip(d) {
  for (let i = 1; i < d.length; i++) d[i] = (d[i - 1] + d[i] - 128) & 255
  const out = new Uint8Array(d.length)
  for (let i = 0, a = 0, b = (d.length + 1) >> 1; i < d.length;) {
    out[i++] = d[a++]
    if (i < d.length) out[i++] = d[b++]
  }
  return out
}

/** Reads a scanline OpenEXR (half or float, no compression, ZIPS or ZIP) into linear RGB floats, scaled down to maxSide. */
export async function readExr(blob, maxSide = 1600) {
  const buf = await blob.arrayBuffer()
  const dv = new DataView(buf)
  const u8 = new Uint8Array(buf)
  if (dv.getUint32(0, true) !== 20000630 || dv.getUint32(4, true) & 0x1a00)
    throw new Error('Not a plain EXR.')
  let p = 8
  const word = () => {
    let e = p
    while (u8[e]) e++
    const s = String.fromCharCode(...u8.subarray(p, e))
    p = e + 1
    return s
  }
  const head = {}
  for (;;) {
    const name = word()
    if (!name) break
    word()
    const size = dv.getInt32(p, true)
    head[name] = p + 4
    p += 4 + size
  }
  const table = p
  const chans = []
  p = head.channels
  for (let at = 0; ;) {
    const name = word()
    if (!name) break
    const bytes = { 1: 2, 2: 4 }[dv.getInt32(p, true)]
    if (!bytes) throw new Error('Not a float EXR.')
    chans.push({ name, bytes, at })
    at += bytes
    p += 16
  }
  const [r, g, b] = ['R', 'G', 'B'].map((n) => chans.find((c) => c.name === n))
  const lines = { 0: 1, 2: 1, 3: 16 }[u8[head.compression]]
  if (!r || !g || !b || !lines) throw new Error('Not an EXR this page reads.')
  const x0 = dv.getInt32(head.dataWindow, true)
  const y0 = dv.getInt32(head.dataWindow + 4, true)
  const W = dv.getInt32(head.dataWindow + 8, true) - x0 + 1
  const H = dv.getInt32(head.dataWindow + 12, true) - y0 + 1
  const rowBytes = W * chans.reduce((n, c) => n + c.bytes, 0)
  const step = Math.ceil(Math.max(W, H) / maxSide)
  const w = Math.ceil(W / step)
  const h = Math.ceil(H / step)
  const rgb = new Float32Array(w * h * 3)
  const half = halfFloats()
  let peak = 0
  let over = 0
  const chunks = await Promise.all(
    Array.from({ length: Math.ceil(H / lines) }, async (_, i) => {
      const off = Number(dv.getBigUint64(table + 8 * i, true))
      const y = dv.getInt32(off, true) - y0
      const size = dv.getInt32(off + 4, true)
      const rows = Math.min(lines, H - y)
      const data = u8.subarray(off + 8, off + 8 + size)
      return {
        y,
        rows,
        raw: size === rows * rowBytes ? data : unzip(await inflate(data))
      }
    })
  )
  for (const { y, rows, raw } of chunks) {
    const rv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
    const get = (c, row, x) =>
      c.bytes === 2
        ? half[rv.getUint16(row * rowBytes + c.at * W + x * 2, true)]
        : rv.getFloat32(row * rowBytes + c.at * W + x * 4, true)
    for (let row = 0; row < rows; row++) {
      const keep = (y + row) % step === 0
      for (let x = 0; x < W; x++) {
        const R = get(r, row, x)
        const G = get(g, row, x)
        const B = get(b, row, x)
        const lum = 0.2126 * R + 0.7152 * G + 0.0722 * B
        if (lum > peak && Number.isFinite(lum)) peak = lum
        if (lum > 1) over++
        if (keep && x % step === 0)
          rgb.set([R, G, B], (((y + row) / step) * w + x / step) * 3)
      }
    }
  }
  return { w, h, rgb, peak, over: over / (W * H) }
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
uniform float ev, contrast, pivot, shadows, highlights, softClip, temperature, tint, saturation, vibrance, hue, split;
uniform int toneMap, mark, scope;
in vec2 uv;
out vec4 o;
const vec3 W = vec3(0.2126, 0.7152, 0.0722);
vec3 grade(vec3 c) {
  c *= exp2(ev);
  c *= vec3(exp2(temperature * 0.5 + tint * 0.25), exp2(-tint * 0.5), exp2(-temperature * 0.5 + tint * 0.25));
  c = pivot * pow(max(c, 0.0) / pivot, vec3(contrast));
  float l = dot(c, W);
  c *= exp2(2.0 * shadows * (1.0 - smoothstep(0.0, 0.36, l)) + 2.0 * highlights * smoothstep(0.36, 2.0, l));
  l = dot(c, W);
  float hi = max(c.r, max(c.g, c.b));
  float lo = min(c.r, min(c.g, c.b));
  float s = hi > 0.0 ? (hi - lo) / hi : 0.0;
  c = mix(vec3(l), c, saturation * (1.0 + vibrance * (1.0 - s)));
  float a = radians(hue);
  vec3 k = vec3(0.57735);
  c = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));
  return max(c, 0.0);
}
vec3 hable(vec3 x) {
  return (x * (0.15 * x + 0.05) + 0.004) / (x * (0.15 * x + 0.5) + 0.06) - 0.0666667;
}
vec3 tone(vec3 c) {
  if (toneMap == 1) c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  else if (toneMap == 2) c = c / (1.0 + dot(c, W));
  else if (toneMap == 3) c = hable(2.0 * c) / hable(vec3(11.2));
  if (softClip > 0.0) {
    float k = 1.0 - 0.6 * softClip;
    vec3 t = max(c - k, 0.0) / (1.0 - k);
    c = min(c, vec3(k)) + (1.0 - k) * t / (1.0 + t);
  }
  return clamp(c, 0.0, 1.0);
}
vec3 encode(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  bool before = uv.x < split;
  vec3 raw = before ? texture(sdr, uv).rgb : texture(hdr, uv).rgb;
  vec3 c = grade(raw);
  if (scope == 1) { o = vec4(c, 1.0); return; }
  if (mark == 1 && !before && dot(raw, W) > 1.0) { o = vec4(1.0, 0.0, 1.0, 1.0); return; }
  o = vec4(encode(tone(c)), 1.0);
}`

const WHITE_NITS = 203
const SCOPE_W = 256
const SCOPE_H = 144
const STOPS_LO = -10
const STOPS_HI = 4
const fixed = (v) => v.toFixed(2)
const signed = (v) =>
  v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`
const EV = {
  id: 'ev',
  min: -8,
  max: 4,
  step: 0.05,
  value: 0,
  show: (v) => `${signed(v)} EV`
}
const GROUPS = [
  {
    id: 'tone',
    controls: [
      {
        id: 'contrast',
        min: 0.2,
        max: 2,
        step: 0.01,
        value: 1,
        show: fixed
      },
      {
        id: 'pivot',
        min: 0.02,
        max: 1,
        step: 0.01,
        value: 0.18,
        show: fixed
      },
      {
        id: 'shadows',
        min: -1,
        max: 1,
        step: 0.01,
        value: 0,
        show: signed
      },
      {
        id: 'highlights',
        min: -1,
        max: 1,
        step: 0.01,
        value: 0,
        show: signed
      },
      {
        id: 'softClip',
        min: 0,
        max: 1,
        step: 0.01,
        value: 0,
        show: fixed
      }
    ]
  },
  {
    id: 'color',
    controls: [
      {
        id: 'temperature',
        min: -1,
        max: 1,
        step: 0.01,
        value: 0,
        show: signed
      },
      {
        id: 'tint',
        min: -1,
        max: 1,
        step: 0.01,
        value: 0,
        show: signed
      },
      {
        id: 'saturation',
        min: 0,
        max: 2,
        step: 0.01,
        value: 1,
        show: fixed
      },
      {
        id: 'vibrance',
        min: -1,
        max: 1,
        step: 0.01,
        value: 0,
        show: signed
      },
      {
        id: 'hue',
        min: -180,
        max: 180,
        step: 1,
        value: 0,
        show: (v) => `${v}°`
      }
    ]
  }
]
const SLIDERS = [EV, ...GROUPS.flatMap((g) => g.controls)]
const TONE_MAPS = ['ACES', 'Reinhard', 'Hable']
const LABELS = {
  ev: 'hdrExposure',
  contrast: 'hdrContrast',
  pivot: 'hdrPivot',
  shadows: 'hdrShadows',
  highlights: 'hdrHighlights',
  softClip: 'hdrSoftClip',
  temperature: 'hdrTemperature',
  tint: 'hdrTint',
  saturation: 'hdrSaturation',
  vibrance: 'hdrVibrance',
  hue: 'hdrHue',
  tone: 'hdrTone',
  color: 'hdrColor'
}
/** A message given as text, or as a function that words it from the site copy at the time. */
const said = (text) => (typeof text === 'function' ? text() : text)

/**
 * Builds the HDR viewer: `view` goes over the picture, the controls fill `panel`, `show` loads a decoded EXR, `clear` drops the one shown and any still loading.
 * Its labels and its note follow the site copy, so copy that arrives after the viewer opened rewords them.
 */
export function hdrViewer(panel) {
  const relabels = []
  /** Words `node` (its text, or its `attr`) from `words()` now and again whenever the site copy arrives. */
  const say = (node, words, attr) => {
    const draw = () =>
      attr ? node.setAttribute(attr, words()) : (node.textContent = words())
    relabels.push(draw)
    draw()
    return node
  }
  const labelFor = (id) => say(el('span'), () => t(LABELS[id]))
  const canvas = say(el('canvas'), () => t('hdrCanvas'), 'aria-label')
  const line = el('div', { class: 'hv-line' })
  const view = el(
    'div',
    { class: 'hv', 'data-ab': 'off' },
    canvas,
    line,
    say(el('span', { class: 'hv-tag l' }), () => t('hdrOriginal')),
    say(el('span', { class: 'hv-tag r' }), () => t('hdrResult'))
  )
  const scope = say(
    el('canvas', { class: 'hv-scope', width: '480', height: '144' }),
    () => t('hdrScope'),
    'aria-label'
  )
  const note = el('p', { class: 'check-note' })
  let message = () => ''
  const drawNote = () => {
    note.textContent = message()
  }
  const state = {
    toneMap: 0,
    ab: false,
    mark: false,
    split: 0.5,
    scope: 'histogram'
  }
  for (const c of SLIDERS) state[c.id] = c.value
  let gl = null
  let uniform = null
  let textures = null
  let scopeBuffer = null
  let loaded = null
  let hasOriginal = false
  const inputs = {}

  const press = (button, on) => button.setAttribute('aria-pressed', String(on))
  const slider = (c) => {
    const input = el('input', {
      type: 'range',
      min: c.min,
      max: c.max,
      step: c.step,
      value: c.value
    })
    const out = el('output', {}, c.show(c.value))
    input.addEventListener('input', () => {
      state[c.id] = Number(input.value)
      out.textContent = c.show(state[c.id])
      render()
    })
    inputs[c.id] = { input, out, c }
    return el('label', { class: 'param' }, labelFor(c.id), input, out)
  }
  const toneSelect = el(
    'select',
    {},
    say(el('option', { value: 0 }), () => t('hdrToneNone')),
    ...TONE_MAPS.map((name, i) => el('option', { value: i + 1 }, name))
  )
  say(toneSelect, () => t('hdrToneMap'), 'aria-label')
  say(toneSelect, () => t('hdrToneMap'), 'title')
  const abButton = say(
    el('button', { type: 'button', 'aria-pressed': 'false' }, 'A|B'),
    () => t('hdrSplitTitle'),
    'title'
  )
  const markButton = say(
    el('button', { type: 'button', 'aria-pressed': 'false' }),
    () => t('hdrMark')
  )
  say(markButton, () => t('hdrMarkTitle'), 'title')
  const resetButton = say(el('button', { type: 'button' }), () => t('reset'))
  const scopeButtons = ['histogram', 'parade'].map((kind) =>
    say(
      el('button', {
        type: 'button',
        'data-scope': kind,
        'aria-pressed': String(kind === 'histogram')
      }),
      () => (kind === 'histogram' ? t('hdrHistogram') : t('hdrParade'))
    )
  )

  panel.replaceChildren(
    el(
      'div',
      { class: 'hv-scopes' },
      el('div', { class: 'hv-tools' }, ...scopeButtons),
      scope,
      note
    ),
    el(
      'div',
      { class: 'hv-controls' },
      slider(EV),
      el(
        'label',
        { class: 'param hv-pick' },
        say(el('span'), () => t('hdrToneMap')),
        toneSelect
      ),
      el('div', { class: 'hv-tools' }, abButton, markButton, resetButton),
      ...GROUPS.map((g) =>
        el(
          'details',
          { class: 'adv' },
          say(el('summary'), () => t(LABELS[g.id])),
          ...g.controls.map(slider)
        )
      )
    )
  )

  toneSelect.addEventListener('change', () => {
    state.toneMap = Number(toneSelect.value)
    render()
  })
  abButton.addEventListener('click', () => {
    state.ab = !state.ab
    press(abButton, state.ab)
    render()
  })
  markButton.addEventListener('click', () => {
    state.mark = !state.mark
    press(markButton, state.mark)
    render()
  })
  resetButton.addEventListener('click', () => {
    reset()
    render()
  })
  for (const b of scopeButtons)
    b.addEventListener('click', () => {
      state.scope = b.dataset.scope
      for (const x of scopeButtons) press(x, x === b)
      render()
    })
  const slide = (e) => {
    if (!state.ab || !hasOriginal) return
    const box = canvas.getBoundingClientRect()
    state.split = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
    render()
  }
  view.addEventListener('pointermove', slide)
  view.addEventListener('pointerdown', slide)
  addEventListener('comfyappscopy', () => {
    for (const draw of relabels) draw()
    drawNote()
    render()
  })

  function reset() {
    for (const { input, out, c } of Object.values(inputs)) {
      state[c.id] = c.value
      input.value = String(c.value)
      out.textContent = c.show(c.value)
    }
    Object.assign(state, { toneMap: 0, ab: false, mark: false, split: 0.5 })
    toneSelect.value = '0'
    press(abButton, false)
    press(markButton, false)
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
    ctx.bufferData(
      ctx.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      ctx.STATIC_DRAW
    )
    const at = ctx.getAttribLocation(program, 'p')
    ctx.enableVertexAttribArray(at)
    ctx.vertexAttribPointer(at, 2, ctx.FLOAT, false, 0, 0)
    const texture = (unit) => {
      const t = ctx.createTexture()
      ctx.activeTexture(ctx.TEXTURE0 + unit)
      ctx.bindTexture(ctx.TEXTURE_2D, t)
      for (const [k, v] of [
        [ctx.TEXTURE_MIN_FILTER, ctx.LINEAR],
        [ctx.TEXTURE_MAG_FILTER, ctx.LINEAR],
        [ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE],
        [ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE]
      ])
        ctx.texParameteri(ctx.TEXTURE_2D, k, v)
      return t
    }
    textures = { hdr: texture(0), sdr: texture(1) }
    const names = [
      'hdr',
      'sdr',
      'split',
      'toneMap',
      'mark',
      'scope',
      ...SLIDERS.map((c) => c.id)
    ]
    uniform = Object.fromEntries(
      names.map((n) => [n, ctx.getUniformLocation(program, n)])
    )
    ctx.uniform1i(uniform.hdr, 0)
    ctx.uniform1i(uniform.sdr, 1)
    ctx.pixelStorei(ctx.UNPACK_ALIGNMENT, 1)
    if (ctx.getExtension('EXT_color_buffer_float')) {
      const target = ctx.createTexture()
      ctx.activeTexture(ctx.TEXTURE2)
      ctx.bindTexture(ctx.TEXTURE_2D, target)
      ctx.texImage2D(
        ctx.TEXTURE_2D,
        0,
        ctx.RGBA32F,
        SCOPE_W,
        SCOPE_H,
        0,
        ctx.RGBA,
        ctx.FLOAT,
        null
      )
      const frame = ctx.createFramebuffer()
      ctx.bindFramebuffer(ctx.FRAMEBUFFER, frame)
      ctx.framebufferTexture2D(
        ctx.FRAMEBUFFER,
        ctx.COLOR_ATTACHMENT0,
        ctx.TEXTURE_2D,
        target,
        0
      )
      if (
        ctx.checkFramebufferStatus(ctx.FRAMEBUFFER) === ctx.FRAMEBUFFER_COMPLETE
      )
        scopeBuffer = { frame, pixels: new Float32Array(SCOPE_W * SCOPE_H * 4) }
      ctx.bindFramebuffer(ctx.FRAMEBUFFER, null)
    }
    gl = ctx
    return true
  }

  function render() {
    if (!gl || !loaded) return
    const split = state.ab && hasOriginal ? state.split : 0
    view.dataset.ab = split ? 'on' : 'off'
    line.style.left = `${(split * 100).toFixed(2)}%`
    for (const c of SLIDERS) gl.uniform1f(uniform[c.id], state[c.id])
    gl.uniform1i(uniform.toneMap, state.toneMap)
    gl.uniform1i(uniform.mark, state.mark ? 1 : 0)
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
    const H = Math.round(W * 0.3)
    if (scope.width !== W || scope.height !== H)
      Object.assign(scope, { width: W, height: H })
    const label = `${Math.round(11 * ratio)}px sans-serif`
    const span = STOPS_HI - STOPS_LO
    const place = (v) =>
      v > 0
        ? (Math.min(STOPS_HI, Math.max(STOPS_LO, Math.log2(v))) - STOPS_LO) /
          span
        : 0
    const white = -STOPS_LO / span
    c.globalCompositeOperation = 'source-over'
    c.clearRect(0, 0, W, H)
    if (state.scope === 'histogram') {
      const N = 256
      const bins = [
        new Float32Array(N),
        new Float32Array(N),
        new Float32Array(N)
      ]
      for (let i = 0; i < px.length; i += 4)
        for (let ch = 0; ch < 3; ch++)
          bins[ch][Math.min(N - 1, (place(px[i + ch]) * N) | 0)]++
      let top = 1
      for (const b of bins)
        for (let i = 1; i < N; i++) if (b[i] > top) top = b[i]
      c.fillStyle = 'rgba(255, 255, 255, 0.07)'
      c.fillRect(white * W, 0, W - white * W, H)
      c.globalCompositeOperation = 'lighter'
      for (const [ch, color] of [
        'rgba(230, 60, 60, 0.85)',
        'rgba(60, 200, 90, 0.85)',
        'rgba(70, 110, 255, 0.85)'
      ].entries()) {
        c.beginPath()
        c.moveTo(0, H)
        for (let i = 0; i < N; i++)
          c.lineTo(
            ((i + 0.5) / N) * W,
            H - Math.min(1, Math.sqrt(bins[ch][i] / top)) * (H - 4)
          )
        c.lineTo(W, H)
        c.fillStyle = color
        c.fill()
      }
      c.globalCompositeOperation = 'source-over'
      c.fillStyle = 'rgba(255, 255, 255, 0.6)'
      c.fillRect(white * W, 0, 1, H)
      c.font = label
      c.fillText(t('hdrNormalWhite'), white * W + 5 * ratio, 13 * ratio)
      return
    }
    const img = c.createImageData(W, H)
    const third = W / 3
    for (let i = 0, n = 0; i < px.length; i += 4, n++) {
      const x = n % SCOPE_W
      for (let ch = 0; ch < 3; ch++) {
        const X = (ch * third + (x / SCOPE_W) * third) | 0
        const Y = H - 1 - ((place(px[i + ch]) * (H - 1)) | 0)
        const at = (Y * W + X) * 4
        img.data[at + ch] = Math.min(255, img.data[at + ch] + 90)
        img.data[at + 3] = 255
      }
    }
    c.putImageData(img, 0, 0)
    c.fillStyle = 'rgba(255, 255, 255, 0.6)'
    c.fillRect(0, H - 1 - white * (H - 1), W, 1)
    c.font = label
    c.fillText(
      t('hdrNormalWhite'),
      5 * ratio,
      H - 1 - white * (H - 1) - 4 * ratio
    )
  }

  function clear() {
    loaded = null
    hasOriginal = false
    abButton.disabled = true
    view.dataset.ab = 'off'
    message = () => ''
    drawNote()
    scope.getContext('2d').clearRect(0, 0, scope.width, scope.height)
    if (!gl) return
    for (const [unit, texture] of [
      [gl.TEXTURE0, textures.hdr],
      [gl.TEXTURE1, textures.sdr]
    ]) {
      gl.activeTexture(unit)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null
      )
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  async function show({ data, original, what }) {
    clear()
    reset()
    if (!data || !start()) {
      message = () => (data ? t('hdrCannotDraw') : t('hdrCannotRead'))
      drawNote()
      return
    }
    canvas.width = data.w
    canvas.height = data.h
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, textures.hdr)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGB16F,
      data.w,
      data.h,
      0,
      gl.RGB,
      gl.FLOAT,
      data.rgb
    )
    loaded = data
    const share = data.over * 100
    message = () =>
      data.over
        ? t('hdrReal', {
            nits: Math.round(data.peak * WHITE_NITS),
            share: share < 0.1 ? t('hdrUnderTenth') : share.toFixed(1),
            what: said(what),
            white: WHITE_NITS
          })
        : t('hdrNoExtra', { what: said(what), white: WHITE_NITS })
    drawNote()
    render()
    if (!original) return
    try {
      const bitmap = await createImageBitmap(original)
      if (loaded !== data) return
      const flat = el('canvas', { width: data.w, height: data.h })
      flat.getContext('2d').drawImage(bitmap, 0, 0, data.w, data.h)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, textures.sdr)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.SRGB8_ALPHA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        flat
      )
      hasOriginal = true
      abButton.disabled = false
    } catch {}
  }

  return {
    view,
    show,
    clear,
    busy: (text) => {
      clear()
      message = () => said(text)
      drawNote()
    }
  }
}
