import { fillCopy } from './copy.js'
import { tabList } from './tab-list.js'

const row = document.querySelector('.tab-row')

const HELP =
  '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'

const INFO =
  '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'
const PENCIL =
  '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>'

const svg = (size, paths) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

/** Shows one tab of the page: Create (`history`) or Examples, and marks it picked in the tabs. */
export function showTab(tab) {
  const tabs = document.querySelector('.tab-row > [role="tablist"]')
  if (tabs) tabs.value = tab
  for (const id of ['history', 'examples']) {
    const view = document.getElementById(id)
    if (view) view.hidden = tab !== id
  }
}

function mountTabs(row) {
  row.innerHTML = `<button class="how-open" id="how-open" type="button" title="How it works" aria-label="How it works" aria-expanded="false" aria-controls="how-sheet">${svg(18, HELP)}</button><div class="tab-actions"><button class="tab-edit" id="tab-edit" type="button" title="Go back to editing your input" data-copy="tabEdit" data-copy-title="tabEditTitle" hidden>${svg(15, PENCIL)}Edit</button><button class="tab-edit" id="asset-details" type="button" title="Open the details of this result" data-copy="assetDetails" data-copy-title="assetDetailsTitle" hidden>${svg(15, INFO)}Asset details</button></div>`
  const tabs = tabList({
    value: 'history',
    options: [
      { value: 'history', label: 'Create', copy: 'tabCreate', panel: document.getElementById('history') },
      { value: 'examples', label: 'Examples', copy: 'examples', panel: document.getElementById('examples') }
    ]
  })
  row.prepend(tabs)
  tabs.addEventListener('change', () => showTab(tabs.value))
}

if (row && !row.children.length) {
  mountTabs(row)
  fillCopy(row)
  addEventListener('comfyappscopy', () => fillCopy(row))
}
