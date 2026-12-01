/** Shows each `<option data-logo>`'s picture before its name in a `select.ds-select`, in the open list and on the closed dropdown, as the design-system dropdown does for a model's maker. Call it once the options are in the select, and again after they are replaced. */
export function showLogos(select) {
  for (const option of select.querySelectorAll('option[data-logo]')) {
    const logo = option.dataset.logo
    const box = option.querySelector(':scope > .ds-select-logo')
    if (box?.firstElementChild?.getAttribute('src') === logo) continue
    const image = document.createElement('img')
    image.src = logo
    image.alt = ''
    const next = document.createElement('span')
    next.className = 'ds-select-logo'
    next.setAttribute('aria-hidden', 'true')
    next.append(image)
    if (box) box.replaceWith(next)
    else option.prepend(next)
  }
  select.querySelector(':scope > button')?.remove()
  const button = document.createElement('button')
  button.append(document.createElement('selectedcontent'))
  select.prepend(button)
  return select
}
