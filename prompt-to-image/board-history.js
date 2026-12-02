import { recipeMode } from './workflows.js'

// Older Image-tab rerolls of edits recorded the edit input, not the version the user regenerated.
export function regenerationSource(entry) {
  if (entry.boardReroll) return entry.boardReroll.source
  if (entry.kind === 'New seed' && entry.settings && recipeMode(entry) === 'create') return entry.parent
}

// Early Board rerolls stored their request sequence and completion time separately.
export function restoreBoardOrders(records) {
  const legacy = records.filter((entry) => entry.boardReroll && entry.boardOrder == null)
  const times = legacy.map((entry) => entry.time ?? 0).sort((a, b) => a - b)
  const orders = new Map()
  let lastOrder = -Infinity
  legacy.sort((a, b) => a.boardReroll.order - b.boardReroll.order).forEach((entry, i) => {
    lastOrder = Math.max(times[i], lastOrder + 1)
    orders.set(entry.id, lastOrder)
  })
  return records.map((entry) => orders.has(entry.id) ? { ...entry, boardOrder: orders.get(entry.id) } : entry)
}

// Within a family, each source precedes its whole branch. Siblings are newest first.
export function regenerationPosition(source, boardOrder) {
  const depth = Number(source.dataset.depth ?? 0) + 1
  let before = source.nextElementSibling
  while (before) {
    const level = Number(before.dataset.depth)
    if (level < depth || (level === depth && Number(before.dataset.boardOrder) <= boardOrder)) break
    before = before.nextElementSibling
  }
  return { depth, before }
}

function versionId(card) {
  return card.dataset.imageId ?? card.dataset.pendingId
}

export function visibleVersions(cards, selectedId, collapsed, removed) {
  const available = cards.filter((card) => !removed?.has(card.dataset.imageId))
  const [original] = available
  const pages = collapsed ? available.filter((card) => card === original || card.dataset.pendingId) : available
  const index = Math.max(0, pages.findIndex((card) => versionId(card) === selectedId))
  const current = pages[index]
  const companion = index === 0 ? pages[1] : pages.find((card) => versionId(card) === current.dataset.versionSource)
  return { available, pages, index, current, companion }
}

export function mountBoardHistory(renderVersion, saveDraft, removed) {
  const records = new Map()
  const collapsed = new Set()
  let order = 0

  function moveOriginal(card, parent, before = null) {
    const focused = card.contains(document.activeElement) && document.activeElement
    parent.insertBefore(card, before)
    if (focused) focused.focus({ preventScroll: true })
  }

  function versionNavigation(group) {
    const nav = document.createElement('div')
    nav.className = 'version-navigation'
    nav.setAttribute('role', 'group')
    nav.setAttribute('aria-label', 'Browse versions of image ' + group.original.number)
    function button(label, symbol, click) {
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'ds-button'
      el.dataset.variant = 'textonly'
      el.dataset.size = 'icon-sm'
      el.title = label
      el.setAttribute('aria-label', label)
      el.textContent = symbol
      el.onclick = click
      return el
    }
    function step(by) {
      const next = (group.index + by + group.pages.length) % group.pages.length
      group.current = versionId(group.pages[next])
      update(group)
    }
    const previous = button('Previous version', '‹', () => step(-1))
    const toggle = button('Show regenerations', '', () => {
      if (collapsed.delete(group.original.id)) {
        group.current = group.expandTo
      } else {
        collapsed.add(group.original.id)
        group.current = group.original.id
      }
      update(group)
      saveDraft()
    })
    toggle.classList.add('toggle-regenerations')
    toggle.dataset.size = 'sm'
    const next = button('Next version', '›', () => step(1))
    nav.append(previous, toggle, next)
    group.container.prepend(nav)
    return { previous, toggle, next }
  }

  function placeVersion(source, card, boardOrder) {
    const group = source.group
    if (!group.container) {
      const container = document.createElement('div')
      container.className = 'regeneration-group'
      container.setAttribute('role', 'group')
      container.setAttribute('aria-label', 'Version ' + group.original.number + ' and its regenerations')
      container.dataset.boardOrder = group.original.boardOrder
      const original = group.original.card
      original.before(container)
      moveOriginal(original, container)
      group.container = container
      group.navigation = versionNavigation(group)
    }
    const { depth, before } = regenerationPosition(source.card, boardOrder)
    card.dataset.versionSource = source.id
    card.dataset.depth = depth
    card.dataset.boardOrder = boardOrder
    group.container.insertBefore(card, before)
  }

  function update(group) {
    const original = group.original.card
    if (!group.container) {
      original.hidden = removed.has(group.original.id)
      return
    }
    // The original still sizes the slot when only its regenerations are on the Board.
    original.hidden = false
    const hide = collapsed.has(group.original.id)
    const cards = Array.from(group.container.querySelectorAll(':scope > .board-card'))
    const { available, pages, index, current, companion } = visibleVersions(cards, group.current, hide, removed)
    group.container.hidden = !current
    if (!current) return
    group.expandTo = versionId(available[1] ?? current)
    group.pages = pages
    group.current = versionId(current)
    group.index = index
    for (const card of cards) {
      if (card === current) card.dataset.page = 'current'
      else if (card === companion) card.dataset.page = 'companion'
      else delete card.dataset.page
    }
    const { toggle, previous, next } = group.navigation
    toggle.parentElement.hidden = available.length < 2
    if (pages.length === 1 && (document.activeElement === previous || document.activeElement === next)) {
      toggle.focus({ preventScroll: true })
    }
    previous.hidden = next.hidden = pages.length < 2
    const count = available.length - 1
    const label = (hide ? 'Show ' : 'Hide ') + count + (count === 1 ? ' regeneration' : ' regenerations')
    const position = pages.length === 1 ? available.length + ' versions' : 'Version ' + (index + 1) + ' of ' + pages.length
    toggle.textContent = position
    toggle.title = label
    toggle.setAttribute('aria-label', position + '. ' + label)
    toggle.setAttribute('aria-expanded', String(!hide))
    toggle.setAttribute('aria-controls', available.slice(1).map((card) => card.id).join(' '))
  }

  return {
    card: (id) => records.get(id)?.card,
    item(id) {
      const row = records.get(id)
      return row === row.group.original && row.group.container ? row.group.container : row.card
    },
    activity: (id) => records.get(id)?.activity,
    refreshMembership(ids, reveal) {
      const groups = new Set()
      for (const id of ids) {
        const row = records.get(id)
        if (!row) continue
        groups.add(row.group)
        if (reveal) {
          row.group.current = id
          if (row !== row.group.original) collapsed.delete(row.group.original.id)
        }
      }
      for (const group of groups) update(group)
    },
    snapshot: () => Array.from(collapsed),
    restore(ids) {
      for (const id of ids ?? []) collapsed.add(id)
    },
    request(source) {
      const group = records.get(source)?.group
      if (group && collapsed.delete(group.original.id)) {
        update(group)
        saveDraft()
      }
      return { source, order: ++order }
    },
    placePending(sourceId, card, boardOrder) {
      const source = records.get(sourceId)
      card.id = 'pending-' + card.dataset.pendingId
      source.group.current = card.dataset.pendingId
      placeVersion(source, card, boardOrder)
      update(source.group)
    },
    removePending(sourceId, card) {
      if (!card.parentElement) return
      const group = records.get(sourceId).group
      const focusedPending = card.contains(document.activeElement)
      const restoreFocus = focusedPending || group.navigation.toggle.parentElement.contains(document.activeElement)
      card.remove()
      if (group.current === card.dataset.pendingId) group.current = sourceId
      if (group.container.querySelector('.regeneration-row')) {
        update(group)
        if (focusedPending && !group.container.hidden) {
          const next = group.pages[group.index].querySelector('.card-reroll, button.board-photo')
          next?.focus({ preventScroll: true })
        }
      } else {
        moveOriginal(group.original.card, group.container.parentElement, group.container)
        group.container.remove()
        group.container = undefined
        update(group)
        if (restoreFocus && !group.original.card.hidden) group.original.card.querySelector('.card-reroll').focus({ preventScroll: true })
      }
      return restoreFocus && (group.container ?? group.original.card).hidden
    },
    add(entry) {
      const source = records.get(regenerationSource(entry))
      const card = document.createElement('article')
      card.className = source ? 'board-card regeneration-row' : 'board-card'
      card.id = 'board-' + entry.id
      card.dataset.imageId = entry.id
      const activity = document.createElement('div')
      activity.className = 'image-activity'
      const row = { id: entry.id, number: entry.number, card, activity, boardOrder: entry.boardOrder ?? entry.time ?? 0 }
      const group = source?.group
      row.group = group ?? { original: row }
      records.set(row.id, row)
      order = Math.max(order, entry.boardReroll?.order ?? 0)
      renderVersion(card, entry, activity)
      if (group) placeVersion(source, card, row.boardOrder)
      update(row.group)
      return card
    },
  }
}
