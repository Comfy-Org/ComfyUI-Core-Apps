export function setMeter(meter, fraction) {
  if (fraction == null) {
    meter.removeAttribute('aria-valuenow')
    meter.firstElementChild.style.removeProperty('width')
  } else {
    const percent = Math.round(fraction * 100)
    meter.setAttribute('aria-valuenow', String(percent))
    meter.firstElementChild.style.width = percent + '%'
  }
}

export function runProgress(label, cancel) {
  const element = document.createElement('div')
  element.className = 'run-progress'
  const state = document.createElement('small')
  const meter = document.createElement('div')
  meter.className = 'live-total'
  meter.setAttribute('role', 'progressbar')
  meter.setAttribute('aria-label', label)
  meter.append(document.createElement('i'))
  element.append(state)
  let button
  if (cancel) {
    button = document.createElement('button')
    button.type = 'button'
    button.className = 'ds-button cancel-generation'
    button.dataset.size = 'sm'
    button.textContent = 'Cancel'
    button.setAttribute('aria-label', 'Cancel ' + label)
    button.onclick = cancel
    element.append(button)
  }
  element.append(meter)
  return {
    element,
    update(text, fraction, canCancel) {
      if (button) button.disabled = !canCancel
      state.textContent = text
      state.title = label + ' · ' + text
      meter.setAttribute('aria-valuetext', text)
      setMeter(meter, fraction)
    },
  }
}
