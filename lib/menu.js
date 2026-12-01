let made = 0

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  node.append(...kids.filter((kid) => kid != null))
  return node
}

function itemOf(entry) {
  if ('separator' in entry) return el('hr', { class: 'ds-menu-separator' })
  const item = el(
    'button',
    {
      type: 'button',
      role: 'menuitemradio',
      class: 'ds-menu-item',
      tabindex: '-1',
      'data-value': entry.value
    },
    entry.icon ? el('i', { class: 'ds-menu-icon', 'data-icon': entry.icon, 'aria-hidden': 'true' }) : null,
    el(
      'span',
      { class: 'ds-menu-text' },
      el('span', { class: 'ds-menu-label' }, entry.label),
      entry.description ? el('span', { class: 'ds-menu-note' }, entry.description) : null
    ),
    el('i', { class: 'ds-menu-check', 'aria-hidden': 'true' })
  )
  if (entry.title) item.title = entry.title
  if (entry.disabled) item.setAttribute('aria-disabled', 'true')
  return item
}

/** A design-system menu on native elements: a `.ds-button` with `variant` and `size` that opens a `[popover]` list of radio items, placed above or below it by CSS anchor positioning. A `wide` menu fills its column and its list is as wide as the button; `label` names an icon-only button. The returned element takes `value`, `open`, `disabled` and `entries` (`{ value, label, description, icon, title, disabled }` or `{ separator: true }`), and sends `change` when a person picks an item and `toggle` when the list opens or closes. */
export function nativeMenu({ class: className = '', side = 'bottom', variant = null, size = 'lg', wide = false, label = null } = {}, ...kids) {
  const id = `ds-menu-${++made}`
  const button = el(
    'button',
    {
      type: 'button',
      class: 'ds-button',
      ...(variant ? { 'data-variant': variant } : {}),
      'data-size': size,
      ...(wide ? { 'data-wide': '' } : {}),
      id: `${id}-button`,
      popovertarget: id,
      'aria-haspopup': 'menu',
      ...(label ? { 'aria-label': label } : {})
    },
    ...kids,
    el('i', { class: 'ds-menu-chevron', 'data-side': side, 'aria-hidden': 'true' })
  )
  const list = el('div', {
    id,
    popover: 'auto',
    role: 'menu',
    class: 'ds-menu',
    'data-side': side,
    ...(wide ? { 'data-wide': '' } : {}),
    tabindex: '-1',
    'aria-labelledby': button.id
  })
  const root = el('div', { class: className }, button, list)
  let value = ''
  let shown = false
  let focusOnOpen = null

  const items = () => [...list.querySelectorAll('[role="menuitemradio"]')]
  const live = () => items().filter((item) => item.getAttribute('aria-disabled') !== 'true')
  const mark = () => {
    for (const item of items()) item.setAttribute('aria-checked', String(item.dataset.value === value))
  }
  const show = () => {
    if (!shown) list.showPopover({ source: button })
  }
  const hide = () => {
    if (shown) list.hidePopover()
  }
  const step = (by) => {
    const order = live()
    const at = order.indexOf(document.activeElement)
    const next = at < 0 ? (by > 0 ? order[0] : order.at(-1)) : order[Math.min(Math.max(at + by, 0), order.length - 1)]
    next?.focus()
  }

  button.addEventListener('click', (e) => {
    focusOnOpen = e.detail === 0 ? 'picked' : null
  })
  button.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    focusOnOpen = e.key === 'ArrowDown' ? 'first' : 'last'
    show()
  })
  list.addEventListener('beforetoggle', (e) => {
    shown = e.newState === 'open'
  })
  list.addEventListener('toggle', (e) => {
    if (e.newState === 'open') {
      const order = live()
      const target =
        focusOnOpen === 'first'
          ? order[0]
          : focusOnOpen === 'last'
            ? order.at(-1)
            : focusOnOpen === 'picked'
              ? (order.find((item) => item.dataset.value === value) ?? order[0])
              : null
      ;(target ?? list).focus()
    }
    focusOnOpen = null
    root.dispatchEvent(new Event('toggle'))
  })
  list.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') step(1)
    else if (e.key === 'ArrowUp') step(-1)
    else if (e.key === 'Home') live()[0]?.focus()
    else if (e.key === 'End') live().at(-1)?.focus()
    else if (e.key === 'Escape') {
      hide()
      button.focus()
    } else if (e.key === 'Tab') {
      hide()
      return
    } else return
    e.preventDefault()
    e.stopPropagation()
  })
  list.addEventListener('pointermove', (e) => {
    const item = e.target instanceof Element ? e.target.closest('[role="menuitemradio"]') : null
    const target = item && item.getAttribute('aria-disabled') !== 'true' ? item : list
    if (document.activeElement !== target) target.focus()
  })
  list.addEventListener('pointerleave', () => {
    if (shown && document.activeElement !== list) list.focus()
  })
  list.addEventListener('click', (e) => {
    const item = e.target instanceof Element ? e.target.closest('[role="menuitemradio"]') : null
    if (!item || item.getAttribute('aria-disabled') === 'true') return
    value = item.dataset.value ?? ''
    mark()
    hide()
    button.focus()
    root.dispatchEvent(new CustomEvent('change', { detail: [value] }))
  })

  Object.defineProperties(root, {
    value: {
      get: () => value,
      set: (next) => {
        value = next ?? ''
        mark()
      }
    },
    open: {
      get: () => shown,
      set: (next) => (next ? show() : hide())
    },
    disabled: {
      get: () => button.disabled,
      set: (next) => {
        button.disabled = !!next
        if (next) hide()
      }
    },
    entries: {
      set: (next) => {
        list.replaceChildren(...next.map(itemOf))
        mark()
      }
    }
  })
  return root
}
