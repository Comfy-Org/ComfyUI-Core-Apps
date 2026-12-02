const catalogKey = 'riff:projects:v1'
const activeKey = 'riff:current-project'
const main = { id: 'main', name: 'Main project' }
const colors = ['Amber', 'Cobalt', 'Copper', 'Coral', 'Golden', 'Indigo', 'Jade', 'Silver', 'Violet']
const scenes = ['Canyon', 'Coast', 'Dunes', 'Forest', 'Garden', 'Harbor', 'Meadow', 'Ridge', 'Valley']

function suggestProjectName(projects) {
  const pick = (words) => words[Math.floor(Math.random() * words.length)]
  const base = pick(colors) + ' ' + pick(scenes)
  const taken = new Set(projects.map(({ name }) => name.toLowerCase()))
  let name = base
  for (let number = 2; taken.has(name.toLowerCase()); number++) name = base + ' ' + number
  return name
}

const projectPrefix = (id) => 'riff:project:' + id + ':'

// The original project keeps its existing IndexedDB records and local draft keys.
export function projectStorage(database, id) {
  const key = (name) => (id === main.id ? name : projectPrefix(id) + name)
  // Check membership in the same transaction as each write, including results arriving from another window.
  const guard = {
    store: 'versions',
    key: catalogKey,
    accepts: (projects) => (projects ?? [main]).some((project) => project.id === id),
  }
  return {
    key,
    idb: {
      get: (store, name) => database.get(store, key(name)),
      put: (store, name, value) => database.put(store, key(name), value, { guard }),
      update: (store, name, change) => database.update(store, key(name), change, { guard }),
    },
  }
}

function clearProjectDraft(id) {
  const keys = id === main.id
    ? ['riff:active', 'riff:view', 'riff:studio-draft:v1']
    : Object.keys(localStorage).filter((key) => key.startsWith(projectPrefix(id)))
  for (const key of keys) localStorage.removeItem(key)
}

function deleteProject(database, id) {
  return database.update('versions', catalogKey, (stored, txn) => {
    const catalog = stored ?? [main]
    const remaining = catalog.filter((project) => project.id !== id)
    if (remaining.length === catalog.length) return catalog
    const legacy = id === main.id
    const prefix = legacy ? 'riff:' : projectPrefix(id)
    const range = IDBKeyRange.bound(prefix, prefix + '\uffff')
    for (const name of ['versions', 'files']) {
      const store = txn.objectStore(name)
      if (legacy) {
        // Main predates project namespaces and shares its prefix with the catalog and other projects.
        const scan = store.openKeyCursor(range)
        scan.onsuccess = () => {
          const cursor = scan.result
          if (!cursor) return
          if (cursor.key !== catalogKey && !cursor.key.startsWith('riff:project:')) store.delete(cursor.key)
          cursor.continue()
        }
      } else store.delete(range)
    }
    return remaining.length ? remaining : [{ id: crypto.randomUUID(), name: suggestProjectName(catalog) }]
  }, { stores: ['files'] })
}

// Older releases saved a built-in image in the library as soon as the main project opened.
export function projectImages(records, sets, canvas, editSource) {
  const images = records.filter(Boolean)
  const starter = images.find((image) => image.id === 'alpine' && image.kind === 'Starter artwork')
  if (!starter) return images

  const id = starter.id
  const placed = canvas?.images?.includes(id) ?? Boolean(canvas?.pinned?.['image/' + id])
  const recipes = [...Object.values(sets ?? {}), ...(canvas?.mixes ?? []), ...(canvas?.edits ?? [])]
  const inUse =
    starter.draftSelection?.length ||
    editSource === id ||
    (placed && !canvas?.removed?.includes(id)) ||
    recipes.some((recipe) => recipe.source === id || recipe.sources?.includes(id)) ||
    images.some((image) => image.parent === id || image.parents?.includes(id))
  return inUse ? images : images.filter((image) => image !== starter)
}

export async function mountProjects(database, mountStudio) {
  // Finish local draft cleanup if the window closed after the IndexedDB deletion committed.
  const draftProjects = new Set([main.id])
  for (const key of Object.keys(localStorage)) {
    const match = /^riff:project:([^:]+):/.exec(key)
    if (match) draftProjects.add(match[1])
  }
  let catalog = (await database.get('versions', catalogKey)) ?? [main]
  for (const project of catalog) draftProjects.delete(project.id)
  for (const id of draftProjects) clearProjectDraft(id)
  const template = document.createElement('div')
  const host = document.createElement('div')
  host.className = 'project-host'
  const draftBar = document.querySelector('.draft-bar')
  if (draftBar) draftBar.after(host)
  else document.body.prepend(host)
  for (const child of Array.from(document.body.children))
    if (child.matches('header.top,main,dialog:not(#project-dialog)')) template.append(child)
  const dialog = document.getElementById('project-dialog')
  const field = document.getElementById('project-name')
  const save = document.getElementById('project-save')
  const cancel = document.getElementById('project-cancel')
  const error = document.getElementById('project-error')
  const sessions = new Map()
  const counts = new Map()
  const changes = new BroadcastChannel(catalogKey)
  const heading = document.getElementById('project-heading')
  const note = document.getElementById('project-delete-note')
  let active, action, target, chooser

  function applyCatalog(projects, preferred = active) {
    const index = catalog.findIndex(({ id }) => id === active)
    const ids = new Set(projects.map(({ id }) => id))
    for (const { id } of catalog) {
      if (ids.has(id)) continue
      const session = sessions.get(id)
      session?.lifetime.abort()
      sessions.delete(id)
      counts.delete(id)
      clearProjectDraft(id)
      if (id === target && dialog.open) dialog.close()
    }
    catalog = projects
    if (dialog.open && action === 'delete') describeDeletion()
    const neighbor = catalog[Math.min(index, catalog.length - 1)] ?? catalog[0]
    const next = ids.has(preferred) ? preferred : neighbor.id
    if (next !== active) select(next)
    else updateChooser()
    window.comfyDesktopRuns?.reportRun({ running: Array.from(counts.values()).some(Boolean) })
  }

  function describeDeletion() {
    const name = catalog.find((project) => project.id === target).name
    heading.textContent = 'Delete “' + name + '”?'
    note.textContent = 'This permanently removes this project’s images, prompts, and edits from the app and cancels its active runs.'
    if (catalog.length === 1) note.textContent += ' A new empty project will open.'
  }

  function updateChooser() {
    const options = catalog.map(({ id, name }) => {
      const n = counts.get(id)
      return new Option(n ? name + ' · ' + n + (n === 1 ? ' run' : ' runs') : name, id)
    })
    chooser.replaceChildren(
      ...options,
      new Option('New project…', 'new'),
      new Option('Rename project…', 'rename'),
      new Option('Delete project…', 'delete'),
    )
    chooser.value = active
    chooser.disabled = false
  }

  function select(id) {
    sessions.get(active)?.root.dispatchEvent(new Event('prompt-to-image-deactivate'))
    let session = sessions.get(id)
    const fresh = !session
    if (fresh) {
      session = { root: template.cloneNode(true), lifetime: new AbortController() }
      sessions.set(id, session)
    }
    const { root, lifetime } = session
    // Only the visible workspace is connected. Background jobs still own their project controls and storage.
    host.replaceChildren(root)
    active = id
    localStorage.setItem(activeKey, id)
    chooser = root.querySelector('#project-switch')
    updateChooser()
    chooser.onchange = () => {
      const value = chooser.value
      if (!['new', 'rename', 'delete'].includes(value)) {
        select(value)
        chooser.focus()
        return
      }
      chooser.value = active
      action = value
      target = active
      const deleting = action === 'delete'
      save.dataset.variant = deleting ? 'destructive' : 'primary'
      field.disabled = field.hidden = field.labels[0].hidden = deleting
      note.hidden = !deleting
      if (deleting) {
        describeDeletion()
        save.textContent = 'Delete project'
        dialog.setAttribute('aria-describedby', note.id)
      } else {
        dialog.removeAttribute('aria-describedby')
        const renaming = action === 'rename'
        heading.textContent = renaming ? 'Rename project' : 'New project'
        save.textContent = renaming ? 'Save name' : 'Create project'
        field.value = renaming ? catalog.find((project) => project.id === target).name : suggestProjectName(catalog)
      }
      field.setCustomValidity('')
      error.hidden = true
      dialog.showModal()
      if (deleting) cancel.focus()
      else {
        field.focus()
        field.select()
      }
    }
    if (fresh)
      mountStudio(root, {
        ...projectStorage(database, id),
        signal: lifetime.signal,
        onJobs(count) {
          if (lifetime.signal.aborted) return
          counts.set(id, count)
          updateChooser()
          window.comfyDesktopRuns?.reportRun({ running: Array.from(counts.values()).some(Boolean) })
        },
      })
    root.dispatchEvent(new Event('prompt-to-image-activate'))
  }

  field.oninput = () => field.setCustomValidity('')
  cancel.onclick = () => dialog.close()
  dialog.addEventListener('cancel', (event) => {
    if (save.disabled) event.preventDefault()
  })
  dialog.addEventListener('close', () => chooser.focus())
  document.getElementById('project-form').onsubmit = async (event) => {
    event.preventDefault()
    if (save.disabled) return
    const operation = action
    const name = field.value.trim()
    if (operation !== 'delete' && !name) {
      field.setCustomValidity('Enter a project name.')
      field.reportValidity()
      return
    }
    const id = operation === 'new' ? crypto.randomUUID() : target
    cancel.disabled = save.disabled = true
    try {
      if (operation === 'delete') {
        applyCatalog(await deleteProject(database, id))
        changes.postMessage(null)
        return
      }
      const projects = await database.update('versions', catalogKey, (old) => {
        const projects = old ?? [main]
        if (
          projects.some((project) => project.id !== id && project.name.toLowerCase() === name.toLowerCase())
        )
          return projects
        return operation === 'rename'
          ? projects.map((project) => (project.id === id ? { id, name } : project))
          : [...projects, { id, name }]
      })
      if (!projects.some((project) => project.id === id && project.name === name)) {
        field.setCustomValidity('A project already has that name.')
        field.reportValidity()
        return
      }
      applyCatalog(projects, id)
      changes.postMessage(null)
      dialog.close()
    } catch (cause) {
      const message = operation === 'delete' ? 'Could not delete this project.' : 'Could not save this project.'
      error.textContent = message + ' ' + cause.message
      error.hidden = false
    } finally {
      cancel.disabled = save.disabled = false
    }
  }
  const saved = localStorage.getItem(activeKey)
  select(catalog.some(({ id }) => id === saved) ? saved : catalog[0].id)
  changes.onmessage = async () => applyCatalog(await database.get('versions', catalogKey))
}
