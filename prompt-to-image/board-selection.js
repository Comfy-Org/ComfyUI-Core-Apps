import { maxReferences } from './mood.js'
import { models } from './workflows.js'

export function mountBoardSelection({
  $,
  entries,
  edit,
  mix,
  regenerate,
  destination,
  changed,
  toggleReference,
}) {
  const selected = new Set()
  let references
  const editButton = $('edit-selected')
  const mixButton = $('mix-selected')
  const regenerateButton = $('reroll-selected')
  const recipes = () => Array.from(selected, (id) => entries.get(id)).filter((entry) => entry?.settings)
  function updateRegenerate() {
    const count = recipes().length
    regenerateButton.hidden = count === 0
    const cloud = destination() === 'cloud'
    regenerateButton.textContent = 'Regenerate (' + count + ')' + (cloud ? ' · Cloud' : '')
    if (count) {
      const model = models[$('model').value].label
      const location = cloud ? 'Comfy Cloud (uses credits)' : 'this computer'
      regenerateButton.title = `Regenerate selected images with new seeds using ${model} on ${location}`
    }
  }
  function displayButton(button, index) {
    button.setAttribute('aria-pressed', String(index >= 0))
    button.disabled = Boolean(references && index < 0 && references.size >= maxReferences)
    if (references) {
      button.textContent = index < 0 ? '+' : String(index + 1)
      button.title = index < 0 ? 'Add as a reference' : 'Remove from references'
      return
    }
    button.textContent = index === 0 ? '1 · Base' : index < 0 ? '+' : String(index + 1)
    button.title =
      index < 0
        ? 'Select image for editing or mixing'
        : 'Remove ' + (index === 0 ? 'base image' : 'image ' + (index + 1)) + ' from selection'
  }
  function updateButtons() {
    const ids = Array.from(references ?? selected)
    const order = new Map(ids.map((id, index) => [id, index]))
    for (const button of $('image-board').querySelectorAll('.card-select'))
      displayButton(button, order.get(button.dataset.id) ?? -1)
    $('board-defaults').hidden = Boolean(references) || selected.size > 0
    $('board-selection').hidden = Boolean(references) || !selected.size
  }
  function refresh() {
    const ids = Array.from(selected)
    updateButtons()
    updateRegenerate()
    if (ids.length) {
      $('selected-count').textContent = ids.length + ' selected · Base v' + entries.get(ids[0]).number
      editButton.disabled = ids.length > models.minimax.maxEditImages
      mixButton.disabled = ids.length > maxReferences
      editButton.textContent = editButton.disabled
        ? 'Edit (max ' + models.minimax.maxEditImages + ')'
        : ids.length > models.qwen.maxEditImages
          ? 'Edit with H3'
          : ids.length === 1
            ? 'Edit image'
            : 'Edit together'
      mixButton.dataset.variant = ids.length === 1 ? 'outline' : 'secondary'
      mixButton.textContent = mixButton.disabled
        ? 'Mix (max ' + maxReferences + ')'
        : ids.length === 1
          ? 'Create variations'
          : 'Mix mood'
    }
    changed(ids)
  }
  function replace(ids) {
    selected.clear()
    for (const id of ids) if (entries.has(id)) selected.add(id)
    refresh()
  }
  function clear() {
    if (!selected.size) return false
    const first = $('image-board').querySelector('.card-select[aria-pressed="true"]')
    replace([])
    first?.focus({ preventScroll: true })
    return true
  }
  editButton.onclick = () => edit(Array.from(selected))
  mixButton.onclick = () => mix(Array.from(selected))
  regenerateButton.onclick = () => {
    const group = Symbol()
    for (const entry of recipes()) regenerate(entry, group)
  }
  $('clear-selected').onclick = clear
  return {
    replace,
    clear,
    updateRegenerate,
    setReferences(ids) {
      references = ids
      updateButtons()
    },
    snapshot: () => Array.from(selected),
    button(entry) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'ds-button card-select'
      button.dataset.size = 'sm'
      button.dataset.id = entry.id
      button.setAttribute('aria-label', 'Select image ' + entry.number + ' · ' + entry.name)
      displayButton(button, Array.from(references ?? selected).indexOf(entry.id))
      button.onclick = () => {
        if (references) {
          toggleReference(entry.id)
          return
        }
        if (!selected.delete(entry.id)) selected.add(entry.id)
        refresh()
      }
      return button
    },
  }
}
