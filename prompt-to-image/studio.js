import { mountBuildPicker, startWhere } from '../lib/apps-build.js'
import { fillCopy } from '../lib/copy.js'
import { byUser, whereRow } from '../lib/panel.js'
import { openDialog } from '../lib/dialog.js'
import { showLogos } from '../lib/select-logos.js'
import { tabList } from '../lib/tab-list.js'
import { openInComfy } from '../lib/open-in-comfy.js'
import { track } from '../lib/track.js'
import { projectImages } from './projects.js'
import { fitTextarea } from './fit-textarea.js'
import { mountEditReferences } from './edit-references.js'
import { mountBoardHistory, regenerationSource, restoreBoardOrders } from './board-history.js'
import { mountBoardLayout } from './board-layout.js'
import { savedNegativeDetails } from './negative-prompt.js'
import { embeddedGenerationPrompt, generationPrompt } from './source-prompt.js'
import { mountBoardSelection } from './board-selection.js'
import { Artboard, png } from './canvas.js'
import { mountFilmstrip, thumbnailFromBitmap } from './filmstrip.js'
import { expandPrompt, render, suggestVariations } from './engine.js'
import { mergeExclusions, writers } from './prompt-writer.js'
import { mountVariations, variationSetsKey } from './variation-board.js'
import { mountQueue } from './job-queue.js'
import { runProgress } from './run-progress.js'
import { mountLoras } from './loras.js'
import { mountSamplingControls } from './sampling-controls.js'
import { preferredVisionModel, usesFixedDetails } from './mood.js'
import { currentImageModel, defaultNegativePrompt, editSize, migrateModelDraft, models, outputSizes, recipeMode, recipeNegativePrompt, recipeSizePreset, regenerationSettings, samplingSettings, savedModelLabel, unusedImageSeed } from './workflows.js'

const defaultMoodDirection = 'scene'

function destinationControls() {
  const choices = document.getElementById('where')
  return { choices, menu: whereRow(choices), builds: [], build: undefined }
}

export async function mountDestination(desk, destination = destinationControls()) {
  await mountBuildPicker(desk, (selected, builds) => {
    destination.builds = builds
    if (destination.build === selected?.id) return
    destination.build = selected?.id
    const local = destination.choices.querySelector('[data-where="local"]')
    if (selected && local.disabled) {
      local.disabled = false
      local.title = ''
      local.style.opacity = ''
    }
    destination.menu.dispatchEvent(new Event('buildchange', { bubbles: true }))
  })
  return destination
}

export function mountStudio(root, { idb, key, onJobs, signal }, desk, destination) {
  const $ = (id) => root.querySelector('#' + id)
  if (!destination) {
    destination = destinationControls()
    mountDestination(desk, destination).catch(fail)
  }
  const drawCopy = () => fillCopy(root)
  drawCopy()
  window.addEventListener('comfyappscopy', drawCopy, { signal })
  const fitMainPrompt = fitTextarea($('prompt'))
  const promptObserver = new ResizeObserver(() => requestAnimationFrame(fitMainPrompt))
  promptObserver.observe($('prompt'))
  const entries = new Map()
  const removedFromBoard = new Set()
  const removedKey = 'riff:board-removed:v1'
  let lastRemoval = []
  const pendingImages = new Set()
  const collection = 'riff:versions:v1'
  const suggestions = {
    anima: [
      [
        'Ink and watercolor',
        'An alpine village in early spring, hand-inked outlines, translucent watercolor, warm paper and airy afternoon shadows.',
      ],
      [
        'Night train',
        'Anime film still of a sleeper train crossing a flooded rice field at midnight, one lit window, cobalt sky, low angle.',
      ],
    ],
    moss: [
      [
        'Travel poster',
        'A two-color screenprinted travel poster of alpine switchbacks, bold red sun, the title “ALPINE” in large cream letters.',
      ],
      [
        'Neon market',
        'Photograph of a late-night fruit market in light rain. An illuminated sign reads “OPEN”. Wet pavement reflects its red letters.',
      ],
    ],
    edit: [
      [
        'After the rain',
        'Keep the viewpoint and subject. Make the ground wet after a shower, with soft reflections and cool overcast light.',
      ],
      [
        'Make a miniature',
        'Reinterpret the scene as a handmade miniature diorama, with painted surfaces, tiny craft details and shallow depth of field.',
      ],
      [
        'Screen print',
        'Keep the composition. Reprint it in three inks on cream paper, with visible halftone texture and slightly misregistered edges.',
      ],
    ],
  }
  let savedLooks = []
  const panels = { image: $('image-panel'), board: $('image-board') }
  const viewTabs = tabList({
    value: 'image',
    options: [
      { value: 'image', id: 'image-view', label: 'Image', panel: panels.image },
      { value: 'board', id: 'board-view', label: 'Board', panel: panels.board },
    ],
  })
  viewTabs.setAttribute('aria-label', 'Canvas views')
  $('canvas-views').replaceWith(viewTabs)
  const boardCount = document.createElement('span')
  boardCount.id = 'board-count'
  boardCount.textContent = '0'
  $('board-view').append(' ', boardCount)
  let promptLibrary
  const viewPositions = new Map()
  const anchorBoardCard = mountBoardLayout($('image-board'), $('board-images'), signal)
  let lastBoardOrder = 0
  function reserveBoardOrder(order = Math.max(Date.now(), lastBoardOrder + 1)) {
    lastBoardOrder = Math.max(lastBoardOrder, order)
    return order
  }
  function placeOnBoard(element, order) {
    const grid = $('board-images')
    element.dataset.boardOrder = order
    let next = grid.firstElementChild
    while (next && Number(next.dataset.boardOrder) > order) next = next.nextElementSibling
    grid.insertBefore(element, next)
  }
  let canvasView = 'image'
  let boardOrigin
  let revealBoardVersion
  const versions = $('versions')
  const observeThumbnail = mountFilmstrip(versions, idb, signal)
  let thumbnailFrame = 0
  function scrollToLatestThumbnail() {
    if (thumbnailFrame || canvasView !== 'image' || !root.isConnected) return
    thumbnailFrame = requestAnimationFrame(() => {
      thumbnailFrame = 0
      versions.scrollLeft = versions.scrollWidth
    })
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scrollToLatestThumbnail()
  }, { signal })
  let imageDestination
  let recipeBase
  let resumeEdit = false
  let composerOrigin
  const draft = {
    create: { model: 'moss', prompt: '', sizePreset: '1:1' },
    edit: { model: 'qwen', prompt: '', sizePreset: 'source' },
  }
  const generationPrompts = new Map()
  const negativePrompts = new Map()
  const draftKey = 'riff:studio-draft:v1'
  let draftReady = false
  let draftPending = false
  let previousPrompt = null
  let previewRevision = 0
  let workRevision = 0
  const suggestionsToReview = new Map()
  const pendingDescriptions = new Set()
  let activeJobs = 0
  const submit = mountQueue($, message, (count, imageJobs) => {
    activeJobs = count
    if (!entries.size) {
      $('empty-image').querySelector('strong').textContent = imageJobs ? 'Your image will appear here' : 'Your first image'
      $('empty-image').querySelector('p').textContent = imageJobs
        ? 'You can change the prompt and queue another image.'
        : 'Enter a prompt or drop an image here to edit it.'
    }
    onJobs(count)
    updateRunLabel()
  }, signal, (id) => destination.builds.find((build) => build.id === id)?.name)
  let promptModel
  let current,
    mode = 'create',
    comparing = false
  const board = new Artboard(
    $('surface'),
    $('artboard'),
    $('art'),
    $('overlay'),
    syncTools,
    (record, strokes) => {
      previewRevision++
      idb.put('versions', 'riff:mask:' + record.id, structuredClone(strokes)).catch(fail)
    },
    $('fit'),
  )
  let where = 'cloud'
  startWhere(desk, 'riff:where', () => { where = 'local' })
  const { choices, menu } = destination
  const localOption = choices.querySelector('[data-where="local"]')
  const localBuild = () => where === 'local' ? destination.build : undefined
  const loraPicker = mountLoras($, () => where, saveDraft, localBuild)
  const samplingControls = mountSamplingControls($)
  const editRefs = mountEditReferences($, entries, {
    source: editSource,
    viewingResult: () => Boolean(recipeBase),
    openSource: editOriginal,
    importFiles: (files) => importImages(files, { referenceBase: editSource().id }).catch(fail),
    changed() {
      previewRevision++
      workRevision++
      saveDraft()
    },
  })
  const boardHistory = mountBoardHistory(renderBoardVersion, saveDraft, removedFromBoard)
  let boardReady = false
  let savedVariationSets
  const boardSelection = mountBoardSelection({
    $,
    entries,
    changed: saveDraft,
    toggleReference: (id) => variations.toggleReference(id),
    destination: () => where,
    regenerate: (entry, group) => reroll(entry, false, group),
    edit(ids) {
      if (ids.length === 1) editImage(entries.get(ids[0]))
      else editTogether(ids)
    },
    mix(ids) {
      openMood(entries.get(ids[0]), ids.length === 1 ? defaultMoodDirection : 'mix', { sources: ids })
    },
  })
  let listedBuild
  let refreshingLoras = false
  function syncBuild() {
    listedBuild = localBuild()
    if (refreshingLoras) return
    refreshingLoras = true
    // The shared menu sets the location and build in the same click.
    queueMicrotask(() => {
      refreshingLoras = false
      if (!signal.aborted) loraPicker.changeDestination()
    })
  }
  root.addEventListener('buildchange', () => {
    if (listedBuild !== localBuild()) syncBuild()
  })
  function showDestination() {
    choices.dataset.runsOn = where
    for (const button of choices.children) button.classList.toggle('on', button.dataset.where === where)
  }
  function setDestination(next) {
    where = next === 'local' && !localOption.disabled ? 'local' : 'cloud'
    if (root.isConnected) showDestination()
    refreshRerollLabels()
    syncBuild()
    updatePromptSources()
  }
  function pickDestination(event) {
    const choice = event.target.closest('[data-where]')?.dataset.where
    if (!choice || choice === where) return
    workRevision++
    setDestination(choice)
    if (byUser(event)) {
      localStorage.setItem('riff:where', choice)
      track('click', { target: 'where-' + choice })
    }
    variations.refresh()
  }
  const macKeyboard = /Mac|iPhone|iPad/.test(navigator.platform)
  const runShortcut = macKeyboard ? '⌘ Enter' : 'Ctrl Enter'
  $('run-shortcut').textContent = runShortcut
  $('run').title = 'Run (' + runShortcut + ')'
  $('auto-variations').title = 'Generate images (' + runShortcut + ')'
  $('generate-board').title = 'Generate every ready prompt on this board (' + runShortcut + ')'

  function message(text = '', error = false) {
    $('status').textContent = $('status').title = text
    $('status').classList.toggle('error', error)
  }
  function fail(error) {
    message(error.message || String(error), true)
  }
  function drawIdeas() {
    const edit = mode === 'edit'
    const model = $('model').value
    const items = suggestions[edit ? 'edit' : models[model].family ?? model] ?? []
    $('ideas').replaceChildren(new Option(edit ? 'Try a look…' : 'Example prompts…', ''))
    if (!edit && !items.length) $('ideas').add(new Option('Model example', models[$('model').value].example))
    for (const [label, prompt] of items) $('ideas').add(new Option(label, prompt))
    if (edit && savedLooks.length) {
      const group = document.createElement('optgroup')
      group.label = 'Saved looks'
      for (const prompt of savedLooks) group.append(new Option(prompt.slice(0, 65), prompt))
      $('ideas').append(group)
    }
    $('save-look').hidden = !edit
  }
  function negativeValue() {
    if (defaultNegativePrompt($('model').value) !== undefined) return $('negative-prompt').value
  }
  function setNegative(text) {
    if (text === undefined || defaultNegativePrompt($('model').value) === undefined) return
    $('negative-prompt').value = text
    negativePrompts.set(promptContext(), text)
    samplingControls.showGuidance()
  }
  function showModelSettings() {
    const model = $('model').value
    const preset = defaultNegativePrompt(model)
    $('negative-options').hidden = preset === undefined
    $('negative-guidance').hidden = model !== 'qwen'
    $('negative-prompt').value = negativePrompts.get(promptContext()) ?? preset ?? ''
    samplingControls.show()
  }
  function promptPair() {
    return { text: $('prompt').value, negativePrompt: negativeValue() }
  }
  function syncPromptActions(previous = null) {
    fitMainPrompt()
    saveDraft()
    showSuggestion()
    previousPrompt = typeof previous === 'string' ? { text: previous, negativePrompt: negativeValue() } : previous
    $('undo-prompt').hidden = previous === null
    $('compress').disabled = !$('prompt').value.trim()
    const expandAction = $('prompt').value.trim() ? 'Expand' : 'Suggest'
    $('expand').textContent = expandAction
    $('expand').setAttribute('aria-label', expandAction + ' prompt')
    updatePromptSources()
  }
  function showGenerationPrompt() {
    promptModel = $('model').value
    $('prompt').value = generationPrompts.get(promptModel) ?? models[promptModel].example
  }
  function syncTools() {
    const paint = board.tool === 'brush'
    const selection = editSelection()
    $('pan').setAttribute('aria-pressed', String(!paint))
    $('brush').setAttribute('aria-pressed', String(paint))
    $('undo').disabled = mode !== 'edit' || !(recipeBase ? selection : board.undoSteps).length
    $('redo').disabled = mode !== 'edit' || Boolean(recipeBase) || !board.redoSteps.length
    $('clear-mask').disabled = !selection.length
    $('scope').textContent = selection.length ? 'Painted area only' : 'Whole image'
    $('brush-hint').hidden = selection.length > 0
    $('size-text').textContent = board.size + '%'
    $('compare').disabled = !current?.parent
  }
  function showCropNote() {
    const width = $('width').valueAsNumber,
      height = $('height').valueAsNumber
    $('swap-size').disabled = width === height || !$('width').validity.valid || !$('height').validity.valid
    $('crop-note').hidden =
      mode !== 'edit' ||
      !current ||
      !(width > 0 && height > 0) ||
      width * editSource().height === height * editSource().width
  }
  function setSize(preset, width = $('width').value, height = $('height').value) {
    const model = $('model').value
    const sizes = outputSizes(model)
    const choices = []
    for (const [key, [w, h]] of Object.entries(sizes)) {
      const [ratio, megapixels = '1'] = key.split('@')
      const option = new Option(`${w} × ${h} · ${key === '1:1' ? 'Recommended' : ratio}`, key)
      if (models[model].family === 'moss') {
        const label = megapixels + ' MP'
        let group = choices.at(-1)
        if (group?.label !== label) {
          group = document.createElement('optgroup')
          group.label = label
          choices.push(group)
        }
        group.append(option)
      } else choices.push(option)
    }
    if (mode === 'edit') choices.unshift(new Option('Match source image', 'source'))
    choices.push(new Option('Small square · 512 × 512', 'small'), new Option('Custom', 'custom'))
    $('ratio').replaceChildren(...choices)
    if (!sizes[preset] && !['source', 'small', 'custom'].includes(preset)) preset = 'custom'
    if (preset !== 'custom' && (preset !== 'source' || current)) {
      ;[width, height] = editSize({ model: $('model').value, sizePreset: preset }, editSource())
    }
    $('ratio').value = preset
    $('custom-size').hidden = preset !== 'custom'
    $('width').value = width
    $('height').value = height
    showCropNote()
  }
  function updateRunLabel() {
    let label = activeJobs ? 'Queue image' : 'Generate image'
    if (mode === 'edit') label = activeJobs ? 'Queue edit' : 'Apply edit'
    else if (imageDestination) label = activeJobs ? 'Queue to Board' : 'Generate to Board'
    $('run').firstChild.textContent = label + ' '
  }
  function currentDraft() {
    return {
      model: $('model').value,
      prompt: $('prompt').value,
      sizePreset: $('ratio').value,
      width: $('width').value,
      height: $('height').value,
    }
  }
  function saveDraft() {
    if (!draftReady || draftPending || signal.aborted) return
    draftPending = true
    queueMicrotask(() => {
      draftPending = false
      if (signal.aborted) return
      const prompts = Object.fromEntries(generationPrompts)
      if (mode === 'create') prompts[$('model').value] = $('prompt').value
      const value = {
        forms: { ...draft, [mode]: currentDraft() },
        mode,
        resumeEdit,
        prompts,
        negativePrompts: Object.fromEntries(negativePrompts),
        seed: $('seed').value,
        seedLocked: $('lock-seed').checked,
        brushSize: board.size,
        loras: loraPicker.snapshot(),
        sampling: samplingControls.snapshot(),
        selectedImages: boardSelection.snapshot(),
        collapsedRegenerations: boardHistory.snapshot(),
        editInputs: { image: current?.id, base: recipeBase?.id, references: editRefs.ids() },
        where,
      }
      try {
        localStorage.setItem(key(draftKey), JSON.stringify(value))
      } catch {
        // Long prompts can exceed Web Storage's quota. Keep the full draft in IndexedDB.
        localStorage.removeItem(key(draftKey))
        idb.put('versions', draftKey, structuredClone(value)).catch(fail)
      }
    })
  }
  function switchMode(next) {
    if (mode === next && $('model').options.length) return
    if (mode === 'create' && promptModel) generationPrompts.set(promptModel, $('prompt').value)
    if (mode !== next) draft[mode] = currentDraft()
    mode = next
    if (mode === 'edit') imageDestination = undefined
    $('model').replaceChildren(
      ...Object.entries(models)
        .filter(([, spec]) => spec.modes.includes(mode))
        .map(([id, spec]) => {
          const option = new Option(spec.label, id)
          if (spec.logo) option.dataset.logo = spec.logo
          return option
        }),
    )
    showLogos($('model'))
    $('model').value = draft[mode].model
    loraPicker.useModel($('model').value)
    refreshRerollLabels()
    $('prompt').value = draft[mode].prompt
    const edit = mode === 'edit'
    $('prompt').required = edit
    if (!edit) showGenerationPrompt()
    showModelSettings()
    $('create').checked = !edit
    $('edit').checked = edit
    $('prompt-label').textContent = edit ? 'Edit instruction' : 'Prompt'
    $('prompt').placeholder = edit ? 'What would you change in this image?' : 'Describe an image…'
    updateRunLabel()
    $('selection').hidden = !edit
    setSize(draft[mode].sizePreset, draft[mode].width, draft[mode].height)
    $('overlay').hidden = !edit || Boolean(recipeBase)
    board.selectTool(edit && !recipeBase ? 'brush' : 'pan')
    drawIdeas()
    syncPromptActions()
  }
  function showRelation(entry) {
    const parents = (entry.parents ?? [entry.parent]).map((id) => entries.get(id)).filter(Boolean)
    const label = $('relation')
    label.textContent = parents.length > 1 ? 'From versions ' : parents.length ? 'From version ' : entry.kind
    parents.forEach((parent, index) => {
      const link = document.createElement('button')
      link.type = 'button'
      link.className = 'ds-button'
      link.dataset.size = 'sm'
      link.dataset.variant = 'textonly'
      link.textContent = String(parent.number)
      link.setAttribute('aria-label', 'Open source version ' + parent.number)
      link.onclick = () => {
        workRevision++
        selectImage(parent)
        $('surface').focus()
      }
      if (index) label.append(', ')
      label.append(link)
    })
  }
  function selectImage(entry) {
    previewRevision++
    displayImage(entry)
  }
  function displayImage(entry) {
    comparing = false
    if (current !== entry) {
      current = entry
      recipeBase = undefined
      editRefs.set([], { notify: false })
      saveDraft()
    }
    updatePromptSources()
    $('empty-image').hidden = true
    $('restore-board-image').hidden = !removedFromBoard.has(entry.id)
    $('artboard').hidden = root.querySelector('.tools').hidden = false
    $('edit').disabled = $('mix-images').disabled = false
    for (const id of ['export', 'caption', 'zoom', 'dimensions']) $(id).hidden = canvasView !== 'image'
    if (mode === 'edit' && $('ratio').value === 'source') setSize('source')
    else showCropNote()
    $('art-name').textContent = entry.name
    $('reroll').hidden = !entry.settings
    if (entry.settings) {
      $('reroll').dataset.version = entry.number
      $('reroll').dataset.edit = String(recipeMode(entry) === 'edit')
      labelReroll($('reroll'))
    }
    $('art').alt = entry.name
    $('compare').setAttribute('aria-pressed', 'false')
    showRelation(entry)
    $('dimensions').textContent = entry.width + ' × ' + entry.height
    $('recipe').hidden = !entry.graph || canvasView !== 'image'
    $('workflow').disabled = !entry.graph
    $('workflow').title = entry.graph
      ? 'Open the selected image’s workflow in ComfyUI'
      : 'This image has no saved workflow'
    if (entry.graph) {
      $('recipe-text').textContent = `${savedModelLabel(entry)} · Seed ${entry.settings.seed}`
      $('recipe-text').title = entry.settings.prompt
    }
    $('overlay').hidden = mode !== 'edit' || Boolean(recipeBase)
    board.setImage(entry)
    for (const button of versions.children)
      button.setAttribute('aria-current', String(button.dataset.id === entry.id))
    localStorage.setItem(key('riff:active'), entry.id)
  }
  function closeFlyouts(target) {
    for (const menu of root.querySelectorAll('.flyout[open]')) {
      if (!menu.contains(target)) menu.open = false
    }
  }
  root.addEventListener('pointerdown', (event) => closeFlyouts(event.target))
  root.addEventListener('focusin', (event) => closeFlyouts(event.target))
  function placeQueue() {
    const onBoard = canvasView === 'board'
    const feedback = $(onBoard ? 'board-feedback' : 'canvas-feedback')
    const status = $('status')
    if (status.parentElement !== feedback) feedback.prepend(status)
    const queue = $('queue-panel')
    if (onBoard) {
      if (queue.parentElement !== feedback) feedback.append(queue)
      return
    }
    const anchor = $('inspector').hidden ? feedback : $('run-destination')
    if (queue.nextElementSibling !== anchor) anchor.before(queue)
  }
  function focusCanvas(expand) {
    closeFlyouts(null)
    const reopening = !expand && $('inspector').hidden
    $('inspector').hidden = expand
    root.classList.toggle('canvas-expanded', expand)
    placeQueue()
    $('focus-canvas').textContent = expand ? 'Show controls' : 'Expand canvas'
    $('focus-canvas').setAttribute('aria-expanded', String(!expand))
    $('focus-canvas').title = expand ? 'Restore the controls (Esc)' : 'Give the canvas the full workspace'
    board.layout()
    if (reopening) scrollToLatestThumbnail()
  }
  $('focus-canvas').onclick = () => focusCanvas(!$('inspector').hidden)
  const preferredPreview = localStorage.getItem('riff:preview-size')
  if (['medium', 'large', 'full'].includes(preferredPreview)) $('preview-size').value = preferredPreview
  $('image-board').dataset.size = $('preview-size').value
  $('preview-size').onchange = () => {
    $('image-board').dataset.size = $('preview-size').value
    localStorage.setItem('riff:preview-size', $('preview-size').value)
  }

  function setView(next, origin) {
    const changed = next !== canvasView
    if (changed) {
      closeFlyouts(null)
      const panel = panels[canvasView]
      viewPositions.set(canvasView, { left: panel.scrollLeft, top: panel.scrollTop })
      if (next === 'image') {
        boardOrigin = origin
        $('back-to-board').hidden = !origin
      }
    }
    workRevision++
    const image = next === 'image'
    if (!image) {
      imageDestination = undefined
      ensureBoard()
    }
    if (!image && canvasView === 'image') resumeEdit = mode === 'edit'
    if (image && changed && resumeEdit) switchMode('edit')
    if (image) resumeEdit = false
    canvasView = next
    if (image) updatePromptSources()
    const inspector = $('inspector')
    const toolbar = $('workspace-settings')
    const destination = $('run-destination')
    const negative = $('negative-options')
    if (changed) negative.open = false
    negative.querySelector('summary').textContent = image ? 'Negative prompt' : 'Default negative prompt'
    negative.classList.toggle('flyout', !image)
    if (image && inspector.parentElement === toolbar) {
      $('prompt-options').before(negative)
      $('seed').parentElement.before(inspector)
      $('run').before(destination)
    } else if (!image && inspector.parentElement !== toolbar) {
      inspector.append(negative, destination)
      toolbar.append(inspector)
    }
    placeQueue()
    updateRunLabel()
    if (!image && mode === 'edit') switchMode('create')
    $('recipe').hidden = !image || !current?.graph
    $('workflow').hidden = !image
    viewTabs.value = next
    panels.image.hidden = !image
    panels.board.hidden = image
    $('board-actions').parentElement.hidden = image
    variations.updateQueueButton()
    for (const id of ['export', 'caption', 'zoom', 'dimensions']) $(id).hidden = !image || !current
    if (image) {
      fitMainPrompt()
      board.layout()
      if (changed || !draftReady) scrollToLatestThumbnail()
    }
    if (!image) variations.refresh()
    const position = viewPositions.get(next)
    if (changed && position) {
      panels[next].scrollLeft = position.left
      panels[next].scrollTop = position.top
    }
    if (!image && revealBoardVersion) {
      const { outputId, source } = revealBoardVersion
      const version = boardHistory.card(outputId) ??
        $('board-images').querySelector('[data-pending-id="' + CSS.escape(outputId) + '"]') ?? boardHistory.card(source)
      version?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      revealBoardVersion = undefined
    }
    localStorage.setItem(key('riff:view'), next)
    saveDraft()
  }
  viewTabs.addEventListener('change', () => setView(viewTabs.value))
  $('back-to-board').onclick = () => {
    const { target, restorePosition } = boardOrigin
    setView('board')
    const card = target.closest('[data-image-id]')
    if (card && !removedFromBoard.has(card.dataset.imageId) && getComputedStyle(card).visibility === 'hidden')
      boardHistory.refreshMembership([card.dataset.imageId], true)
    target.focus({ preventScroll: true })
    if (document.activeElement === target) {
      if (restorePosition) restorePosition()
      else target.scrollIntoView({ block: 'nearest' })
    } else {
      $('board-view').focus({ preventScroll: true })
    }
  }
  for (const [i, tab] of Array.from(viewTabs.children).entries()) {
    const key = String(i + 1)
    const shortcut = (macKeyboard ? '⌘' : 'Alt+') + key
    tab.setAttribute('aria-keyshortcuts', (macKeyboard ? 'Meta+' : 'Alt+') + key)
    tab.title = 'Switch to ' + tab.firstChild.textContent.trim() + ' (' + shortcut + ')'
  }
  function editSource() {
    return recipeBase ?? current
  }
  function editSelection() {
    return recipeBase ? current.selection ?? [] : board.strokes
  }
  function editOriginal() {
    if (!recipeBase) return
    const selection = structuredClone(editSelection())
    const refs = editRefs.ids()
    selectImage(recipeBase)
    editRefs.set(refs)
    board.restoreSelection(selection)
    board.selectTool('brush')
    saveDraft()
  }
  function openImageTab(entry, trigger) {
    const target = trigger ?? boardHistory.card(entry.id)?.querySelector('.board-photo')
    const origin = canvasView === 'board' && target?.getClientRects().length
      ? { target, restorePosition: anchorBoardCard(target) }
      : null
    selectImage(entry)
    setView('image', origin)
  }
  function editImage(entry) {
    recipeBase = undefined
    editRefs.set([])
    openImageTab(entry)
    switchMode('edit')
    if ($('ratio').value === 'source') setSize('source')
    $('overlay').hidden = false
    board.selectTool('brush')
    focusCanvas(false)
    $('prompt').focus()
  }
  function editTogether(ids) {
    editImage(entries.get(ids[0]))
    if (ids.length > models[$('model').value].maxEditImages) {
      $('model').value = 'minimax'
      $('model').onchange()
    }
    editRefs.set(ids.slice(1))
  }
  function exportImage(entry) {
    const a = document.createElement('a')
    a.href = entry.url
    a.download = `prompt-to-image-version-${entry.number}.png`
    a.click()
  }
  function refreshRerollLabels() {
    if (!$('model').value) return
    for (const button of root.querySelectorAll('.card-reroll')) labelReroll(button)
    if (current?.settings) labelReroll($('reroll'))
    boardSelection.updateRegenerate()
  }
  function labelReroll(button) {
    const model = models[$('model').value]
    const fromText = button.dataset.edit === 'true' && !model.modes.includes('edit')
    const sourceId = button.closest('[data-image-id]')?.dataset.imageId
    const again = button.closest('.pending-image') ||
      (sourceId && $('board-images').querySelector('[data-reroll-source="' + CSS.escape(sourceId) + '"]'))
    const suffix = where === 'cloud' ? ' · Cloud' : ''
    button.dataset.queueLabel = 'Queue another' + suffix
    button.textContent = again ? button.dataset.queueLabel : 'Regenerate' + suffix
    const location = where === 'cloud' ? 'Comfy Cloud (uses credits)' : 'this computer'
    button.title = (again ? 'Queue another run of version ' : 'Regenerate version ') + button.dataset.version +
      ` with a new seed using ${model.label}` +
      (fromText ? ' (from the saved prompt)' : '') + ' on ' + location
    button.setAttribute('aria-label', button.title)
  }
  function regenerateButton(entry) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ds-button card-reroll'
    button.dataset.size = 'sm'
    button.dataset.version = entry.number
    button.dataset.edit = String(recipeMode(entry) === 'edit')
    button.onclick = () => reroll(entry, false)
    labelReroll(button)
    return button
  }

  function updateBoardCount() {
    let count = entries.size
    for (const id of removedFromBoard) if (entries.has(id)) count--
    boardCount.textContent = String(count)
    if (!count && entries.size) $('empty-board').textContent = 'Your Board is empty. Open an image in the Image tab and choose Add to Board to bring it back.'
  }

  async function setOnBoard(ids, present) {
    await idb.update('versions', removedKey, (stored) => {
      const removed = new Set(stored)
      for (const id of ids) {
        if (present) removed.delete(id)
        else removed.add(id)
      }
      return Array.from(removed)
    })
    if (signal.aborted) return
    for (const id of ids) {
      if (present) removedFromBoard.delete(id)
      else removedFromBoard.add(id)
    }
    boardHistory.refreshMembership(ids, present)
    boardSelection.replace(boardSelection.snapshot().filter((id) => !removedFromBoard.has(id)))
    updateBoardCount()
    $('restore-board-image').hidden = !removedFromBoard.has(current?.id)
    lastRemoval = present ? lastRemoval.filter((id) => removedFromBoard.has(id)) : ids
    $('board-removal').hidden = lastRemoval.length === 0
    if (lastRemoval.length) {
      $('board-removal-note').textContent = lastRemoval.length === 1 ? 'Image removed from Board.' :
        lastRemoval.length + ' images removed from Board.'
    }
    if (canvasView === 'board') {
      const next = present ? boardHistory.card(ids.at(-1))?.querySelector('.board-photo') : $('undo-board-removal')
      next?.focus({ preventScroll: true })
    } else if (present) {
      message('Image added back to the Board.')
      $('surface').focus({ preventScroll: true })
    }
  }

  $('remove-selected').onclick = () => setOnBoard(boardSelection.snapshot(), false).catch(fail)
  $('undo-board-removal').onclick = () => setOnBoard(lastRemoval, true).catch(fail)
  $('restore-board-image').onclick = () => setOnBoard([current.id], true).catch(fail)
  $('dismiss-board-removal').onclick = () => {
    lastRemoval = []
    $('board-removal').hidden = true
    $('new-board-image').focus({ preventScroll: true })
  }

  function imageActions(entry, photo) {
    const preview = document.createElement('div')
    preview.className = 'image-preview'
    const quick = document.createElement('div')
    quick.className = 'image-quick'
    preview.append(photo, quick)
    const actions = document.createElement('div')
    actions.className = 'image-actions'
    function action(label, css, click, variant = 'secondary') {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'ds-button ' + css
      button.dataset.variant = variant
      button.dataset.size = 'sm'
      button.textContent = button.title = label
      button.setAttribute('aria-label', label + ' · version ' + entry.number)
      button.onclick = () => click(button)
      return button
    }
    const download = action('Export PNG', 'card-export', () => exportImage(entry))
    download.dataset.track = 'download'
    download.textContent = 'Export'
    const remove = action('Remove from Board', 'card-remove', () => setOnBoard([entry.id], false).catch(fail))
    remove.textContent = '×'
    remove.title = 'Remove from Board · keeps this image in the project'
    quick.append(
      action('Edit', 'card-edit', () => editImage(entry)),
      download,
    )
    preview.append(remove)
    if (entry.settings) preview.append(regenerateButton(entry))
    actions.append(
      action('Create variations', 'card-mood', (button) => openMood(entry, defaultMoodDirection, undefined, button), 'outline'),
      action('Suggest prompts', 'card-ideas', (button) => openMood(entry, 'ideas', undefined, button), 'outline'),
    )
    if (entry.graph)
      actions.append(action('Open in ComfyUI', 'card-workflow workflow-action', () => openWorkflow(entry), 'muted-textonly'))
    return { preview, actions }
  }
  function renderBoardVersion(card, entry, activity) {
    const open = document.createElement('button')
    const select = boardSelection.button(entry)
    open.className = 'board-photo'
    open.title = 'Open version ' + entry.number + (entry.settings ? ' with its settings' : ' in Image')
    open.setAttribute('aria-label', open.title + ' · ' + entry.name)
    const img = document.createElement('img')
    img.loading = 'lazy'
    img.decoding = 'async'
    img.src = entry.url
    img.alt = entry.name
    open.append(img)
    open.title += ' · Ctrl or ⌘ click to select'
    open.onclick = (event) => {
      if (event.ctrlKey || event.metaKey) {
        select.click()
        return
      }
      openBoardImage(entry)
    }
    const title = document.createElement('strong')
    title.textContent = title.title = entry.name
    const info = document.createElement('small')
    const original = entries.get(regenerationSource(entry))
    info.textContent = 'Version ' + entry.number + (original ? ' · Regenerated from v' + original.number : '') +
      ' · ' + entry.width + ' × ' + entry.height
    const { preview, actions } = imageActions(entry, open)
    preview.append(select)
    const media = document.createElement('div')
    media.className = 'board-preview'
    media.append(preview, activity)
    const negative = savedNegativeDetails(entry.settings)
    card.append(media, title, info)
    if (negative) card.append(negative)
    card.append(actions)
    const again = preview.querySelector('.card-reroll')
    if (again) labelReroll(again)
  }

  function register(record) {
    signal.throwIfAborted()
    const entry = {
      ...record,
      number: entries.size + 1,
      get url() {
        return this.originalUrl ??= URL.createObjectURL(this.blob)
      },
    }
    entries.set(entry.id, entry)
    if (promptLibrary?.node.open) {
      promptLibrary.sources.prepend(promptSourceButton(entry))
      filterPromptSources()
    }
    const button = document.createElement('button'),
      image = document.createElement('img'),
      number = document.createElement('span')
    button.className = 'version'
    button.type = 'button'
    button.dataset.id = entry.id
    button.title = `Version ${entry.number} · ${entry.name}`
    button.setAttribute('aria-label', button.title)
    image.alt = ''
    observeThumbnail(image, entry)
    number.textContent = entry.number
    button.append(image, number)
    button.onclick = () => {
      workRevision++
      selectImage(entry)
    }
    versions.append(button)
    reserveBoardOrder(entry.boardOrder ?? entry.time ?? 0)
    if (boardReady) registerBoardVersion(entry)
    return entry
  }
  function updateVersionCounts() {
    updateBoardCount()
    $('count').textContent = String(entries.size)
    $('from-image').hidden = $('history').hidden = entries.size < 2
  }
  function registerBoardVersion(entry) {
    const pending = $('board-images').querySelector('[data-pending-id="' + CSS.escape(entry.id) + '"]')
    const focusResult = pending?.contains(document.activeElement)
    pending?.remove()
    const card = boardHistory.add(entry)
    if (!variations.register(entry) && !card.parentElement) {
      placeOnBoard(card, entry.boardOrder ?? entry.time ?? 0)
    }
    if (focusResult) {
      const next = getComputedStyle(card).visibility === 'hidden'
        ? card.closest('.regeneration-group').querySelector('.toggle-regenerations') : card.querySelector('.board-photo')
      next.focus({ preventScroll: true })
    }
  }
  function ensureBoard() {
    if (boardReady) return
    boardReady = true
    for (const entry of entries.values()) registerBoardVersion(entry)
    variations.restore(savedVariationSets)
    savedVariationSets = undefined
  }
  async function addVersion(blob, data, select = () => true) {
    const bitmap = await createImageBitmap(blob)
    const record = {
      ...data,
      id: data.id ?? crypto.randomUUID(),
      blob,
      width: bitmap.width,
      height: bitmap.height,
      time: Date.now(),
    }
    try {
      record.thumbnail = await thumbnailFromBitmap(bitmap)
    } catch {
      // Save the original even if the preview must be retried from the filmstrip.
    } finally {
      bitmap.close()
    }
    await idb.put('files', `riff:${record.id}`, record)
    await idb.update('versions', collection, (ids) => [...new Set([...(ids ?? []), record.id])])
    const entry = register(record)
    updateVersionCounts()
    if (select() || !current) displayImage(entry)
    scrollToLatestThumbnail()
    return entry
  }
  async function importImage(file, select) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
      throw new Error('Choose a PNG, JPEG or WebP image.')
    if (file.size > 50_000_000) throw new Error('Choose an image smaller than 50 MB.')
    let bitmap
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch (error) {
      throw new Error('This image could not be opened. Try exporting it as PNG or JPEG.', { cause: error })
    }
    if (bitmap.width * bitmap.height > 40_000_000) {
      bitmap.close()
      throw new Error('Use an image under 40 megapixels.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    bitmap.close()
    const [blob, importedPrompt] = await Promise.all([png(canvas), embeddedGenerationPrompt(file)])
    return addVersion(blob, { name: file.name, kind: 'Imported image', importedPrompt }, select)
  }
  async function importImages(files, { referenceBase, forEdit = false } = {}) {
    if (!files.length) return
    const errors = [],
      imported = []
    const revision = workRevision
    const picking = canvasView === 'board' && variations.references
    if (!picking) previewRevision++
    for (const file of files) {
      signal.throwIfAborted()
      try {
        const entry = await importImage(file, () => false)
        imported.push(entry)
        if (picking && picking === variations.references) variations.includeReference(entry)
      } catch (error) {
        errors.push(file.name + ' · ' + error.message)
      }
    }
    signal.throwIfAborted()
    if (referenceBase) {
      if (canvasView === 'image' && mode === 'edit' && editSource()?.id === referenceBase && imported.length) {
        const error = editRefs.add(imported.map((entry) => entry.id))
        if (error) errors.push(error)
      }
    } else if (!picking && imported.length && revision === workRevision) {
      const ids = imported.map((entry) => entry.id)
      if (ids.length === 1) editImage(imported[0])
      else if (forEdit && ids.length <= models.minimax.maxEditImages) editTogether(ids)
      else {
        selectImage(imported.at(-1))
        switchMode('create')
        setView('board')
        boardSelection.replace(ids)
        if (forEdit) errors.push('Select up to ' + models.minimax.maxEditImages + ' images to edit together.')
      }
    }
    const summary = imported.length ? [imported.length + (imported.length === 1 ? ' image added.' : ' images added.')] : []
    message([...summary, ...errors].join(' '), Boolean(errors.length))
  }
  function compare(on) {
    const parent = entries.get(current?.parent)
    if (!parent || comparing === on) return
    comparing = on
    $('art').src = on ? parent.url : current.url
    $('overlay').hidden = on || mode !== 'edit' || Boolean(recipeBase)
    $('art-name').textContent = on ? parent.name : current.name
    if (on) $('relation').textContent = `Comparing · version ${parent.number}`
    else showRelation(current)
    $('compare').setAttribute('aria-pressed', String(on))
  }
  function requestFiles(files, desktop, signal) {
    signal.throwIfAborted()
    $('setup-note').textContent = desktop
      ? 'These weights are needed for the selected model. Desktop can download them to your local installation.'
      : 'Install these weights in the listed ComfyUI model folders, then run again.'
    $('files').replaceChildren(
      ...files.map((file) => {
        const li = document.createElement('li'),
          a = document.createElement('a')
        a.href = file.url
        a.target = '_blank'
        a.rel = 'noreferrer'
        a.textContent = file.name
        li.append(a, document.createElement('br'), document.createTextNode('models/' + file.folder))
        return li
      }),
    )
    $('download').hidden = !desktop
    return new Promise((resolve) => {
      $('setup').returnValue = ''
      const finish = () => {
        signal.removeEventListener('abort', close)
        $('setup').removeEventListener('close', finish)
        resolve(desktop && $('setup').returnValue === 'download')
      }
      const close = () => {
        if ($('setup').open) $('setup').close('close')
        else finish()
      }
      signal.addEventListener('abort', close, { once: true })
      $('setup').addEventListener('close', finish, { once: true })
      const showSetup = () => {
        if (!signal.aborted) $('setup').showModal()
      }
      if (root.isConnected) showSetup()
      else root.addEventListener('prompt-to-image-activate', showSetup, { once: true, signal })
    })
  }
  function sharedSettings() {
    return {
      where,
      build: localBuild(),
      mode,
      model: $('model').value,
      width: $('width').valueAsNumber,
      height: $('height').valueAsNumber,
      sizePreset: $('ratio').value,
      negativePrompt: negativeValue(),
      ...samplingControls.values(),
      loras: structuredClone(loraPicker.selected()),
    }
  }
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
  function availableSeed(settings, data) {
    return unusedImageSeed({ ...data, settings }, [...entries.values(), ...pendingImages], randomSeed)
  }

  function submitImage(settings, data, work, { track, retryable = false, group }) {
    const recipe = { ...data, settings }
    return submit(models[settings.model].label + ' · ' + settings.prompt, settings.where, work, {
      build: settings.build,
      image: true,
      retryable,
      group,
      track(cancel) {
        scrollToLatestThumbnail()
        const activity = track(cancel)
        pendingImages.add(recipe)
        return {
          update: activity.update,
          finish(error) {
            pendingImages.delete(recipe)
            activity.finish(error)
          },
        }
      },
    })
  }

  async function renderVersion(settings, controls, { inputs = {}, data, select }) {
    const result = await render({ ...settings, ...inputs }, { ...controls, requestFiles })
    controls.beginSave('Saving image to project…')
    const savedSettings = { ...settings, ...samplingSettings(settings) }
    return addVersion(result.blob, { ...data, name: settings.prompt, settings: savedSettings, graph: result.graph }, select)
  }

  function openMood(entry, direction, retry, trigger = document.activeElement) {
    composerOrigin = { view: canvasView, mode, trigger, boardOrigin }
    if (entry) selectImage(entry)
    setView('board')
    variations.open(entry, direction, retry)
  }
  function closeComposer() {
    variations.close()
    if (composerOrigin?.view === 'image' && canvasView === 'board') {
      setView('image', composerOrigin.boardOrigin)
      switchMode(composerOrigin.mode)
    }
    const trigger = composerOrigin?.trigger
    const fallback = canvasView === 'board' ? 'board-view' : 'image-view'
    if (trigger && document.contains(trigger) && trigger.getBoundingClientRect().width) trigger.focus()
    else $(fallback).focus()
  }
  $('close-mood').onclick = closeComposer
  function validSettings(includeSeed = false) {
    const field =
      $('inspector').querySelector('input:invalid, select:invalid') ??
      (includeSeed && !$('seed').validity.valid ? $('seed') : null)
    if (!field) return true
    focusCanvas(false)
    const details = field.closest('details')
    if (details) details.open = true
    field.focus()
    field.reportValidity?.()
    message(
      field.validationMessage ||
        'Check ' + (field.labels?.[0]?.textContent.trim() || field.id || 'the highlighted value') + '.',
      true,
    )
    return false
  }
  const variations = mountVariations({
    $,
    entries,
    idb,
    submit,
    report: fail,
    settings: sharedSettings,
    validSettings,
    imageCard: boardHistory.item,
    placeOnBoard,
    reserveBoardOrder,
    trackRun,
    setBoardReferences: boardSelection.setReferences,
    usePrompt(text, negative) {
      previewRevision++
      setView('image')
      focusCanvas(false)
      switchMode('create')
      applySourcePrompt(text, 'Idea added to the generation prompt.', negative)
      workRevision++
      $('prompt').focus()
    },
    openSource: openBoardImage,
    openMood,
    write: (options, controls) => suggestVariations(options, { ...controls, requestFiles }),
    generate(batch, item, selected, queueOptions) {
      const source = usesFixedDetails(batch.direction) && models[selected.model].modes.includes('edit')
        ? entries.get(batch.source) : undefined
      let prompt = item.prompt.trim()
      if (source) {
        const instruction = item.edited ? 'Edit the source image using this revised description.' : {
          scene: 'Keep the recognizable subject, location and visual mood of the source image. Render the new moment described below, including its changes in action, viewpoint or light.',
          setting: 'Change only the surroundings. Keep the subject, pose, framing and visual style of the source image.',
          custom: 'Requested changes: ' + batch.guidance + '\nApply the individual variation below. Keep the other details of the source image.',
        }[batch.direction]
        prompt = instruction + '\n\n' + prompt
      }
      const settings = {
        ...selected,
        mode: source ? 'edit' : 'create',
        prompt,
        seed: randomSeed(),
      }
      const data = {
        kind: batch.direction === 'mix' ? 'Image mix' : 'Variation',
        parent: batch.source,
        parents: source ? [source.id] : batch.sources,
        batch: batch.id,
        variation: item.id,
      }
      if (source) settings.seed = availableSeed(settings, data)
      return submitImage(
        settings, data,
        (controls) =>
          renderVersion(settings, controls, {
            inputs: source ? { source: source.blob, sourceWidth: source.width, sourceHeight: source.height } : {},
            data,
            select: () => false,
          }),
        queueOptions,
      )
    },
  })
  $('mix-images').onclick = (event) => openMood(null, 'mix', undefined, event.currentTarget)
  $('reuse-mood').onclick = (event) => openMood(current, defaultMoodDirection, undefined, event.currentTarget)
  $('image-ideas').onclick = (event) => openMood(current, 'ideas', undefined, event.currentTarget)
  for (const event of ['input', 'change'])
    $('inspector').addEventListener(event, () => {
      variations.refresh()
      saveDraft()
    })

  const imageSeed = () => ($('seed').value === '' ? null : $('seed').valueAsNumber)
  let lastImageSeed
  $('seed').oninput = saveDraft
  $('lock-seed').onchange = () => {
    if ($('lock-seed').checked && imageSeed() === null && $('seed').validity.valid)
      $('seed').value = lastImageSeed ?? current?.settings?.seed ?? randomSeed()
    saveDraft()
  }
  async function run(e) {
    e.preventDefault()
    if (canvasView !== 'image' || (mode === 'edit' && !current) || !validSettings(true)) return
    const model = $('model').value
    const prompt = $('prompt').value.trim() || (mode === 'create' ? models[model].example : '')
    if (!prompt) {
      $('prompt').focus()
      message('Describe the change you want to make.')
      return
    }
    $('prompt').value = prompt
    syncPromptActions(previousPrompt)
    const parent = mode === 'edit' ? editSource() : null
    const references = parent ? editRefs.ids() : []
    if (parent && references.length >= models[model].maxEditImages) {
      message('Use up to ' + models[model].maxEditImages + ' images including the source, or choose another model.', true)
      return
    }
    const settings = { ...sharedSettings(), prompt, seed: imageSeed() ?? randomSeed() }
    const selection = parent ? structuredClone(editSelection()) : []
    const data = {
      kind: parent ? 'Edit' : 'Generation',
      parent: parent?.id,
      parents: references.length ? [parent.id, ...references] : undefined,
      selection,
    }
    if (!$('lock-seed').checked) settings.seed = availableSeed(settings, data)
    lastImageSeed = settings.seed
    if ($('lock-seed').checked || imageSeed() !== null) $('seed').value = settings.seed
    const destination = imageDestination
    if (destination) {
      viewPositions.set(destination, { left: 0, top: 0 })
      setView(destination)
      $('new-board-image').focus({ preventScroll: true })
    }
    await queueImage(settings, parent, data)
  }
  function trackRun({ boardHost, label, imageId, outputId, boardReroll, boardOrder }, cancel) {
    let placeholder
    const sourceActivity = boardHistory.activity(imageId)
    if (!boardReroll) boardHost ??= sourceActivity
    if (!boardHost) {
      placeholder = document.createElement('article')
      placeholder.className = 'board-card pending-image'
      placeholder.dataset.pendingId = outputId
      if (boardReroll) {
        placeholder.classList.add('regeneration-row')
        placeholder.dataset.rerollSource = imageId
      }
      const title = document.createElement('strong')
      title.textContent = title.title = label
      boardHost = document.createElement('div')
      boardHost.className = 'pending-preview'
      if (boardReroll) {
        const source = boardHistory.card(imageId)
        const repeat = regenerateButton(entries.get(imageId))
        const preview = document.createElement('div')
        preview.className = 'image-preview'
        const reference = document.createElement('div')
        reference.className = 'board-photo'
        const img = source.querySelector('.board-photo img').cloneNode()
        img.alt = ''
        reference.append(img)
        preview.append(reference, boardHost, repeat)
        placeholder.append(preview, title)
        const focused = document.activeElement?.matches('.card-reroll') &&
          document.activeElement.dataset.version === repeat.dataset.version
        boardHistory.placePending(imageId, placeholder, boardOrder)
        labelReroll(repeat)
        if (focused) repeat.focus({ preventScroll: true })
      } else {
        placeholder.append(boardHost, title)
        placeOnBoard(placeholder, boardOrder)
      }
    }
    const runLabel = boardReroll ? 'Run ' + boardReroll.order + ' from v' + entries.get(imageId).number : ''
    function cancelFromBoard() {
      cancel()
      const card = boardHost.closest('.board-card, .variation-set')
      const source = boardHistory.card(imageId)
      const next = (boardReroll && (getComputedStyle(source).visibility === 'hidden'
        ? source.closest('.regeneration-group')?.querySelector('.toggle-regenerations')
        : source.querySelector('.card-reroll'))) ||
        card?.querySelector('.card-reroll, .variation-card > textarea, h2') || $('new-board-image')
      const target = next.getClientRects().length ? next : $('new-board-image')
      target.focus({ preventScroll: true })
    }
    const boardProgress = runProgress(runLabel ? runLabel + ' · ' + label : label, cancel && cancelFromBoard)
    function refreshCardButton() {
      const again = boardHistory.card(imageId)?.querySelector('.card-reroll')
      if (again) labelReroll(again)
    }
    if (boardReroll) sourceActivity.querySelector('.reroll-error')?.remove()
    boardHost.append(boardProgress.element)
    if (boardReroll) refreshCardButton()
    return {
      update(text, fraction, canCancel) {
        boardProgress.update(runLabel ? runLabel + ' · ' + text : text, fraction, canCancel)
      },
      finish(error) {
        if (boardReroll) {
          if (boardHistory.removePending(imageId, placeholder)) $('new-board-image').focus({ preventScroll: true })
          refreshCardButton()
          if (error) {
            const note = sourceActivity.querySelector('.reroll-error') ?? document.createElement('small')
            note.className = 'reroll-error'
            note.setAttribute('role', 'status')
            note.textContent = 'Couldn’t regenerate version ' + entries.get(imageId).number + '. ' + error
            sourceActivity.append(note)
          }
        } else placeholder?.remove()
        boardProgress.element.remove()
      },
    }
  }
  function queueImage(settings, source, data, selectResult = true, group) {
    data.boardOrder = reserveBoardOrder()
    const selection = data.selection
    const outputId = crypto.randomUUID()
    if (canvasView !== 'board') {
      revealBoardVersion = data.boardReroll && { outputId, source: data.boardReroll.source }
      if (!revealBoardVersion) viewPositions.set('board', { left: 0, top: 0 })
    }
    const preview = previewRevision
    function shouldSelect() {
      if (!selectResult || preview !== previewRevision) return false
      // Follow completed requests in submission order, even while the next prompt is being written.
      if (current?.boardOrder > data.boardOrder) return false
      // Keep the source in place while its mask or references are being edited.
      return board.drag?.tool !== 'brush' && !$('reference-library').open
    }
    const editReferences = source ? (data.parents ?? []).slice(1).map((id) => entries.get(id)?.blob) : []
    const region = source ? board.bounds(source, selection) : null
    const mask = source ? board.mask(source, selection) : Promise.resolve(null)
    // Capture the selection now, including any PNG encoding failure before this job's turn to submit.
    const pixels = mask.then(
      (value) => ({ value }),
      (error) => ({ error }),
    )
    message()
    return submitImage(
      settings, data,
      async (controls) => {
        const captured = await pixels
        if (captured.error) throw captured.error
        const entry = await renderVersion(settings, controls, {
          inputs: {
            source: source?.blob,
            editReferences,
            sourceWidth: source?.width,
            sourceHeight: source?.height,
            mask: captured.value,
            region,
          },
          data: { ...data, id: outputId },
          select: shouldSelect,
        })
        message('Version ' + entry.number + ' saved.')
      },
      {
        retryable: true,
        group,
        track: (cancel) => trackRun({
          imageId: data.boardReroll?.source, outputId, label: settings.prompt,
          boardReroll: data.boardReroll, boardOrder: data.boardOrder,
        }, cancel),
      },
    )
  }

  const promptContext = () => mode + '/' + $('model').value
  function descriptionKey() {
    return preferredVisionModel() + '/' + $('model').value
  }
  function sourcePrompt(entry, key) {
    return generationPrompt(entry) ?? entry.descriptions?.[key]
  }
  function updatePromptSources() {
    if (!current) return
    const key = descriptionKey()
    const selected = $('from-selected-image')
    const text = sourcePrompt(current, key)
    selected.hidden = false
    selected.disabled = pendingDescriptions.has(current.id + '/' + key)
    const charge = where === 'cloud' ? ' · Cloud' : ''
    selected.textContent = selected.disabled
      ? 'Describing…'
      : text ? 'From selected image' : 'Describe selected' + charge
    selected.title = text
      ? 'Load the prompt for version ' + current.number
      : 'Describe version ' + current.number + ' with the mood vision model' +
        (where === 'cloud' ? ' on Comfy Cloud (uses credits)' : ' on this computer')
    if (promptLibrary?.node.open) {
      for (const button of promptLibrary.sources.children) labelPromptSource(button, entries.get(button.dataset.id))
      filterPromptSources()
    }
  }
  function applySourcePrompt(text, status, negative) {
    const before = promptPair()
    $('prompt').value = text
    setNegative(negative)
    syncPromptActions(before.text === text && before.negativePrompt === negativeValue() ? previousPrompt : before)
    message(status)
  }
  async function loadImagePrompt(entry) {
    const key = descriptionKey()
    const requestKey = entry.id + '/' + key
    if (pendingDescriptions.has(requestKey)) return
    if (promptLibrary?.node.open) promptLibrary.close()
    const revision = ++workRevision
    const text = sourcePrompt(entry, key)
    if (text) {
      const kind = generationPrompt(entry) ? 'prompt' : 'description'
      applySourcePrompt(text, 'Loaded the ' + kind + ' from version ' + entry.number + '.', recipeNegativePrompt(entry.settings))
      $('prompt').focus()
      return
    }
    const viewed = current
    const draftText = $('prompt').value
    const options = {
      where,
      build: localBuild(),
      visionModel: preferredVisionModel(),
      imageModel: $('model').value,
      references: [entry],
      direction: 'describe',
      count: 1,
    }
    pendingDescriptions.add(requestKey)
    updatePromptSources()
    message('Describing version ' + entry.number + ' with the mood vision model…')
    $('prompt').focus()
    const label = 'Describe image · version ' + entry.number
    const describe = async (controls) => {
      const { prompts } = await suggestVariations(options, { ...controls, requestFiles })
      const description = prompts[0]
      entry.descriptions = { ...entry.descriptions, [key]: description }
      if (workRevision === revision && current === viewed && $('prompt').value === draftText && root.isConnected)
        applySourcePrompt(description, 'Described version ' + entry.number + '.')
      else message('Description ready for version ' + entry.number + '.')
      await idb.update('files', 'riff:' + entry.id, (record) => ({
        ...record, descriptions: { ...record.descriptions, [key]: description },
      }))
    }
    const outcome = await submit(label, where, describe, {
      build: options.build,
      track: () => trackRun({ imageId: entry.id, label }),
    })
    pendingDescriptions.delete(requestKey)
    updatePromptSources()
    if (!outcome.ok && !outcome.cancelled) message(outcome.error.message, true)
  }
  $('from-selected-image').onclick = () => loadImagePrompt(current)
  function labelPromptSource(button, entry) {
    const key = descriptionKey()
    const text = sourcePrompt(entry, key)
    const savedPrompt = generationPrompt(entry)
    button.disabled = pendingDescriptions.has(entry.id + '/' + key)
    button.querySelector('strong').textContent = [
      'Version ' + entry.number,
      savedPrompt ? '' : entry.name,
      entry.id === current?.id ? 'Current image' : '',
      entry.settings && recipeMode(entry) === 'edit' ? 'Edit instruction' : '',
      !savedPrompt && text ? 'Vision description' : '',
    ].filter(Boolean).join(' · ')
    button.querySelector('span').textContent = button.title = text || [
      button.disabled ? 'Describing…' : 'Describe with vision model',
      where === 'cloud' ? 'Cloud · uses credits' : '',
    ].filter(Boolean).join(' · ')
  }
  function promptSourceButton(entry) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.id = entry.id
    const img = document.createElement('img')
    img.alt = ''
    img.loading = 'lazy'
    img.src = entry.thumbnailUrl ?? entry.url
    button.append(img, document.createElement('strong'), document.createElement('span'))
    labelPromptSource(button, entry)
    button.onclick = () => loadImagePrompt(entry)
    return button
  }
  function filterPromptSources() {
    const { search, sources, empty } = promptLibrary
    search.hidden = sources.childElementCount < 7
    const query = search.value.trim().toLowerCase()
    for (const button of sources.children) button.hidden = !button.textContent.toLowerCase().includes(query)
    empty.hidden = Boolean(sources.querySelector('button:not([hidden])'))
  }
  $('from-image').onclick = () => {
    workRevision++
    const items = Array.from(entries.values()).reverse()
    const first = items.indexOf(current)
    if (first > 0) items.unshift(...items.splice(first, 1))
    const content = $('prompt-library-content').content.cloneNode(true)
    const sources = content.querySelector('#prompt-sources')
    const search = content.querySelector('#prompt-search')
    const empty = content.querySelector('#no-matching-prompts')
    sources.append(...items.map(promptSourceButton))
    const dialog = openDialog({ heading: 'Use a prompt from an image' }, content)
    dialog.node.id = 'prompt-library'
    promptLibrary = { ...dialog, sources, search, empty }
    dialog.node.addEventListener('close', () => {
      if (promptLibrary?.node === dialog.node) promptLibrary = undefined
    }, { once: true })
    filterPromptSources()
    search.oninput = filterPromptSources
    search.onkeydown = (event) => {
      if (event.isComposing || (event.key !== 'Enter' && event.key !== 'ArrowDown')) return
      const first = sources.querySelector('button:enabled:not([hidden])')
      if (!first) return
      event.preventDefault()
      if (event.key === 'ArrowDown') first.focus()
      else first.click()
    }
    if (search.hidden) sources.querySelector('button:enabled')?.focus()
    else search.focus()
  }
  function showSuggestion() {
    const result = suggestionsToReview.get(promptContext())?.[0]
    $('suggestion').hidden = !result
    const additions = result?.exclusions?.join(', ')
    $('suggestion-text').textContent = (result?.text ?? '') + (additions ? '\nNegative prompt: ' + additions : '')
  }
  function usePrompt(result) {
    const before = promptPair()
    $('prompt').value = result.text
    if (result.exclusions?.length && before.negativePrompt !== undefined) {
      const negative = mergeExclusions(before.negativePrompt, result.exclusions)
      setNegative(negative)
      if (negative !== before.negativePrompt && canvasView === 'image') $('negative-options').open = true
    }
    syncPromptActions(before)
    message('Prompt ready · ' + result.writer)
  }
  $('apply-suggestion').onclick = () => {
    usePrompt(suggestionsToReview.get(promptContext())[0])
    suggestionsToReview.get(promptContext())?.shift()
    showSuggestion()
  }
  $('dismiss-suggestion').onclick = () => {
    suggestionsToReview.get(promptContext())?.shift()
    showSuggestion()
  }

  $('prompt').oninput = () => syncPromptActions()
  $('negative-prompt').oninput = () => {
    setNegative($('negative-prompt').value)
    syncPromptActions()
  }
  $('undo-prompt').onclick = () => {
    $('prompt').value = previousPrompt.text
    setNegative(previousPrompt.negativePrompt)
    syncPromptActions()
    $('prompt').focus()
    message('Original prompt restored.')
  }
  $('prompt-writer').onchange = () => localStorage.setItem('riff:prompt-writer', $('prompt-writer').value)
  async function rewritePrompt(action) {
    const prompt = $('prompt').value,
      context = promptContext()
    const options = {
      mode,
      imageModel: $('model').value,
      prompt,
      negativePrompt: negativeValue(),
      action,
      writer: $('prompt-writer').value,
      where,
      build: localBuild(),
    }
    message()
    await submit(
      (action === 'compress' ? 'Compress · ' : 'Expand · ') + (prompt || 'New idea'),
      options.where,
      async (controls) => {
        const result = await expandPrompt(options, { ...controls, requestFiles })
        if (context === promptContext() && $('prompt').value === prompt && negativeValue() === options.negativePrompt) {
          usePrompt(result)
        } else {
          const waiting = suggestionsToReview.get(context) ?? []
          waiting.push(result)
          suggestionsToReview.set(context, waiting)
          message('Suggested prompt ready to review.')
        }
        showSuggestion()
      },
      { build: options.build },
    )
  }
  $('expand').onclick = () => rewritePrompt('expand')
  $('compress').onclick = () => rewritePrompt('compress')

  $('import').onclick = () => $('file').click()
  $('file').onchange = $('edit-files').onchange = (e) => {
    importImages(Array.from(e.target.files), { forEdit: e.target === $('edit-files') }).catch(fail)
    e.target.value = ''
  }
  for (const area of [$('surface'), $('image-board')]) {
    area.ondragover = (e) => e.preventDefault()
    area.ondrop = (e) => {
      e.preventDefault()
      importImages(Array.from(e.dataTransfer.files)).catch(fail)
    }
  }
  document.addEventListener('paste', (e) => {
    if (!root.isConnected || document.querySelector('dialog[open]')) return
    if (e.defaultPrevented || $('setup').open || !e.clipboardData) return
    if (e.target.closest?.('input,textarea,[contenteditable]') && e.clipboardData.getData('text/plain'))
      return
    let files = Array.from(e.clipboardData.files ?? [])
    if (!files.length)
      files = Array.from(e.clipboardData.items)
        .filter((item) => item.kind === 'file')
        .map((item) => item.getAsFile())
    const images = files.filter((file) => file?.type.startsWith('image/'))
    if (!images.length) return
    e.preventDefault()
    workRevision++
    importImages(images).catch(fail)
  }, { signal })
  $('new-board-image').onclick = () => {
    previewRevision++
    variations.close()
    setView('image')
    switchMode('create')
    imageDestination = 'board'
    updateRunLabel()
    focusCanvas(false)
    $('prompt').focus()
    if ($('prompt').value === models[$('model').value].example) $('prompt').select()
  }
  $('create').onclick = () => {
    if (mode !== 'create') previewRevision++
    resumeEdit = false
    switchMode('create')
    $('prompt').focus()
  }
  $('edit').onclick = (event) => {
    if (mode !== 'edit') previewRevision++
    if (!current) {
      event.preventDefault()
      $('edit-files').click()
    } else {
      switchMode('edit')
      focusCanvas(false)
      $('prompt').focus()
    }
  }
  $('model').onchange = () => {
    const preset = $('ratio').value
    setSize(outputSizes($('model').value)[preset] ? preset : preset.split('@')[0])
    loraPicker.useModel($('model').value)
    refreshRerollLabels()
    const prompt = $('prompt').value
    if (mode === 'create') {
      const outgoing = promptModel
      generationPrompts.set(outgoing, prompt)
      promptModel = $('model').value
      if (prompt === models[outgoing].example) $('prompt').value = models[promptModel].example
    }
    drawIdeas()
    showModelSettings()
    syncPromptActions()
  }
  $('ratio').onchange = () => {
    setSize($('ratio').value)
    if ($('ratio').value === 'custom') {
      $('width').focus()
      $('width').select()
    }
  }
  $('swap-size').onclick = () => {
    const width = $('height').valueAsNumber
    const height = $('width').valueAsNumber
    const sizes = outputSizes($('model').value)
    const preset = Object.keys(sizes).find((ratio) => sizes[ratio][0] === width && sizes[ratio][1] === height)
    setSize(preset ?? 'custom', width, height)
    workRevision++
    variations.refresh()
    saveDraft()
  }
  for (const id of ['width', 'height'])
    $(id).oninput = () => {
      $('ratio').value = 'custom'
      $('custom-size').hidden = false
      showCropNote()
    }
  $('ideas').onchange = () => {
    $('prompt-options').open = false
    const previous = $('prompt').value
    if ($('ideas').value) $('prompt').value = $('ideas').value
    syncPromptActions(previous === $('prompt').value ? null : previous)
    $('ideas').selectedIndex = 0
    $('prompt').focus()
  }
  $('save-look').onclick = async () => {
    $('prompt-options').open = false
    const prompt = $('prompt').value.trim()
    if (!prompt) {
      message('Enter an edit instruction to save as a look.')
      $('prompt').focus()
      return
    }
    try {
      savedLooks = await idb.update('versions', 'riff:looks', (old) => [
        prompt,
        ...(old ?? []).filter((value) => value !== prompt),
      ])
      drawIdeas()
      message('Look saved.')
    } catch (error) {
      fail(error)
    }
  }
  $('brush').onclick = () => {
    if (mode !== 'edit') switchMode('edit')
    editOriginal()
    board.selectTool('brush')
  }
  $('pan').onclick = () => board.selectTool('pan')
  $('undo').onclick = () => {
    editOriginal()
    board.undo()
  }
  $('redo').onclick = () => board.redo()
  $('clear-mask').onclick = () => {
    editOriginal()
    board.clear()
  }
  $('size').oninput = (e) => {
    board.setBrushSize(Number(e.target.value))
    syncTools()
  }
  $('fit').onclick = () => board.fit()
  $('plus').onclick = () => board.scale(1.25)
  $('minus').onclick = () => board.scale(0.8)
  $('compare').onpointerdown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    compare(true)
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    $('compare').addEventListener(event, () => compare(false))
  document.addEventListener('keydown', (e) => {
    if (!root.isConnected || document.querySelector('dialog[open]')) return
    const viewShortcut = macKeyboard ? e.metaKey && !e.altKey : e.altKey && !e.metaKey
    if (
      viewShortcut &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.isComposing &&
      !e.defaultPrevented &&
      /^[12]$/.test(e.key)
    ) {
      e.preventDefault()
      const tab = viewTabs.children[Number(e.key) - 1]
      tab.click()
      tab.focus()
      return
    }
    if (e.key === 'Escape') {
      const menu = root.querySelector('.flyout[open]')
      if (menu) {
        e.preventDefault()
        menu.open = false
        menu.querySelector('summary').focus()
        return
      }
    }
    if (canvasView === 'image' && current && !$('setup').open && !e.isComposing) {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!e.repeat) exportImage(current)
        return
      }
      const thumbnail = e.target.closest('.version')
      const browse = ['ArrowLeft', 'ArrowRight'].includes(e.key) ||
        (thumbnail && ['ArrowUp', 'ArrowDown'].includes(e.key))
      if (
        browse && (thumbnail || e.target === $('surface')) &&
        !e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey
      ) {
        e.preventDefault()
        const selected = versions.querySelector('[aria-current="true"]')
        const next = ['ArrowLeft', 'ArrowUp'].includes(e.key)
          ? selected?.previousElementSibling
          : selected?.nextElementSibling
        if (next) {
          next.click()
          if (thumbnail) next.focus()
          next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
        return
      }
    }
    if (e.key === 'Escape' && !$('mood-composer').hidden && canvasView === 'board' && !$('setup').open) {
      e.preventDefault()
      closeComposer()
      return
    }
    if (
      e.key === 'Escape' &&
      canvasView === 'board' &&
      !e.target.closest('input,select,textarea,dialog') &&
      boardSelection.clear()
    ) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape' && $('inspector').hidden && !$('setup').open) {
      focusCanvas(false)
      $('focus-canvas').focus()
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.isComposing && !$('setup').open) {
      if (e.defaultPrevented || e.target.closest('#queue-panel')) return
      e.preventDefault()
      if (e.repeat) return
      if (canvasView === 'board') {
        const button = $('mood-composer').hidden ? $('generate-board') : $('auto-variations')
        if (!button.hidden && !button.disabled) button.click()
      } else if (!$('inspector').hidden) {
        $('form').requestSubmit($('run'))
      }
      return
    }
    if (e.target.closest('textarea,input,select,dialog,[contenteditable]')) return
    if (
      canvasView === 'image' &&
      mode === 'edit' &&
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      (e.target.closest('#surface,#clear-mask') || e.target === document.body)
    ) {
      const key = e.key.toLowerCase()
      if (key === 'z' || key === 'y') {
        e.preventDefault()
        workRevision++
        editOriginal()
        if (key === 'y' || e.shiftKey) board.redo()
        else board.undo()
        return
      }
    }
    if (
      e.code === 'Space' &&
      current?.parent &&
      (e.target === $('compare') || !e.target.closest('button,a,summary'))
    ) {
      e.preventDefault()
      compare(true)
    }
  }, { signal })
  document.addEventListener('keyup', (e) => {
    if (!root.isConnected) return
    if (e.code === 'Space') compare(false)
  }, { signal })
  window.addEventListener('blur', () => compare(false), { signal })
  $('form').onsubmit = run
  $('export').onclick = () => {
    if (current) exportImage(current)
  }
  function reroll(entry, selectResult = true, group) {
    if (!entry?.settings || !validSettings()) return
    const settings = regenerationSettings(entry, sharedSettings(), randomSeed())
    const edit = settings.mode === 'edit'
    const source = edit ? entries.get(entry.parent ?? entry.parents?.[0]) : null
    if (edit && !source) return message('The source image for this edit is unavailable.', true)
    ensureBoard()
    const restorePosition = anchorBoardCard(boardHistory.card(entry.id))
    const boardReroll = boardHistory.request(entry.id)
    const data = {
      kind: 'New seed',
      selection: source ? entry.selection ?? [] : [],
      boardReroll,
      parent: source?.id ?? entry.id,
      parents: source ? entry.parents : undefined,
    }
    if (edit) settings.seed = availableSeed(settings, data)
    const job = queueImage(settings, source, data, selectResult, group)
    restorePosition?.()
    return job
  }
  $('reroll').onclick = () => reroll(current)
  function loadRecipe(entry) {
    const s = { ...entry.settings, model: currentImageModel(entry.settings.model) }
    const editing = recipeMode(entry) === 'edit'
    if (mode === 'create' && promptModel) generationPrompts.set(promptModel, $('prompt').value)
    if (where !== (s.where ?? 'local')) setDestination(s.where ?? 'local')
    recipeBase = editing ? entries.get(entry.parent ?? entry.parents?.[0]) : undefined
    switchMode(editing ? 'edit' : 'create')
    $('model').value = s.model
    loraPicker.useModel(s.model, !s.build || s.build === localBuild() ? s.loras ?? [] : undefined)
    samplingControls.loadRecipe({ settings: s, graph: entry.graph })
    if (!editing) promptModel = s.model
    editRefs.set(editing ? (entry.parents ?? []).slice(1) : [])
    $('overlay').hidden = !editing || Boolean(recipeBase)
    board.selectTool(editing && !recipeBase ? 'brush' : 'pan')
    refreshRerollLabels()
    drawIdeas()
    setNegative(recipeNegativePrompt(s))
    showModelSettings()
    $('prompt').value = s.prompt
    $('seed').value = s.seed ?? ''
    $('recipe').open = false
    const width = s.width ?? entry.width
    const height = s.height ?? entry.height
    setSize(recipeSizePreset(s, width, height, recipeBase), width, height)
    syncPromptActions()
    syncTools()
    const loaded = 'Loaded settings from version ' + entry.number + '.'
    if (recipeBase) message(loaded + ' Edits use source v' + recipeBase.number + '.')
    else if (editing) message('Original source unavailable. Using this image as the edit source.')
    else message(loaded)
  }
  function openBoardImage(entry, trigger) {
    if (entry.settings) resumeEdit = false
    openImageTab(entry, trigger)
    focusCanvas(false)
    if (entry.settings) loadRecipe(entry)
    else if (generationPrompt(entry)) {
      switchMode('create')
      applySourcePrompt(generationPrompt(entry), 'Loaded the embedded prompt from version ' + entry.number + '.')
    } else message('Imported image · No saved generation settings.')
    root.querySelector('.composer-fields').scrollTop = 0
    $('surface').focus({ preventScroll: true })
  }
  $('reuse').onclick = () => {
    loadRecipe(current)
    editOriginal()
  }
  async function openWorkflow(entry) {
    try {
      const result = await openInComfy({
        graph: entry.graph,
        where: entry.settings.where ?? 'local',
        build: entry.settings.build ?? destination.build,
        when: entry.time,
      })
      message(result.opened ? 'Workflow opened in ComfyUI.' : result.note || 'Workflow JSON exported.')
    } catch (error) {
      fail(error)
    }
  }
  $('workflow').onclick = () => openWorkflow(current)
  // Record the interaction before field handlers snapshot the draft for asynchronous work.
  root.addEventListener('input', () => workRevision++, true)
  root.addEventListener('change', () => workRevision++, true)
  for (const event of ['pointerdown', 'wheel']) $('surface').addEventListener(event, () => workRevision++)
  for (const id of [
    'edit',
    'edit-references',
    'create',
    'reuse',
    'undo',
    'redo',
    'clear-mask',
    'import',
    'undo-prompt',
    'apply-suggestion',
  ])
    $(id).addEventListener('click', () => workRevision++)
  async function start() {
    for (const writer of writers)
      $('prompt-writer').add(new Option(writer.label + ' · ' + models[writer.model].label, writer.model))
    const preferred = localStorage.getItem('riff:prompt-writer')
    $('prompt-writer').value = writers.some((writer) => writer.model === preferred) ? preferred : 'auto'
    let saved
    const stored = localStorage.getItem(key(draftKey))
    if (stored) {
      try {
        saved = JSON.parse(stored)
      } catch {
        localStorage.removeItem(key(draftKey))
      }
    }
    const [looks, recovered] = await Promise.all([
      idb.get('versions', 'riff:looks'),
      saved ? null : idb.get('versions', draftKey),
    ])
    saved ??= recovered
    savedLooks = looks ?? []
    if (saved) {
      migrateModelDraft(saved)
      for (const operation of ['create', 'edit']) {
        const form = saved.forms?.[operation]
        if (models[form?.model]?.modes.includes(operation)) draft[operation] = form
      }
      for (const [model, prompt] of Object.entries(saved.prompts ?? {})) generationPrompts.set(model, prompt)
      for (const [context, text] of Object.entries(saved.negativePrompts ?? {})) negativePrompts.set(context, text)
      loraPicker.restore(saved.loras ?? [])
      samplingControls.restore(saved.sampling ?? {})
      $('seed').value = saved.seed ?? ''
      $('lock-seed').checked = saved.seedLocked === true
      $('size').value = saved.brushSize ?? 6
      board.setBrushSize(Number($('size').value))
    }
    setDestination(saved?.where ?? where)
    switchMode('create')
    const [ids, sets, legacyCanvas, removed] = await Promise.all([
      idb.get('versions', collection),
      idb.get('versions', variationSetsKey),
      idb.get('versions', 'riff:mood-nodes:v1'),
      idb.get('versions', removedKey),
    ])
    const records = await Promise.all(
      (ids ?? []).map(async (id) => {
        const [record, mask] = await Promise.all([
          idb.get('files', 'riff:' + id),
          idb.get('versions', 'riff:mask:' + id),
        ])
        if (record && mask) record.draftSelection = mask
        return record
      }),
    )
    signal.throwIfAborted()
    const activeId = localStorage.getItem(key('riff:active'))
    const editing = saved?.mode === 'edit' || saved?.resumeEdit
    boardHistory.restore(saved?.collapsedRegenerations)
    for (const id of removed ?? []) removedFromBoard.add(id)
    const images = projectImages(records, sets, legacyCanvas, editing ? activeId : null)
    for (const set of Object.values(sets ?? {})) reserveBoardOrder(set.boardOrder ?? 0)
    for (const record of restoreBoardOrders(images)) register(record)
    updateVersionCounts()
    if (entries.size) displayImage(entries.get(activeId) ?? Array.from(entries.values()).at(-1))
    else {
      $('empty-image').hidden = $('empty-board').hidden = false
      $('artboard').hidden = root.querySelector('.tools').hidden = true
      $('edit').disabled = false
      $('mix-images').disabled = true
      $('count').textContent = '0'
    }
    if (current && saved?.editInputs?.image === current.id) {
      recipeBase = entries.get(saved.editInputs.base)
      editRefs.set(saved.editInputs.references ?? [])
    }
    if (boardReady) variations.restore(sets)
    else savedVariationSets = sets
    boardSelection.replace((saved?.selectedImages ?? []).filter((id) => !removedFromBoard.has(id)))
    const view = localStorage.getItem(key('riff:view'))
    if (current && editing) switchMode('edit')
    setView(view === 'board' || view === 'branches' ? 'board' : 'image')
    draftReady = true
  }
  let scroll
  root.addEventListener('prompt-to-image-deactivate', () => {
    promptLibrary?.close()
    const panel = panels[canvasView]
    scroll = [panel.scrollLeft, panel.scrollTop]
  })
  root.addEventListener('prompt-to-image-activate', () => {
    $('run-destination').append(menu)
    choices.onclick = pickDestination
    if (where === 'local' && localOption.disabled) setDestination('cloud')
    else {
      showDestination()
      if (listedBuild !== localBuild()) syncBuild()
    }
    updatePromptSources()
    const panel = panels[canvasView]
    if (scroll) {
      panel.scrollLeft = scroll[0]
      panel.scrollTop = scroll[1]
    }
    if (canvasView === 'image') {
      board.layout()
      scrollToLatestThumbnail()
    }
  })
  signal.addEventListener('abort', () => {
    promptLibrary?.close()
    cancelAnimationFrame(thumbnailFrame)
    promptObserver.disconnect()
    board.observer.disconnect()
    for (const entry of entries.values()) {
      if (entry.originalUrl) URL.revokeObjectURL(entry.originalUrl)
      if (entry.thumbnailUrl) URL.revokeObjectURL(entry.thumbnailUrl)
    }
  }, { once: true })
  start().catch(fail)
}
