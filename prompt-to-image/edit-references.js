import { models } from './workflows.js'

export function mountEditReferences($, entries, { source, viewingResult, openSource, importFiles, changed }) {
  let ids = []
  let picked
  const dialog = $('reference-library')
  const addButton = $('edit-references')
  const limit = () => models[$('model').value]?.maxEditImages ?? 0
  const thumbnail = (entry) => {
    const image = document.createElement('img')
    image.alt = ''
    image.src = entry.url
    image.loading = 'lazy'
    return image
  }

  function draw() {
    const row = $('edit-inputs')
    $('edit-reference-label').textContent = ids.length ? 'Manage references (' + ids.length + ')' : 'Add reference images'
    row.replaceChildren()
    const base = source()
    row.hidden = !base || (!ids.length && !viewingResult())
    if (row.hidden) return
    for (const [i, id] of [base.id, ...ids].entries()) {
      const entry = entries.get(id)
      const chip = document.createElement('span')
      chip.className = 'edit-ref-chip'
      const item = document.createElement(i === 0 && viewingResult() ? 'button' : 'span')
      item.append(thumbnail(entry), (i === 0 ? 'Source v' : 'v') + entry.number)
      item.title = entry.name
      if (item.tagName === 'BUTTON') {
        item.type = 'button'
        item.className = 'ds-button'
        item.dataset.size = 'sm'
        item.dataset.variant = 'textonly'
        item.title = 'View the original source and edit its selection'
        item.onclick = openSource
      }
      chip.append(item)
      if (i) {
        const remove = document.createElement('button')
        remove.type = 'button'
        remove.className = 'ds-button'
        remove.dataset.size = 'icon-sm'
        remove.dataset.variant = 'textonly'
        remove.textContent = '×'
        remove.setAttribute('aria-label', 'Remove reference v' + entry.number)
        remove.onclick = () => {
          set(ids.filter((ref) => ref !== id))
          addButton.focus()
        }
        chip.append(remove)
      }
      row.append(chip)
    }
  }

  function set(next, { notify = true } = {}) {
    const previous = ids
    ids = [...new Set(next)].filter((id) => entries.has(id) && id !== source()?.id)
    draw()
    if (notify && (previous.length !== ids.length || ids.some((id, i) => id !== previous[i]))) changed()
  }
  function add(next) {
    const combined = [...new Set([...ids, ...next])].filter((id) => id !== source()?.id)
    if (combined.length >= limit()) return 'Choose at most ' + (limit() - 1) + ' references for this model.'
    set(combined)
  }
  function updateChoices() {
    for (const input of $('library-options').querySelectorAll('input'))
      input.disabled = !input.checked && picked.size >= limit() - 1
    $('library-add').disabled = picked.size >= limit()
  }
  addButton.onclick = () => {
    picked = new Set(ids)
    const choices = $('library-options')
    choices.replaceChildren()
    for (const entry of Array.from(entries.values()).reverse()) {
      if (entry.id === source()?.id) continue
      const label = document.createElement('label')
      label.className = 'ds-check-label'
      const check = document.createElement('input')
      check.type = 'checkbox'
      check.className = 'ds-checkbox'
      check.checked = picked.has(entry.id)
      check.onchange = () => {
        if (check.checked) picked.add(entry.id)
        else picked.delete(entry.id)
        updateChoices()
      }
      const caption = document.createElement('span')
      caption.textContent = 'v' + entry.number + ' · ' + entry.name
      label.title = caption.textContent
      label.append(check, thumbnail(entry), caption)
      choices.append(label)
    }
    $('library-empty').textContent = 'Import a file to add your first reference.'
    $('library-empty').hidden = Boolean(choices.childElementCount)
    updateChoices()
    dialog.showModal()
  }
  $('library-cancel').onclick = () => dialog.close()
  $('library-add').onclick = () => {
    set(picked)
    dialog.close()
  }
  $('library-import').onclick = () => $('reference-files').click()
  $('reference-files').onchange = (event) => {
    const files = Array.from(event.target.files)
    if (!files.length) return
    if (dialog.open) {
      set(picked)
      dialog.close()
    }
    importFiles(files)
    event.target.value = ''
  }
  addButton.ondragover = (event) => {
    event.preventDefault()
    addButton.dataset.variant = 'secondary'
  }
  addButton.ondragleave = () => {
    addButton.dataset.variant = 'outline'
  }
  addButton.ondrop = (event) => {
    event.preventDefault()
    addButton.dataset.variant = 'outline'
    importFiles(Array.from(event.dataTransfer.files))
  }
  return { ids: () => [...ids], set, add }
}
