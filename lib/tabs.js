import { fillCopy } from './copy.js'

const SPARKLES =
  '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>'
const HELP =
  '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'

const INFO =
  '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'
const PENCIL =
  '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>'

const svg = (size, paths) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

/** Shows one tab of the page: Create (`history`) or Examples, and marks its button. */
export function showTab(tab) {
  for (const button of document.querySelectorAll('.tabs [data-tab]'))
    button.classList.toggle('on', button.dataset.tab === tab)
  for (const id of ['history', 'examples']) {
    const view = document.getElementById(id)
    if (view) view.hidden = tab !== id
  }
}

function mountTabs(row) {
  row.innerHTML = `<div class="tabs"><button class="on" type="button" data-tab="history" data-copy="tabCreate">${svg(15, SPARKLES)}Create</button><button type="button" data-tab="examples" data-copy="examples">Examples</button></div><button class="how-open" id="how-open" type="button" title="How it works" aria-label="How it works" aria-expanded="false" aria-controls="how-sheet">${svg(18, HELP)}</button><div class="tab-actions"><button class="tab-edit" id="tab-edit" type="button" title="Go back to editing your input" data-copy="tabEdit" data-copy-title="tabEditTitle" hidden>${svg(15, PENCIL)}Edit</button><button class="tab-edit" id="asset-details" type="button" title="Open the details of this result" data-copy="assetDetails" data-copy-title="assetDetailsTitle" hidden>${svg(15, INFO)}Asset details</button></div>`
  row.querySelector('.tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('button')?.dataset.tab
    if (tab) showTab(tab)
  })
}

const row = document.querySelector('.tab-row')
if (row && !row.children.length) {
  mountTabs(row)
  fillCopy(row)
  addEventListener('comfyappscopy', () => fillCopy(row))
}
