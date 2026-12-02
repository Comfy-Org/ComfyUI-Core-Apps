import { maxReferences, maxVariations, preferredVisionModel } from './mood.js'
import { negativePromptDetails } from './negative-prompt.js'
import { generationPrompt } from './source-prompt.js'
import { models, recipeNegativePrompt, scopedNegativePrompt } from './workflows.js'

export const variationSetsKey = 'riff:variation-sets:v1'

function button(label, action) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'ds-button'
  el.dataset.size = 'md'
  el.textContent = label
  el.onclick = action
  return el
}
function target(s) {
  return [
    models[s.model].label,
    s.width + ' × ' + s.height,
    s.where === 'cloud' ? 'Comfy Cloud · uses credits' : 'This computer',
  ].join(' · ')
}

export function mountVariations({
  $,
  entries,
  idb,
  submit,
  write,
  generate,
  settings,
  validSettings,
  imageCard,
  placeOnBoard,
  reserveBoardOrder,
  openSource,
  openMood,
  setBoardReferences,
  usePrompt,
  report,
  trackRun,
}) {
  let referenceIds = new Set()
  let negativeDraft
  const directionField = $('mood-direction')
  const instruction = $('mood-guidance')
  const instructionDrafts = new Map()
  let previousPreset
  const composerHint = 'Applies to every image in this set.'
  const composerNegative = negativePromptDetails('Negative prompt for these ideas', (value) => {
    negativeDraft = value
    composerNegative.update(value, composerHint)
  })
  instruction.closest('.mood-fields').after(composerNegative.element)
  const batches = new Map()
  const images = new Map()
  for (let i = 1; i <= maxVariations; i++) $('mood-count').add(new Option(String(i), String(i)))
  function preferredCount() {
    const count = Number(localStorage.getItem('riff:variation-count'))
    return Number.isInteger(count) && count >= 1 && count <= maxVariations ? count : 5
  }
  $('vision-model').onchange = () => localStorage.setItem('riff:vision-model', $('vision-model').value)

  function addReferenceOption(entry) {
    const label = document.createElement('label')
    label.className = 'ds-check-label'
    const check = document.createElement('input')
    check.type = 'checkbox'
    check.className = 'ds-checkbox'
    check.value = entry.id
    check.checked = referenceIds.has(entry.id)
    check.disabled = !check.checked && referenceIds.size >= maxReferences
    const img = document.createElement('img')
    img.src = entry.url
    img.alt = ''
    const caption = document.createElement('span')
    caption.textContent = 'v' + entry.number + ' · ' + entry.name
    label.title = caption.textContent
    label.append(check, img, caption)
    $('reference-options').append(label)
    check.onchange = () => toggleReference(entry.id)
  }
  function toggleReference(id) {
    if (!referenceIds.delete(id) && referenceIds.size < maxReferences) referenceIds.add(id)
    refresh()
  }
  function close() {
    $('mood-composer').hidden = true
    setBoardReferences(null)
  }

  function refresh() {
    if (batches.size) {
      const selected = settings()
      for (const view of batches.values()) {
        view.meta.textContent = target(selected)
        view.refreshNegative(selected)
        updateMoreButton(view, selected)
      }
      updateQueueButton()
    }
    if (!$('mood-composer').hidden) {
      $('mood-target').textContent = target(settings())
      const ideas = directionField.value === 'ideas'
      const mix = directionField.value === 'mix'
      const custom = directionField.value === 'custom'
      const refs = Array.from(referenceIds, (id) => entries.get(id))
      const primary = refs[0]
      const inherited = negativeDraft === undefined && recipeNegativePrompt(primary?.settings) !== undefined
      composerNegative.update(
        scopedNegativePrompt(settings(), primary?.settings, negativeDraft),
        composerHint + (inherited ? ' Copied from version ' + primary.number + '.' : ''),
      )
      $('mood-source').hidden = !primary
      if (primary) $('mood-source').src = primary.url
      $('mood-from').textContent =
        refs.length > 1
          ? 'From versions ' + refs.map((entry) => entry.number).join(', ')
          : mix
            ? 'Choose at least two images from the board.'
            : primary
              ? 'From version ' + primary.number + ' · ' + primary.name
              : 'Choose a reference image.'
      if (ideas) {
        const withPrompts = refs.filter(generationPrompt).length
        if (withPrompts) {
          const source = refs.length === 1 ? 'From version ' + primary.number : 'From ' + refs.length + ' images'
          $('mood-from').textContent = source + (withPrompts === 1 ? ' · Includes saved prompt'
            : ' · Includes ' + withPrompts + ' saved prompts')
        }
      }
      const countLabel = refs.length === maxReferences ? refs.length + ' of ' + maxReferences : refs.length
      $('reference-summary').textContent = 'Reference images (' + countLabel + ')'
      for (const check of $('reference-options').querySelectorAll('input')) {
        check.checked = referenceIds.has(check.value)
        check.disabled = !check.checked && refs.length >= maxReferences
      }
      setBoardReferences(referenceIds)
      const ready = refs.length >= (mix ? 2 : 1) && (!custom || Boolean(instruction.value.trim()))
      for (const id of ['auto-variations', 'write-variations']) $(id).disabled = !ready
      $('mood-title').textContent = mix
        ? 'Mix images'
        : ideas
          ? 'Suggest prompts'
          : 'Create variations'
      $('mood-quantity').textContent = ideas ? 'Prompts' : 'Variations'
      $('mood-guidance-label').textContent = custom ? 'Your instruction' : 'Your instruction (optional)'
      instruction.placeholder = mix
        ? 'What should each image contribute?'
        : ideas ? 'What should the ideas explore?' : 'Type your own direction, e.g. keep the scene and vary only the colors.'
      const n = Number($('mood-count').value)
      $('write-variations').textContent = ideas
        ? 'Suggest ' + n + (n === 1 ? ' prompt' : ' prompts')
        : 'Preview prompts'
      $('auto-variations').textContent = 'Generate ' + n + (n === 1 ? ' image' : ' images')
      $('write-variations').dataset.variant = ideas ? 'primary' : 'secondary'
      $('auto-variations').dataset.variant = ideas ? 'secondary' : 'primary'
    }
  }
  function open(entry, direction, retry) {
    $('mood-count').value = String(retry?.count ?? preferredCount())
    $('vision-model').value = retry?.visionModel ?? preferredVisionModel()
    instruction.value = retry?.guidance ?? ''
    if (direction === 'similar') {
      direction = 'custom'
      instruction.value ||= 'Keep the original subject and setting. Vary the viewpoint or moment.'
    }
    directionField.value = direction
    instructionDrafts.clear()
    instructionDrafts.set(direction, instruction.value)
    previousPreset = undefined
    negativeDraft = retry?.reviewNegativePrompt ?? recipeNegativePrompt(retry?.settings)
    composerNegative.element.open = false
    referenceIds = new Set()
    for (const id of retry?.sources ?? [entry?.id]) if (entries.has(id)) referenceIds.add(id)
    $('reference-options').replaceChildren()
    for (const image of entries.values()) addReferenceOption(image)
    $('reference-picker').open = direction === 'mix' && referenceIds.size < 2
    $('mood-composer').hidden = false
    refresh()
    $('image-board').scrollTop = 0
    const firstControl = $('reference-picker').open
      ? $('reference-options').querySelector('input:not(:checked)') ?? $('mood-count')
      : direction === 'ideas' || direction === 'mix' ? $('mood-count') : instruction
    firstControl.focus({ preventScroll: true })
  }
  directionField.onchange = () => {
    previousPreset = undefined
    instruction.value = instructionDrafts.get(directionField.value) ?? ''
    if (directionField.value === 'mix') $('reference-picker').open = true
    if (directionField.value === 'custom') instruction.focus()
    refresh()
  }
  instruction.oninput = () => {
    const from = directionField.value
    const hadText = Boolean(instructionDrafts.get(from)?.trim())
    const hasText = Boolean(instruction.value.trim())
    if (hasText && ['scene', 'setting', 'different'].includes(from)) {
      previousPreset = from
      directionField.value = 'custom'
    } else if (!hasText && from === 'custom' && previousPreset) {
      instructionDrafts.delete('custom')
      directionField.value = previousPreset
      previousPreset = undefined
    }
    instructionDrafts.set(directionField.value, hasText ? instruction.value : '')
    if (from !== directionField.value || hasText !== hadText) refresh()
  }
  $('mood-count').onchange = () => {
    localStorage.setItem('riff:variation-count', $('mood-count').value)
    refresh()
  }
  function save(batch) {
    const record = structuredClone(batch)
    return idb.update('versions', variationSetsKey, (old) => ({ ...old, [record.id]: record })).catch(report)
  }

  function setTitle(batch) {
    const count = batch.items.length || batch.count
    if (batch.direction === 'ideas') return count + (count === 1 ? ' suggested prompt' : ' suggested prompts')
    if (batch.direction === 'mix') return 'Image mix · ' + count + (count === 1 ? ' prompt' : ' prompts')
    const subject = {
      scene: 'Same subject and setting',
      setting: 'Change setting only',
      custom: 'Custom instruction',
      similar: 'Subject variations',
    }[batch.direction] ?? 'Different subjects'
    return subject + ' · ' + count + (count === 1 ? ' variation' : ' variations')
  }

  function makeImagesOnRepeat(view) {
    return view.batch.auto || view.items.some((item) => item.busy() || images.has(item.id))
  }
  function updateMoreButton(view, selected) {
    const { batch, more } = view
    const count = batch.count ?? batch.items.length
    const render = makeImagesOnRepeat(view)
    const noun = render ? 'image' : 'prompt'
    const verb = render ? 'Generate' : batch.direction === 'ideas' ? 'Suggest' : 'Write'
    more.hidden = !view.items.length
    more.textContent = verb + ' ' + count + ' more ' + noun + (count === 1 ? '' : 's') +
      (selected.where === 'cloud' ? ' · Cloud' : '')
    more.title = 'Try new variations with the same references and instruction' +
      (render ? ' and render them with ' + models[selected.model].label : ' for review')
  }
  function repeatSet(view) {
    const { batch } = view
    const direction = batch.direction === 'similar' ? (batch.guidance ? 'custom' : 'scene') : batch.direction
    return propose({
      sources: batch.sources ?? [batch.source],
      direction,
      guidance: batch.guidance,
      negativePrompt: view.getNegative(),
      count: batch.count ?? batch.items.length,
      visionModel: batch.visionModel ?? preferredVisionModel(),
      series: batch.series ?? batch.id,
    }, makeImagesOnRepeat(view))
  }

  function group(batch, order) {
    const panel = document.createElement('section')
    panel.className = 'variation-set'
    const header = document.createElement('div')
    header.className = 'set-heading'
    const name = document.createElement('h2')
    const ref = entries.get(batch.source)
    name.textContent = setTitle(batch)
    header.append(name)
    for (const id of batch.sources ?? [ref.id]) {
      const image = entries.get(id)
      if (!image) continue
      const refButton = button('Source · v' + image.number, (event) => openSource(image, event.currentTarget))
      refButton.title = image.name
      refButton.classList.add('source-link')
      refButton.dataset.size = 'sm'
      refButton.dataset.variant = 'textonly'
      const thumb = document.createElement('img')
      thumb.alt = ''
      thumb.src = image.url
      refButton.prepend(thumb)
      header.append(refButton)
    }
    const meta = document.createElement('small')
    meta.hidden = true
    meta.textContent = target(settings())
    const note = document.createElement('p')
    note.setAttribute('role', 'status')
    const grid = document.createElement('div')
    grid.className = 'board-grid'
    const all = button('', () => runReady([view]))
    const more = button('', () => repeatSet(view))
    more.hidden = true
    header.append(more, all)
    all.classList.add('generate-set')
    all.dataset.variant = 'primary'
    all.textContent = 'Generate all'
    all.disabled = true
    const progress = document.createElement('small')
    progress.className = 'set-progress'
    progress.setAttribute('role', 'status')
    const negative = negativePromptDetails('Negative prompt for remaining images', setNegative)
    negative.element.hidden = true
    function getNegative(selected = settings()) {
      return scopedNegativePrompt(selected, batch.settings, batch.reviewNegativePrompt)
    }
    function setNegative(value) {
      batch.reviewNegativePrompt = value
      negative.update(value, 'Applies to images you queue next in this set.')
      save(batch)
    }
    function refreshNegative(selected) {
      const pending = view.items.some((item) => !images.has(item.id))
      negative.update(pending ? getNegative(selected) : undefined, 'Applies to images you queue next in this set.')
    }
    panel.append(header, meta, progress, note, negative.element, grid)
    if (batch.direction === 'custom') {
      const brief = document.createElement('p')
      brief.textContent = batch.guidance
      header.after(brief)
    }
    batch.boardOrder = reserveBoardOrder(order)
    const original = batches.get(batch.series)?.panel
    if (original) {
      let series = original.closest('.variation-series')
      if (!series) {
        series = document.createElement('div')
        series.className = 'variation-series'
        series.setAttribute('role', 'group')
        series.setAttribute('aria-label', 'Variation sets from version ' + ref.number)
        series.dataset.boardOrder = original.dataset.boardOrder
        original.before(series)
        series.append(original)
      }
      series.append(panel)
    } else {
      placeOnBoard(panel, batch.boardOrder)
    }
    name.tabIndex = -1
    const view = {
      panel,
      grid,
      note,
      all,
      more,
      name,
      progress,
      meta,
      getNegative,
      refreshNegative,
      items: [],
    }
    view.batch = batch
    batches.set(batch.id, view)
    return view
  }
  function updateAll(view) {
    const count = view.items.filter((item) => item.ready()).length
    const selected = settings()
    view.refreshNegative(selected)
    updateMoreButton(view, selected)
    view.all.disabled = !count
    view.all.textContent = count ? 'Generate all (' + count + ')' : 'Generate all'
    view.all.title = 'Queue every ready prompt in this set'
    const done = view.items.filter((item) => images.has(item.id)).length
    const busy = view.items.filter((item) => item.busy() && !images.has(item.id)).length
    view.meta.hidden = !count && !busy
    view.progress.textContent =
      done + ' of ' + view.batch.items.length + ' saved' + (busy ? ' · ' + busy + ' queued or running' : '')
    updateQueueButton()
  }
  function updateQueueButton() {
    const sets = Array.from(batches.values())
    const total = sets.reduce((sum, set) => sum + set.items.filter((item) => item.ready()).length, 0)
    const global = $('generate-board')
    global.hidden = !sets.some((set) => set.items.length)
    global.disabled = !total
    global.textContent =
      (total ? 'Generate all (' + total + ')' : 'Generate all') +
      (total && settings().where === 'cloud' ? ' · ' + total + ' Cloud' : '')
  }
  function runReady(sets, selected) {
    if (!selected && !validSettings()) return
    selected ??= settings()
    const group = Symbol()
    for (const set of sets) for (const item of set.items) if (item.ready()) item.run(selected, group)
  }
  $('generate-board').onclick = () => runReady(Array.from(batches.values()).reverse()
    .sort((a, b) => b.batch.boardOrder - a.batch.boardOrder))
  function cards(batch, view) {
    view.name.textContent = setTitle(batch)
    const received = batch.items.length
    const partial =
      received < batch.count ? ' · ' + received + ' of ' + batch.count + ' prompts returned' : ''
    view.note.textContent = [batch.mood, batch.writer].filter(Boolean).join(' · ') + partial
    batch.items.forEach((item, index) => {
      const el = document.createElement('article')
      el.className = 'board-card variation-card'
      const result = document.createElement('div')
      const pending = document.createElement('div')
      pending.className = 'variation-progress'
      pending.hidden = true
      const label = document.createElement('label')
      const editor = document.createElement('textarea')
      editor.className = 'ds-textarea'
      editor.dataset.resize = 'vertical'
      label.textContent = (batch.direction === 'ideas' ? 'Prompt ' : 'Variation ') + (index + 1)
      label.htmlFor = editor.id = 'prompt-' + item.id
      editor.rows = 4
      editor.value = item.prompt
      const state = document.createElement('small')
      state.setAttribute('role', 'status')
      const action = button('Generate', () => run())
      const use = button('Use prompt', () => {
        const saved = images.get(item.id)?.settings
        usePrompt(saved?.prompt ?? editor.value.trim(), saved ? recipeNegativePrompt(saved) : getNegative())
      })
      use.classList.add('use-prompt')
      use.dataset.variant = 'textonly'
      let busy = false
      let queuedSettings
      function getNegative() {
        if (busy) return recipeNegativePrompt(queuedSettings)
        const saved = images.get(item.id)?.settings
        return saved ? recipeNegativePrompt(saved) : view.getNegative()
      }
      const ready = () => !busy && !images.has(item.id) && Boolean(editor.value.trim())
      function sync() {
        const finished = images.has(item.id)
        use.disabled = !editor.value.trim()
        action.disabled = !ready()
        action.hidden = busy || finished
        pending.hidden = !busy || finished
        editor.readOnly = busy || finished
        updateAll(view)
      }
      function showImage(entry) {
        result.replaceChildren(imageCard(entry.id))
        state.textContent = 'Saved to project'
        sync()
      }
      async function run(selected, group) {
        if (!ready() || (!selected && !validSettings())) return
        selected ??= settings()
        queuedSettings = { ...selected, negativePrompt: view.getNegative(selected) }
        const focused = document.activeElement === action
        busy = true
        sync()
        state.textContent = ''
        const job = generate(batch, item, queuedSettings, {
          group,
          track: (cancel) => trackRun({ boardHost: pending, label: item.prompt }, cancel),
        })
        if (focused) pending.querySelector('button')?.focus({ preventScroll: true })
        const outcome = await job
        busy = false
        if (!outcome.ok)
          state.textContent = outcome.cancelled ? 'Cancelled · ready to retry' : outcome.error.message
        sync()
      }
      editor.oninput = () => {
        item.prompt = editor.value
        item.edited = true
        save(batch)
        sync()
      }
      editor.onkeydown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.isComposing) {
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat) run()
        }
      }
      const actions = document.createElement('div')
      actions.className = 'variation-actions'
      actions.append(action, pending, use)
      el.append(result, label, editor, state, actions)
      view.grid.append(el)
      view.items.push({ id: item.id, ready, busy: () => busy, run, showImage })
      if (images.has(item.id)) showImage(images.get(item.id))
      sync()
    })
  }
  async function propose(recipe, auto) {
    const { sources: references, direction, guidance = '', negativePrompt, count, visionModel, series } = recipe
    const sources = [...references]
    if (!sources.length || !validSettings()) return
    const selected = settings()
    const ref = entries.get(sources[0])
    const batch = {
      id: crypto.randomUUID(),
      source: sources[0],
      sources,
      direction,
      guidance: guidance.trim(),
      negativePrompt,
      count,
      visionModel,
      auto,
      ...(series && { series }),
      settings: { ...selected, negativePrompt: scopedNegativePrompt(selected, ref.settings, negativePrompt) },
      items: [],
    }
    if (!series) close()
    const view = group(batch)
    if (series) view.name.scrollIntoView({ block: 'nearest' })
    view.name.focus({ preventScroll: true })
    const activity = document.createElement('div')
    view.note.before(activity)
    const outcome = await submit(
      sources.length > 1
        ? (direction === 'mix' ? 'Mix' : setTitle(batch)) + ' · ' + sources.length + ' references'
        : (batch.direction === 'ideas' ? 'Suggest prompts · version ' : 'Write variation prompts · version ') + ref.number,
      batch.settings.where,
      async (controls) => {
        const previousPrompts = series ? Array.from(batches.values())
          .filter(({ batch }) => (batch.series ?? batch.id) === series)
          .flatMap(({ batch }) => batch.items.map((item) => item.prompt).filter(Boolean)) : []
        const response = await write(
          {
            where: batch.settings.where,
            build: batch.settings.build,
            imageModel: batch.settings.model,
            direction: batch.direction,
            guidance: batch.guidance,
            negativePrompt: batch.settings.negativePrompt,
            count: batch.count,
            visionModel: batch.visionModel,
            previousPrompts,
            references: sources.map((id) => entries.get(id)),
          },
          controls,
        )
        controls.beginSave('Saving prompts to project…')
        batch.mood = response.mood
        batch.writer = response.writer
        batch.items = response.prompts.map((prompt) => ({ id: crypto.randomUUID(), prompt }))
        await save(batch)
        cards(batch, view)
        if (auto) runReady([view], batch.settings)
      },
      { build: batch.settings.build, track: (cancel) => trackRun({ boardHost: activity, label: setTitle(batch) }, cancel) },
    )
    activity.remove()
    if (!outcome.ok) {
      view.note.textContent = outcome.cancelled ? 'Request cancelled.' : outcome.error.message
      view.grid.append(
        button(series ? 'Try again' : 'Set up again', () => {
          if (series && !validSettings()) return
          view.panel.remove()
          batches.delete(batch.id)
          if (series) propose(recipe, auto)
          else openMood(ref, batch.direction, batch)
        }),
      )
    }
  }
  function composerRecipe() {
    return {
      sources: Array.from(referenceIds),
      direction: directionField.value,
      guidance: instruction.value,
      negativePrompt: negativeDraft,
      count: Number($('mood-count').value),
      visionModel: $('vision-model').value,
    }
  }
  $('write-variations').onclick = () => propose(composerRecipe(), false)
  $('auto-variations').onclick = () => propose(composerRecipe(), true)
  return {
    open,
    close,
    toggleReference,
    get references() {
      return $('mood-composer').hidden ? null : referenceIds
    },
    refresh,
    updateQueueButton,
    includeReference(entry) {
      if (referenceIds.size >= maxReferences) return
      referenceIds.add(entry.id)
      refresh()
    },
    register(entry) {
      if (!$('mood-composer').hidden) addReferenceOption(entry)
      if (!entry.variation) return false
      images.set(entry.variation, entry)
      const card = batches.get(entry.batch)?.items.find((item) => item.id === entry.variation)
      if (card) card.showImage(entry)
      return Boolean(card)
    },
    restore(records) {
      // Concurrent rounds can be saved in a different order from their requests.
      const ordered = Object.values(records ?? {}).sort((a, b) =>
        Number(Boolean(a.series)) - Number(Boolean(b.series)) || (a.boardOrder ?? 0) - (b.boardOrder ?? 0))
      for (const batch of ordered) {
        if (!entries.has(batch.source)) continue
        // Older sets had no timestamp. Place them just ahead of their newest reference.
        const order = batch.boardOrder ?? Math.max(0,
          ...(batch.sources ?? [batch.source]).map((id) => entries.get(id)?.time ?? 0))
        cards(batch, group(batch, order))
      }
    },
  }
}
