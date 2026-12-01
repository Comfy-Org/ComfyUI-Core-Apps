// Measure at the current wrap width. An explicit height from the resize handle can still be larger.
export function fitTextarea(field) {
  let lastWidth, lastValue
  return () => {
    const width = field.clientWidth
    if (!width || (width === lastWidth && field.value === lastValue)) return
    lastWidth = width
    lastValue = field.value
    const height = field.style.height
    field.style.minHeight = ''
    field.style.height = '0px'
    const needed = field.scrollHeight + field.offsetHeight - field.clientHeight
    field.style.minHeight = needed + 'px'
    field.style.height = height
  }
}
