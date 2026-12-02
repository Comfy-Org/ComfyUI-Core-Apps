import { recipeNegativePrompt } from './workflows.js'

// The same disclosure previews a saved value or opens an inline editor for a draft.
export function negativePromptDetails(label, onInput) {
  const element = document.createElement('details')
  element.className = 'negative-details'
  const summary = document.createElement('summary')
  summary.append('Negative prompt ')
  if (label) summary.setAttribute('aria-label', label)
  const preview = document.createElement('span')
  preview.className = 'negative-preview'
  summary.append(preview)
  const field = document.createElement(onInput ? 'textarea' : 'p')
  const note = document.createElement('small')
  if (onInput) {
    field.className = 'ds-textarea'
    field.dataset.resize = 'vertical'
    field.rows = 2
    field.placeholder = 'Things to leave out, separated by commas'
    field.setAttribute('aria-label', label)
    note.id = 'negative-hint-' + crypto.randomUUID()
    field.setAttribute('aria-describedby', note.id)
    field.oninput = () => {
      preview.textContent = field.value.trim() || 'None'
      onInput(field.value)
    }
  }
  element.append(summary, field, note)
  function update(value, hint = '') {
    element.hidden = value === undefined
    if (element.hidden) {
      element.open = false
      return
    }
    preview.textContent = value.trim() || 'None'
    if (onInput) {
      if (field.value !== value) field.value = value
    } else field.textContent = value.trim() || 'None'
    note.textContent = hint
    note.hidden = !hint
  }
  return { element, update }
}

export function savedNegativeDetails(settings) {
  const value = recipeNegativePrompt(settings)
  if (value === undefined) return
  const details = negativePromptDetails()
  details.update(value)
  return details.element
}
