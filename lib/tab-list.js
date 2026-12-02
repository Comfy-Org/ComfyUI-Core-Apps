let made = 0

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) if (value != null) node.setAttribute(key, value)
  node.append(...kids)
  return node
}

/**
 * Design-system tabs, one per option (`{ value, label, id, copy, panel }`: `copy` is the site copy key of the label,
 * `panel` the element the tab shows): `<button role="tab">`s in a `role="tablist"` styled by `/apps/ui/controls.css`,
 * with the ARIA tabs keys: Left and Right move to the next tab and pick it, Home and End to the first and last. The
 * returned element takes `value` and sends `change` when a person picks another tab.
 */
export function tabList({ value = '', options = [], class: className = null } = {}) {
  const id = `ds-tabs-${++made}`
  const root = el('div', { role: 'tablist', class: className ? `ds-tabs ${className}` : 'ds-tabs', 'aria-orientation': 'horizontal' })
  let current = value
  const tabs = options.map((option, at) => {
    const tab = el(
      'button',
      { type: 'button', role: 'tab', class: 'ds-tab', id: option.id ?? `${id}-${at}`, 'data-value': option.value, 'data-copy': option.copy },
      option.label
    )
    if (option.panel) {
      option.panel.id ||= `${id}-panel-${at}`
      tab.setAttribute('aria-controls', option.panel.id)
      option.panel.setAttribute('role', 'tabpanel')
      option.panel.setAttribute('aria-labelledby', tab.id)
    }
    return tab
  })
  const live = () => tabs.filter((tab) => !tab.disabled)
  const mark = () => {
    const picked = tabs.find((tab) => tab.dataset.value === current) ?? live()[0]
    for (const tab of tabs) {
      tab.setAttribute('aria-selected', String(tab.dataset.value === current))
      tab.tabIndex = tab === picked ? 0 : -1
    }
  }
  const pick = (tab) => {
    if (tab.disabled || tab.dataset.value === current) return
    current = tab.dataset.value
    mark()
    root.dispatchEvent(new Event('change'))
  }
  const tabOf = (target) => (target instanceof Element ? target.closest('[role="tab"]') : null)

  root.addEventListener('mousedown', (e) => {
    const tab = tabOf(e.target)
    if (tab && e.button === 0 && !e.ctrlKey) pick(tab)
  })
  root.addEventListener('click', (e) => {
    const tab = tabOf(e.target)
    if (tab && e.detail === 0) pick(tab)
  })
  root.addEventListener('keydown', (e) => {
    const order = live()
    const at = order.indexOf(document.activeElement)
    if (at < 0 || e.altKey || e.ctrlKey || e.metaKey) return
    const next =
      e.key === 'ArrowRight'
        ? order[(at + 1) % order.length]
        : e.key === 'ArrowLeft'
          ? order[(at - 1 + order.length) % order.length]
          : e.key === 'Home'
            ? order[0]
            : e.key === 'End'
              ? order.at(-1)
              : null
    if (!next) return
    e.preventDefault()
    next.focus()
    pick(next)
  })

  root.append(...tabs)
  Object.defineProperty(root, 'value', {
    get: () => current,
    set: (next) => {
      current = next ?? ''
      mark()
    }
  })
  mark()
  return root
}
