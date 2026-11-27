import '/apps/ui/ui.js'
import { blockWords, recheck, reportBlock, watchCloud } from './cloud-check.js'
import { fillCopy, t } from './copy.js'
import { payLink } from './credits.js'
import { isExampleUse } from './example-use.js'
import { copyReady } from './hub-session.js'
import { icon } from './icons.js'
import './draft-link.js'
import {
  localWarning,
  machineTold,
  memoryBadge,
  memoryTip,
  weakHere
} from './gpu-fit.js'

const PARTNER_DOCS = 'https://docs.comfy.org/tutorials/partner-nodes/pricing'

const WHERE = {
  cloud: {
    name: () => t('whereCloud', {}, 'Comfy Cloud'),
    short: () => t('whereCloudShort', {}, 'uses credits'),
    note: () => t('whereCloudNote', {}, 'Runs on Comfy’s cloud GPUs'),
    icon: 'cloud'
  },
  local: {
    name: () => t('whereLocal', {}, 'This computer'),
    short: () => t('whereLocalShort', {}, 'free'),
    note: () => t('whereLocalNote', {}, 'Runs on your own GPU'),
    icon: 'monitor'
  }
}

const partnerOf = (seg) => seg.dataset.partnerModel ?? ''

const usesCredits = (seg, where) => where === 'cloud' || !!partnerOf(seg)

function costRows(where, partner) {
  const rows = []
  if (where === 'cloud')
    rows.push(
      el(
        'p',
        {},
        el('b', {}, WHERE.cloud.name()),
        el(
          'span',
          {},
          t('whereCostCloud', {}, 'Uses credits for the GPU time of your run.')
        )
      )
    )
  if (partner)
    rows.push(
      el(
        'p',
        {},
        el('b', {}, partner),
        el(
          'span',
          {},
          t(
            'whereCostPartner',
            {},
            'Partner model. Uses credits per run.'
          )
        ),
        el(
          'a',
          { href: PARTNER_DOCS, target: '_blank', rel: 'noopener' },
          t('whereCostPartnerLink', {}, 'See pricing')
        )
      )
    )
  return rows
}

function cloudStop() {
  const go = document.getElementById('go')
  const line = el('p', { class: 'where-block' })
  line.hidden = true
  let shown
  const busy = () => !!go?.closest('.panel')?.classList.contains('busy')
  const show = (block) => {
    if (go && block && !busy()) {
      go.disabled = true
      go.dataset.cloudBlocked = '1'
    } else if (go?.dataset.cloudBlocked) {
      go.disabled = false
      delete go.dataset.cloudBlocked
    }
    if (block !== shown) {
      shown = block
      const link = block ? payLink(block, { className: 'where-pay' }) : null
      line.replaceChildren(...(link ? [link] : []))
      line.hidden = !link
    }
    if (block) reportBlock(block)
  }
  const stop = { line, block: null, show, follow }
  function follow(draw) {
    const holder = go?.closest('.panel')
    if (holder)
      new MutationObserver(draw).observe(holder, {
        attributes: true,
        attributeFilter: ['class']
      })
    const again = () => {
      shown = undefined
      draw()
    }
    watchCloud((next) => {
      stop.block = next
      again()
    })
    addEventListener('comfyappscopy', again)
  }
  return stop
}

function costTip(targets, canShow) {
  const cost = el('div', { class: 'where-cost', id: 'whereCost' })
  cost.hidden = true
  let timer = 0
  const show = (on) => {
    clearTimeout(timer)
    if (!on) timer = setTimeout(() => (cost.hidden = true), 150)
    else if (cost.childElementCount && canShow()) cost.hidden = false
  }
  for (const node of [...targets, cost]) {
    node.addEventListener('pointerenter', () => show(true))
    node.addEventListener('pointerleave', () => show(false))
  }
  return { cost, show }
}

let picking = false

const isTag = (node) => node?.localName?.startsWith('comfy-') ?? false

/** Whether a click on a Run on button is the person's choice: their own click, their pick in the Run on menu, which clicks the hidden button for them, or a design-system control's change, which only a person's pick sends. */
export const byUser = (e) =>
  e.isTrusted ||
  picking ||
  (e.type === 'change' && e instanceof CustomEvent && isTag(e.target))

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  node.append(...kids.filter((kid) => kid != null))
  return node
}

/** Puts a native select in the panel's select box, with its chevron. */
export function selectBox(select) {
  const parent = select.parentElement
  if (parent?.classList.contains('select')) return parent
  const box = document.createElement('span')
  box.className = 'select'
  parent?.insertBefore(box, select)
  box.append(select, icon('chevronDown', 16))
  return box
}

const nameOf = (button) =>
  (button.querySelector('b') ?? button).textContent.trim()

function optionText(button) {
  const name = nameOf(button)
  const note = button.textContent.trim().slice(name.length).trim()
  return button.disabled && note ? `${name} · ${note}` : name
}

/** Shows a group of choice buttons as a select. The buttons stay, hidden, and keep the page's logic: picking an option clicks its button, and the options follow the buttons' on and disabled states. */
export function selectFrom(group) {
  const select = document.createElement('select')
  select.id = group.dataset.select || `${group.id}Select`
  const buttons = () => [...group.querySelectorAll('button, comfy-button')]
  let drawn = null
  const sync = () => {
    const list = buttons()
    const now = list
      .map((b) => [optionText(b), b.disabled, b.classList.contains('on')])
      .join('|')
    if (now === drawn) return
    drawn = now
    select.replaceChildren(
      ...list.map((button, i) => {
        const option = new Option(optionText(button), String(i))
        option.disabled = button.disabled
        return option
      })
    )
    const on = list.findIndex((button) => button.classList.contains('on'))
    select.value = on < 0 ? '' : String(on)
    select.disabled = !list.length
  }
  select.addEventListener('change', () => {
    buttons()[Number(select.value)]?.click()
    drawn = null
    sync()
  })
  group.hidden = true
  group.before(selectBox(select))
  new MutationObserver(sync).observe(group, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'disabled']
  })
  sync()
  return select
}

function sectionOf(node, panel) {
  let section = node
  while (section.parentElement && section.parentElement !== panel)
    section = section.parentElement
  return section
}

const CHOSEN_KEY = `comfy-apps:where-chosen:${location.pathname}`

function readChosen() {
  try {
    return localStorage.getItem(CHOSEN_KEY) === '1'
  } catch {
    return false
  }
}

function saveChosen() {
  try {
    localStorage.setItem(CHOSEN_KEY, '1')
  } catch {
    return
  }
}

function buildList() {
  const select = document.getElementById('localBuild')
  if (!select) return null
  return [...select.options].map((option) => ({
    id: option.value,
    name: option.textContent.trim(),
    disabled: option.disabled
  }))
}

function pickBuild(id) {
  const select = document.getElementById('localBuild')
  if (!select) return
  select.value = id
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

function entry(value, name, { icon, note, disabled, title } = {}) {
  const option = el('option', { value }, name)
  if (icon) option.dataset.icon = icon
  if (note) option.dataset.description = note
  if (title) option.title = title
  option.disabled = !!disabled
  return option
}

const entryKey = (node) =>
  node.localName === 'hr'
    ? '-'
    : [node.value, node.textContent, node.dataset.icon, node.dataset.description, node.title, node.disabled].join('\u0001')

function whereRow(seg) {
  let chosen = readChosen()
  const stop = cloudStop()
  const label = el('span', { class: 'where-name' })
  const short = el('span', { class: 'where-short' })
  const lead = el('span', { class: 'where-icon' })
  const menu = el(
    'comfy-menu',
    { class: 'where-run', side: 'top', wide: '' },
    lead,
    label,
    short
  )
  const trigger = () => menu.shadowRoot?.querySelector('button') ?? null
  const { cost, show: showCost } = costTip([short], () => ready() && !menu.open)
  let refocusing = false
  menu.addEventListener('focusin', () => {
    if (!refocusing && trigger()?.matches(':focus-visible')) showCost(true)
  })
  for (const node of [menu, cost])
    node.addEventListener('focusout', (e) => {
      if (!menu.contains(e.relatedTarget) && !cost.contains(e.relatedTarget))
        showCost(false)
    })
  const choiceOf = (id) =>
    seg.querySelector(`[data-where="${id}"], :scope > option[value="${id}"]`)
  const placePicked = () =>
    isTag(seg) ? seg.value : seg.querySelector('[data-where].on')?.dataset.where
  const now = () =>
    (seg.dataset.runsOn || placePicked()) === 'local' ? 'local' : 'cloud'
  const ready = () =>
    chosen ||
    !!seg.dataset.runsOn ||
    (now() === 'local' &&
      seg.dataset.running === '1' &&
      !choiceOf('local')?.disabled)
  function pickWhere(where) {
    const choice = choiceOf(where)
    if (!isTag(seg)) return choice?.click()
    if (!choice || choice.disabled) return
    seg.value = where
    seg.dispatchEvent(new CustomEvent('change', { detail: [where] }))
  }
  function choose(where, build) {
    picking = true
    try {
      pickWhere(where)
    } finally {
      picking = false
    }
    if (build !== undefined) pickBuild(build)
    chosen = true
    saveChosen()
    draw()
    if (where === 'cloud') recheck({ soon: true })
  }
  function entries() {
    const builds = buildList()
    const local = choiceOf('local')
    const cloud = entry('cloud', WHERE.cloud.name(), {
      icon: 'cloud',
      note: stop.block ? blockWords(stop.block) : WHERE.cloud.note()
    })
    const warning = weakHere() ? localWarning() : ''
    const note = warning || WHERE.local.note()
    if (!builds?.length)
      return [
        cloud,
        entry('local', WHERE.local.name(), {
          icon: 'monitor',
          note,
          disabled: local?.disabled,
          title: local?.title
        })
      ]
    return [
      cloud,
      el('hr'),
      entry('local', WHERE.local.name(), { icon: 'monitor', note, disabled: true }),
      ...builds.map((build) =>
        entry(`local:${build.id}`, build.name, { disabled: local?.disabled || build.disabled, title: warning })
      )
    ]
  }
  let listed = ''
  function fill() {
    const items = entries()
    const key = items.map(entryKey).join('\u0002')
    if (key !== listed) {
      listed = key
      for (const old of menu.querySelectorAll(':scope > option, :scope > hr')) old.remove()
      menu.append(...items)
    }
    const where = now()
    const build = document.getElementById('localBuild')
    menu.value = !chosen
      ? ''
      : where === 'cloud'
        ? 'cloud'
        : build && buildList()?.length
          ? `local:${build.value}`
          : 'local'
  }
  menu.addEventListener('change', () => {
    const picked = menu.value ?? ''
    const at = picked.indexOf(':')
    if (at < 0) choose(picked === 'local' ? 'local' : 'cloud')
    else choose(picked.slice(0, at), picked.slice(at + 1))
  })
  menu.addEventListener('toggle', () => {
    if (menu.open) cost.hidden = true
  })
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || cost.hidden) return
    const inside = cost.contains(document.activeElement)
    cost.hidden = true
    if (!inside) return
    refocusing = true
    trigger()?.focus()
    refocusing = false
  })
  document.getElementById('go')?.addEventListener(
    'click',
    (e) => {
      if (ready()) return
      e.preventDefault()
      e.stopImmediatePropagation()
      cost.hidden = true
      menu.open = true
    },
    true
  )
  function draw() {
    fill()
    const where = now()
    menu.classList.toggle('unchosen', !ready())
    stop.show(ready() && where === 'cloud' ? stop.block : null)
    if (!ready()) {
      lead.replaceChildren()
      label.textContent = t('whereChoose', {}, 'Choose where to run')
      short.textContent = ''
      return
    }
    lead.replaceChildren(icon(WHERE[where].icon, 16))
    const build = where === 'local' ? document.getElementById('localBuild') : null
    const picked = build?.selectedOptions[0]
    const busy = build
      ? picked?.dataset.busy != null
      : where === 'local' && seg.dataset.busy != null
    label.textContent = build
      ? (picked?.textContent.trim() ?? WHERE.local.name())
      : busy
        ? `${WHERE.local.name()} · ${t('buildBusy', {}, 'busy')}`
        : WHERE[where].name()
    const credits = usesCredits(seg, where)
    if (where === 'local' && weakHere()) {
      const [title, ...body] = memoryTip()
      short.replaceChildren(memoryBadge())
      cost.replaceChildren(
        el('p', {}, el('b', {}, title), ...body.map((line) => el('span', {}, line)))
      )
      return
    }
    short.textContent =
      where === 'cloud' && stop.block
        ? `· ${blockWords(stop.block)}`
        : !credits && busy
          ? ''
          : `· ${credits ? WHERE.cloud.short() : WHERE.local.short()}`
    cost.replaceChildren(...costRows(where, partnerOf(seg)))
    if (!cost.childElementCount) cost.hidden = true
  }
  new MutationObserver(draw).observe(seg, {
    subtree: true,
    attributes: true,
    attributeFilter: [
      'class',
      'disabled',
      'title',
      'value',
      'data-running',
      'data-busy',
      'data-partner-model',
      'data-runs-on'
    ]
  })
  new MutationObserver(() => {
    const build = document.getElementById('localBuild')
    if (build && !build.dataset.whereWatched) {
      build.dataset.whereWatched = '1'
      build.addEventListener('change', draw)
    }
    draw()
  }).observe(seg.parentElement ?? seg, { childList: true, subtree: true })
  stop.follow(draw)
  void machineTold?.then(draw)
  draw()
  const row = el('div', { class: 'where' }, stop.line, menu, cost)
  queueMicrotask(() => {
    const button = trigger()
    if (button && 'ariaDescribedByElements' in button) button.ariaDescribedByElements = [cost]
  })
  return row
}

function fixedWhere() {
  const name = el('span', { class: 'where-name' })
  const short = el('span', { class: 'where-short' })
  const stop = cloudStop()
  const draw = () => {
    name.textContent = t('whereCloudOnly', {}, 'Runs on Comfy Cloud')
    short.textContent = `· ${stop.block ? blockWords(stop.block) : WHERE.cloud.short()}`
    cost.replaceChildren(...costRows('cloud', ''))
    stop.show(stop.block)
  }
  const { cost } = costTip([short], () => true)
  stop.follow(draw)
  draw()
  return el(
    'div',
    { class: 'where' },
    stop.line,
    el(
      'p',
      { class: 'where-fixed' },
      el('span', { class: 'where-icon' }, icon('cloud', 16)),
      name,
      short
    ),
    cost
  )
}

function mountDock(panel, seg) {
  const go = document.getElementById('go')
  if (!go) return
  const dock = el('div', { class: 'go-dock' })
  go.before(dock)
  const status = document.getElementById('status')
  if (seg) {
    const home = sectionOf(seg, panel)
    home.classList.add('where-home')
    for (const label of home.querySelectorAll(':scope > .label')) label.hidden = true
    seg.hidden = true
  }
  dock.append(...[status, seg ? whereRow(seg) : fixedWhere(), go].filter(Boolean))
}

function mountPanel(panel) {
  for (const group of panel.querySelectorAll('[data-select]'))
    selectFrom(group)
  for (const select of panel.querySelectorAll('select')) selectBox(select)
  const where = document.getElementById('where')
  mountDock(panel, where && panel.contains(where) ? where : null)
  new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes) {
        if (node instanceof HTMLSelectElement) selectBox(node)
        else if (node instanceof Element)
          for (const select of node.querySelectorAll('select'))
            selectBox(select)
      }
  }).observe(panel, { childList: true, subtree: true })
}

const PHONE = matchMedia('(max-width: 640px)')
const OPEN_LAYER = CSS.supports('selector(:popover-open)')
  ? 'dialog[open], comfy-dialog[open], :popover-open'
  : 'dialog[open], comfy-dialog[open]'

function mountPhoneInputs(panel) {
  const row = document.querySelector('.tab-row')
  const main = document.querySelector('.main')
  if (!row || !main) return
  panel.id ||= 'inputs-panel'
  const open = el(
    'button',
    {
      type: 'button',
      class: 'tab-edit inputs-open',
      'aria-controls': panel.id,
      'aria-expanded': 'false'
    },
    icon('panelLeftOpen', 16),
    el('span', { 'data-copy': 'inputsOpen' }, 'Inputs')
  )
  const close = el(
    'button',
    {
      type: 'button',
      class: 'how-open inputs-close',
      'aria-controls': panel.id,
      'aria-label': 'Close inputs',
      title: 'Close inputs',
      'data-copy-title': 'inputsClose'
    },
    icon('x', 18)
  )
  row.prepend(open)
  panel.before(close)
  const status = document.getElementById('status')
  const stageStatus = el('p', { class: 'status stage-status', role: 'status', hidden: '' })
  row.append(stageStatus)
  let ranFromPanel = false
  let runAsked = false
  const running = () => panel.classList.contains('busy')
  function showStatusOnStage() {
    const text = ranFromPanel ? (status?.textContent.trim() ?? '') : ''
    stageStatus.textContent = text
    stageStatus.classList.toggle('err', !!status?.classList.contains('err'))
    stageStatus.hidden = !text
  }
  if (status)
    new MutationObserver(showStatusOnStage).observe(status, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    })
  const shown = () => document.body.classList.contains('inputs-shown')
  function show(next, moveFocus = true) {
    document.body.classList.toggle('inputs-shown', next)
    open.setAttribute('aria-expanded', String(next))
    main.inert = next
    if (next) ranFromPanel = false
    showStatusOnStage()
    if (moveFocus) (next ? close : open).focus()
  }
  open.addEventListener('click', () => show(true))
  close.addEventListener('click', () => show(false))
  document.getElementById('go')?.addEventListener('click', () => {
    runAsked = shown() && !running()
  })
  new MutationObserver(() => {
    if (!runAsked || !running()) return
    runAsked = false
    ranFromPanel = true
    if (shown()) show(false)
    else showStatusOnStage()
  }).observe(panel, { attributes: true, attributeFilter: ['class'] })
  const popupOpen = () =>
    !!panel.querySelector('comfy-menu[open], .where-cost:not([hidden])') ||
    [...panel.querySelectorAll('comfy-select')].some((select) => select.shadowRoot?.querySelector('[aria-expanded="true"]')) ||
    !!document.querySelector(OPEN_LAYER)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && shown() && !popupOpen()) show(false)
  })
  document.getElementById('examples')?.addEventListener('click', (e) => {
    if (PHONE.matches && !shown() && isExampleUse(e.target)) show(true)
  })
  PHONE.addEventListener('change', () => {
    if (!PHONE.matches && shown()) show(false, false)
  })
  return () => {
    for (const button of [open, close]) fillCopy(button)
  }
}

const panel = document.querySelector('.panel')
const fillPhoneInputCopy = panel && mountPhoneInputs(panel)
await copyReady()
if (fillPhoneInputCopy) {
  fillPhoneInputCopy()
  addEventListener('comfyappscopy', fillPhoneInputCopy)
}
if (panel) mountPanel(panel)
