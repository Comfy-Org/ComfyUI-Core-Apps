/** Wires a Fast / Best picker remembered per app: `get()` reads it, `hint(lines)` sets each button's note and tooltip. */
export function qualityPicker(seg, appKey, onChange = () => {}) {
  const key = `${appKey}:quality`
  const saved = localStorage.getItem(key)
  let value = saved === 'best' || saved === 'fast' ? saved : 'fast'
  const draw = () => {
    for (const b of seg.querySelectorAll('[data-quality]'))
      b.classList.toggle('on', b.dataset.quality === value)
  }
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-quality]')
    if (!b || b.disabled) return
    value = b.dataset.quality
    localStorage.setItem(key, value)
    draw()
    onChange(value)
  })
  draw()
  return {
    get: () => value,
    hint(lines) {
      for (const b of seg.querySelectorAll('[data-quality]')) {
        const line = lines[b.dataset.quality]
        if (line == null) continue
        b.title = line
        const small = b.querySelector('small')
        if (small) small.textContent = line
      }
    }
  }
}
