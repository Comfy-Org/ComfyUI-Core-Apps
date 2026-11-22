import { fillCopy, t } from './copy.js'
import { isExampleUse } from './example-use.js'
import { copyReady } from './hub-session.js'
import { icon } from './icons.js'
import './draft-link.js'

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

/** Whether a click on a Run on button is the person's choice: their own click, or their pick in the Run on menu, which clicks the hidden button for them. */
export const byUser = (e) => e.isTrusted || picking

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
  const buttons = () => [...group.querySelectorAll('button')]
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

function menuItem(lead, name, note, checked, onPick, extra = '') {
  const item = el(
    'button',
    {
      type: 'button',
      role: 'menuitemradio',
      'aria-checked': String(checked),
      class: extra
    },
    lead ?? el('span', {}),
    el('b', {}, name),
    el('span', { class: 'where-check' }, icon('check', 16)),
    note ? el('small', {}, note) : null
  )
  item.addEventListener('click', onPick)
  return item
}

function whereRow(seg) {
  let chosen = readChosen()
  const label = el('span', { class: 'where-name' })
  const short = el('span', { class: 'where-short' })
  const lead = el('span', { class: 'where-icon' })
  const trigger = el(
    'button',
    {
      type: 'button',
      class: 'where-pick',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false'
    },
    lead,
    label,
    short,
    el('span', { class: 'where-chevron' }, icon('chevronUp', 16))
  )
  const menu = el('div', {
    class: 'where-menu',
    role: 'menu',
    'aria-label': t('whereRunOn', {}, 'Run on')
  })
  menu.hidden = true
  const { cost, show: showCost } = costTip([short], () => ready() && menu.hidden)
  trigger.setAttribute('aria-describedby', cost.id)
  let refocusing = false
  trigger.addEventListener('focus', () => {
    if (!refocusing && trigger.matches(':focus-visible')) showCost(true)
  })
  for (const node of [trigger, cost])
    node.addEventListener('focusout', (e) => {
      if (!trigger.contains(e.relatedTarget) && !cost.contains(e.relatedTarget))
        showCost(false)
    })
  const choiceOf = (id) => seg.querySelector(`[data-where="${id}"]`)
  const now = () =>
    seg.querySelector('button.on')?.dataset.where === 'local'
      ? 'local'
      : 'cloud'
  const ready = () =>
    chosen ||
    (now() === 'local' &&
      seg.dataset.running === '1' &&
      !choiceOf('local')?.disabled)
  function choose(where, build) {
    picking = true
    try {
      choiceOf(where)?.click()
    } finally {
      picking = false
    }
    if (build !== undefined) pickBuild(build)
    chosen = true
    saveChosen()
    toggle(false)
    draw()
  }
  function fill() {
    const where = now()
    const builds = buildList()
    const localOff = choiceOf('local')?.disabled
    const items = [
      menuItem(
        el('span', { class: 'where-icon' }, icon('cloud', 16)),
        WHERE.cloud.name(),
        WHERE.cloud.note(),
        ready() && where === 'cloud',
        () => choose('cloud')
      )
    ]
    if (builds?.length) {
      const head = menuItem(
        el('span', { class: 'where-icon' }, icon('monitor', 16)),
        WHERE.local.name(),
        WHERE.local.note(),
        false,
        () => {},
        'where-group'
      )
      head.disabled = true
      items.push(el('div', { class: 'where-sep' }), head)
      const current = document.getElementById('localBuild')?.value
      for (const build of builds) {
        const item = menuItem(
          null,
          build.name,
          null,
          ready() && where === 'local' && build.id === current,
          () => choose('local', build.id),
          'where-build'
        )
        item.disabled = !!localOff || build.disabled
        items.push(item)
      }
    } else {
      const item = menuItem(
        el('span', { class: 'where-icon' }, icon('monitor', 16)),
        WHERE.local.name(),
        WHERE.local.note(),
        ready() && where === 'local',
        () => choose('local')
      )
      item.disabled = !!localOff
      item.title = choiceOf('local')?.title ?? ''
      items.push(item)
    }
    menu.replaceChildren(...items)
  }
  function refill() {
    if (menu.hidden) return
    const at = [...menu.children].indexOf(document.activeElement)
    fill()
    if (at >= 0) menu.children[at]?.focus()
  }
  function fit() {
    const room = trigger.getBoundingClientRect().top - 16
    menu.style.maxHeight = `${Math.max(160, Math.min(420, room))}px`
  }
  function toggle(on = menu.hidden) {
    if (on) {
      cost.hidden = true
      fill()
      menu.hidden = false
      fit()
      menu
        .querySelector('[aria-checked="true"], button:not(:disabled)')
        ?.focus()
    } else menu.hidden = true
    trigger.setAttribute('aria-expanded', String(on))
  }
  trigger.addEventListener('click', () => toggle())
  addEventListener('resize', () => {
    if (!menu.hidden) fit()
  })
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || (menu.hidden && cost.hidden)) return
    const inside = [trigger, menu, cost].some((node) =>
      node.contains(document.activeElement)
    )
    cost.hidden = true
    toggle(false)
    if (!inside) return
    refocusing = true
    trigger.focus()
    refocusing = false
  })
  addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !trigger.contains(e.target))
      toggle(false)
  })
  document.getElementById('go')?.addEventListener(
    'click',
    (e) => {
      if (ready()) return
      e.preventDefault()
      e.stopImmediatePropagation()
      toggle(true)
    },
    true
  )
  function draw() {
    const where = now()
    trigger.classList.toggle('unchosen', !ready())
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
    short.textContent =
      !credits && busy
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
      'data-running',
      'data-busy',
      'data-partner-model'
    ]
  })
  new MutationObserver(() => {
    const build = document.getElementById('localBuild')
    if (build && !build.dataset.whereWatched) {
      build.dataset.whereWatched = '1'
      build.addEventListener('change', draw)
    }
    draw()
    refill()
  }).observe(seg.parentElement ?? seg, { childList: true, subtree: true })
  addEventListener('comfyappscopy', () => {
    menu.setAttribute('aria-label', t('whereRunOn', {}, 'Run on'))
    draw()
  })
  draw()
  return el('div', { class: 'where' }, menu, trigger, cost)
}

function fixedWhere() {
  const name = el('span', { class: 'where-name' })
  const short = el('span', { class: 'where-short' })
  const draw = () => {
    name.textContent = t('whereCloudOnly', {}, 'Runs on Comfy Cloud')
    short.textContent = `· ${WHERE.cloud.short()}`
    cost.replaceChildren(...costRows('cloud', ''))
  }
  const { cost } = costTip([short], () => true)
  addEventListener('comfyappscopy', draw)
  draw()
  return el(
    'div',
    { class: 'where' },
    el(
      'p',
      { class: 'where-pick where-fixed' },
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
  ? 'dialog[open], :popover-open'
  : 'dialog[open]'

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
    !!panel.querySelector('.where-menu:not([hidden]), .where-cost:not([hidden])') ||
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
