import { t } from './copy.js'

let made = 0

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) if (value != null) node.setAttribute(key, value)
  node.append(...kids.filter((kid) => kid != null))
  return node
}

/**
 * Opens a design-system window titled `heading` with `kids` in its body, at the end of the page's `<body>`: a
 * `<dialog>` opened with `showModal()` and styled by `/apps/ui/controls.css`. The browser keeps focus in it, closes it
 * on Escape or a click outside and puts focus back where it was. The window leaves the page once closed. `size` is the
 * design-system window size, `sm`, `md` or `lg`. Returns the window and `close`.
 */
export function openDialog({ heading = null, class: className = null, size = null } = {}, ...kids) {
  const id = `ds-dialog-${++made}`
  const shut = el(
    'button',
    {
      type: 'button',
      class: 'ds-button ds-dialog-close',
      'data-variant': 'muted-textonly',
      'data-size': 'icon',
      'aria-label': t('howClose', {}, 'Close'),
      autofocus: ''
    },
    el('i', { class: 'ds-dialog-close-icon', 'aria-hidden': 'true' })
  )
  const node = el(
    'dialog',
    {
      class: className ? `ds-dialog ${className}` : 'ds-dialog',
      'data-size': size,
      'aria-labelledby': heading ? `${id}-title` : null,
      closedby: 'any'
    },
    el('div', { class: 'ds-dialog-header' }, heading ? el('h2', { class: 'ds-dialog-title', id: `${id}-title` }, heading) : null, shut),
    el('div', { class: 'ds-dialog-body' }, ...kids)
  )
  shut.addEventListener('click', () => node.close())
  node.addEventListener('close', () => node.remove(), { once: true })
  document.body.append(node)
  node.showModal()
  return { node, close: () => node.close() }
}
