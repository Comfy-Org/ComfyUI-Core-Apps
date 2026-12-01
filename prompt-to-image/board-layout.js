export function mountBoardLayout(panel, grid, signal) {
  function sizeColumns() {
    const items = Array.from(grid.children).filter((item) => !item.hidden)
    const tiles = items.filter((item) => item.matches('.board-card, .regeneration-group')).length
    grid.style.setProperty('--tile-count', Math.max(tiles, 1))
    grid.classList.toggle('single-image', items.length === 1)
    panel.querySelector('#empty-board').hidden = items.length !== 0
  }
  const children = new MutationObserver((changes) => {
    if (changes.some(({ target, type }) => target === grid ||
      (type === 'attributes' && target.parentElement === grid))) sizeColumns()
  })
  children.observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })

  // A short Board may need to retain the space already visible below the clicked image.
  let trailingSpace = 0
  function setSpace(pixels) {
    trailingSpace = pixels
    grid.style.paddingBottom = pixels ? pixels + 'px' : ''
  }
  function trimSpace() {
    if (!trailingSpace || !panel.clientHeight) return
    if (panel.scrollTop === 0) {
      setSpace(0)
      return
    }
    const available = Math.floor(grid.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom)
    if (available > 0) setSpace(Math.max(0, trailingSpace - available))
  }
  panel.addEventListener('scroll', trimSpace, { signal })
  const resize = new ResizeObserver(trimSpace)
  resize.observe(grid)
  resize.observe(panel)
  signal.addEventListener('abort', () => {
    children.disconnect()
    resize.disconnect()
  }, { once: true })

  return function anchor(card) {
    if (panel.hidden || !card) return
    const viewport = panel.getBoundingClientRect()
    const before = card.getBoundingClientRect()
    if (before.bottom <= viewport.top || before.top >= viewport.bottom) return
    return () => {
      const shift = card.getBoundingClientRect().top - before.top
      if (!shift) return
      const top = panel.scrollTop + shift
      const missing = Math.ceil(panel.getBoundingClientRect().bottom + shift - grid.getBoundingClientRect().bottom)
      if (missing > 0) setSpace(trailingSpace + missing)
      panel.scrollTop = top
    }
  }
}
