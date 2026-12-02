import { installedLoras } from './engine.js'
import { includedLoraNames, installedFilename } from './workflows.js'

export function mountLoras($, destination, onChange, localBuild) {
  const selections = new Map()
  let model,
    names = [],
    listedDestination,
    requestNumber = 0
  function key() {
    const build = localBuild()
    return build ? JSON.stringify(['local', build, model]) : destination() + '/' + model
  }
  function selected() {
    const current = key()
    const legacy = destination() + '/' + model
    if (current !== legacy && !selections.has(current) && selections.has(legacy)) {
      selections.set(current, selections.get(legacy))
      selections.delete(legacy)
    }
    return selections.get(current) ?? []
  }

  function draw() {
    const stack = selected()
    $('lora-count').textContent = stack.length ? ' (' + stack.length + ')' : ''
    const included = includedLoraNames(model)
    $('included-lora').hidden = !included.length
    $('included-lora').textContent = included.length ? 'Included at strength 1 · ' + included.join(', ') : ''
    const choices = names.filter(
      (name) => !stack.some((entry) => entry.name === name) && !installedFilename([name], included),
    )
    $('lora-file').replaceChildren(
      new Option(
        choices.length ? 'Choose a LoRA…' : names.length ? 'All LoRAs already in use' : 'No LoRAs listed',
        '',
      ),
      ...choices.map((name) => new Option(name, name)),
    )
    $('lora-file').disabled = !choices.length
    $('lora-stack').replaceChildren(
      ...stack.map((entry) => {
        const row = document.createElement('li')
        const title = document.createElement('strong')
        title.textContent = entry.name
        const label = document.createElement('label')
        label.textContent = 'Strength'
        const strength = document.createElement('input')
        Object.assign(strength, {
          className: 'ds-input',
          type: 'number',
          min: '-100',
          max: '100',
          step: 'any',
          required: true,
          value: String(entry.strength),
          title: 'Strength applied to the model and text encoder',
        })
        strength.setAttribute('aria-label', 'Strength for ' + entry.name)
        strength.oninput = () => {
          entry.strength = strength.valueAsNumber
        }
        label.append(strength)
        const remove = document.createElement('button')
        remove.type = 'button'
        remove.className = 'ds-button'
        remove.dataset.size = 'sm'
        remove.textContent = 'Remove'
        remove.setAttribute('aria-label', 'Remove ' + entry.name)
        remove.onclick = () => {
          selections.set(
            key(),
            stack.filter((item) => item !== entry),
          )
          draw()
          onChange()
          $('lora-file').focus()
        }
        row.append(title, label, remove)
        return row
      }),
    )
  }

  async function refresh() {
    const request = ++requestNumber
    const where = destination()
    listedDestination = undefined
    names = []
    draw()
    $('lora-note').textContent = 'Reading LoRAs from ComfyUI…'
    try {
      const files = await installedLoras(where, localBuild())
      if (request !== requestNumber) return
      names = files
      listedDestination = where
      $('lora-note').textContent = files.length
        ? 'Choose a LoRA trained for the selected model.'
        : where === 'cloud'
          ? 'No LoRAs are available in this Cloud workspace.'
          : 'Add a compatible file to models/loras, then refresh the list.'
    } catch (error) {
      if (request !== requestNumber) return
      $('lora-note').textContent = error.message
    }
    draw()
  }

  $('lora-panel').ontoggle = () => {
    if ($('lora-panel').open && listedDestination !== destination()) refresh()
  }
  $('lora-refresh').onclick = refresh
  function changeDestination() {
    ++requestNumber
    listedDestination = undefined
    names = []
    draw()
    if ($('lora-panel').open) refresh()
  }
  $('lora-file').onchange = () => {
    const name = $('lora-file').value
    if (!name) return
    selections.set(key(), [...selected(), { name, strength: 1 }])
    draw()
    $('lora-stack').lastElementChild.querySelector('input').focus()
  }
  return {
    selected,
    changeDestination,
    snapshot: () => Array.from(selections),
    restore(stacks) {
      for (const [key, stack] of stacks) selections.set(key, stack)
    },
    useModel(id, restored) {
      model = id
      if (restored) selections.set(key(), structuredClone(restored))
      draw()
    },
  }
}
