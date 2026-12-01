export const png = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
      'image/png',
    ),
  )

export async function visionReference({ blob, width, height }) {
  const longest = Math.max(width, height)
  if (longest <= 1280) return blob
  const bitmap = await createImageBitmap(blob)
  const preview = document.createElement('canvas')
  preview.width = Math.max(1, Math.round((width * 1280) / longest))
  preview.height = Math.max(1, Math.round((height * 1280) / longest))
  const ctx = preview.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, preview.width, preview.height)
  bitmap.close()
  return png(preview)
}

export class Artboard {
  constructor(
    surface,
    board,
    img,
    overlay,
    onChange,
    onSelectionChange,
    fitButton = document.getElementById('fit'),
  ) {
    Object.assign(this, {
      surface,
      board,
      img,
      overlay,
      cursor: board.querySelector('.brush-cursor'),
      onChange,
      onSelectionChange,
      fitButton,
      tool: 'pan',
      strokes: [],
      undoSteps: [],
      redoSteps: [],
      views: new WeakMap(),
      size: 6,
      zoom: 1,
      x: 0,
      y: 0,
    })
    this.surface.addEventListener('pointerdown', (e) => this.down(e))
    this.surface.addEventListener('pointermove', (e) => this.move(e))
    this.surface.addEventListener('pointerleave', () => {
      this.cursor.hidden = true
    })
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.surface.addEventListener(name, (e) => {
        if (this.drag?.id === e.pointerId) this.finishDrag()
      })
    }
    this.surface.addEventListener(
      'wheel',
      (e) => {
        if (e.target.closest('button') || !e.deltaY) return
        e.preventDefault()
        this.scale(e.deltaY < 0 ? 1.12 : 1 / 1.12, e)
      },
      { passive: false },
    )
    this.observer = new ResizeObserver(() => this.layout())
    this.observer.observe(surface)
  }
  setImage(record) {
    if (record === this.record) return
    if (this.record) {
      const { strokes, undoSteps, redoSteps, zoom, x, y } = this
      this.views.set(this.record, { strokes, undoSteps, redoSteps, zoom, x, y })
    }
    this.finishDrag()
    this.record = record
    this.cursor.hidden = true
    this.setBrushSize(this.size)
    this.img.src = record.url
    this.overlay.width = record.width
    this.overlay.height = record.height
    const strokes = record.draftSelection ?? []
    Object.assign(
      this,
      this.views.get(record) ?? {
        strokes,
        undoSteps: strokes.map((stroke) => ({ stroke })),
        redoSteps: [],
        zoom: 1,
        x: 0,
        y: 0,
      },
    )
    if (this.strokes.length) this.paint()
    this.layout()
    this.onChange()
  }
  fit() {
    this.zoom = 1
    this.x = 0
    this.y = 0
    this.layout()
  }
  scale(factor, pointer) {
    const next = Math.max(0.25, Math.min(6, this.zoom * factor))
    if (pointer) {
      const box = this.board.getBoundingClientRect()
      const shift = 1 - next / this.zoom
      this.x += shift * (pointer.clientX - box.left - box.width / 2)
      this.y += shift * (pointer.clientY - box.top - box.height / 2)
    }
    this.zoom = next
    this.layout()
  }
  layout() {
    if (!this.record) return
    const margin = this.surface.clientWidth < 450 ? 45 : 72
    const scale =
      Math.min(
        (this.surface.clientWidth - margin) / this.record.width,
        (this.surface.clientHeight - 32) / this.record.height,
      ) * this.zoom
    this.board.style.width = Math.max(1, this.record.width * scale) + 'px'
    this.board.style.height = Math.max(1, this.record.height * scale) + 'px'
    this.board.style.transform = `translate(-50%,-50%) translate(${this.x}px,${this.y}px)`
    this.fitButton.textContent = this.zoom === 1 ? 'Fit' : Math.round(this.zoom * 100) + '%'
  }
  selectTool(name) {
    this.finishDrag()
    this.tool = name
    this.cursor.hidden = true
    this.surface.classList.toggle('painting', name === 'brush')
    this.onChange()
  }
  finishDrag() {
    if (this.drag?.tool === 'brush') this.onSelectionChange(this.record, this.strokes)
    this.drag = null
  }
  setBrushSize(size) {
    this.size = size
    if (!this.record) return
    const { width, height } = this.record
    const diameter = Math.min(width, height) * size
    this.cursor.style.width = diameter / width + '%'
    this.cursor.style.height = diameter / height + '%'
  }
  point(e) {
    const r = this.board.getBoundingClientRect()
    return [
      ((e.clientX - r.left) / r.width) * this.overlay.width,
      ((e.clientY - r.top) / r.height) * this.overlay.height,
    ]
  }
  down(e) {
    if (!this.record || this.drag || e.button !== 0 || e.target.closest('button,.tools')) return
    const [x, y] = this.point(e)
    if (this.tool === 'brush' && (x < 0 || y < 0 || x > this.overlay.width || y > this.overlay.height)) return
    this.surface.focus({ preventScroll: true })
    this.surface.setPointerCapture(e.pointerId)
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, tool: this.tool }
    if (this.tool === 'brush') {
      const stroke = {
        width: (Math.min(this.record.width, this.record.height) * this.size) / 100,
        points: [[x, y]],
      }
      this.strokes.push(stroke)
      this.undoSteps.push({ stroke })
      this.redoSteps.length = 0
      this.paint()
      this.onChange()
    }
  }
  move(e) {
    if (this.tool === 'brush' && this.record) {
      const [x, y] = this.point(e)
      const { width, height } = this.record
      this.cursor.hidden =
        e.pointerType === 'touch' ||
        Boolean(e.target.closest('.tools')) ||
        x < 0 ||
        y < 0 ||
        x > width ||
        y > height
      if (!this.cursor.hidden) {
        this.cursor.style.left = (100 * x) / width + '%'
        this.cursor.style.top = (100 * y) / height + '%'
      }
      if (this.drag?.id === e.pointerId && this.drag.tool === 'brush') {
        this.strokes.at(-1).points.push([x, y])
        this.paint()
      }
      return
    }
    if (!this.drag || this.drag.id !== e.pointerId) return
    this.x += e.clientX - this.drag.x
    this.y += e.clientY - this.drag.y
    this.drag.x = e.clientX
    this.drag.y = e.clientY
    this.layout()
  }
  paint(ctx = this.overlay.getContext('2d'), color = '#d7ff88', strokes = this.strokes) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    if (color === 'white') {
      ctx.fillStyle = 'black'
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = color
    ctx.fillStyle = color
    for (const { width, points } of strokes) {
      const [x, y] = points[0]
      ctx.beginPath()
      ctx.arc(x, y, width / 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.lineWidth = width
      ctx.moveTo(x, y)
      for (const [px, py] of points) ctx.lineTo(px, py)
      ctx.stroke()
    }
  }
  restoreSelection(strokes) {
    this.drag = null
    this.strokes = strokes
    this.undoSteps = strokes.map((stroke) => ({ stroke }))
    this.redoSteps = []
    this.onSelectionChange(this.record, this.strokes)
    this.paint()
    this.onChange()
  }
  clear() {
    if (!this.strokes.length) return
    this.drag = null
    this.undoSteps.push({ cleared: this.strokes })
    this.redoSteps.length = 0
    this.strokes = []
    this.onSelectionChange(this.record, this.strokes)
    this.paint()
    this.onChange()
  }
  undo() {
    const step = this.undoSteps.pop()
    if (!step) return
    this.drag = null
    if (step.stroke) this.strokes.pop()
    else this.strokes = step.cleared
    this.redoSteps.push(step)
    this.onSelectionChange(this.record, this.strokes)
    this.paint()
    this.onChange()
  }
  redo() {
    const step = this.redoSteps.pop()
    if (!step) return
    this.drag = null
    if (step.stroke) this.strokes.push(step.stroke)
    else this.strokes = []
    this.undoSteps.push(step)
    this.onSelectionChange(this.record, this.strokes)
    this.paint()
    this.onChange()
  }
  bounds({ width, height }, strokes) {
    if (!strokes.length) return null
    let left = width,
      right = 0,
      top = height,
      bottom = 0
    for (const stroke of strokes) {
      const radius = stroke.width / 2
      for (const [x, y] of stroke.points) {
        left = Math.min(left, x - radius)
        right = Math.max(right, x + radius)
        top = Math.min(top, y - radius)
        bottom = Math.max(bottom, y + radius)
      }
    }
    const context = Math.max(64, Math.max(right - left, bottom - top) / 3)
    const x = Math.max(0, Math.floor(left - context))
    const y = Math.max(0, Math.floor(top - context))
    return {
      x,
      y,
      width: Math.min(width, Math.ceil(right + context)) - x,
      height: Math.min(height, Math.ceil(bottom + context)) - y,
    }
  }
  async mask({ width, height }, strokes) {
    if (!strokes.length) return null
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    this.paint(canvas.getContext('2d'), 'white', strokes)
    return png(canvas)
  }
}
