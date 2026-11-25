import { cloudFetch } from './cloud-client.js'
import { t } from './copy.js'
import { inDesktop, onAuthChange, webAuth } from './hub-session.js'
import { track } from './track.js'

const BLOCKS = {
  subscription_inactive: 'plan',
  payment_past_due: 'plan',
  free_tier_exhausted: 'plan',
  no_funds: 'credits',
  workspace_cap_exceeded: 'limit',
  project_cap_exceeded: 'limit',
  user_cap_exceeded: 'limit',
  manual_block: 'blocked'
}

/** What stops a run on Comfy Cloud, read from its `GET /api/billing/capabilities` answer `body`: 'plan', 'credits', 'limit' for a spending limit, or 'blocked'. Null when Cloud lets the account run, and when it says no without a reason this page knows, since Cloud's answer to the run itself then decides. */
export function blockOf(body) {
  if (body?.capabilities?.can_run_workflows !== false) return null
  const why = body?.denied_reasons?.can_run_workflows
  return typeof why === 'string' && Object.hasOwn(BLOCKS, why)
    ? BLOCKS[why]
    : null
}

const WORDS = {
  plan: () => t('cloudNeedsPlan', {}, 'Needs a plan'),
  credits: () => t('cloudOutOfCredits', {}, 'Out of credits'),
  limit: () => t('cloudSpendLimit', {}, 'Spending limit reached'),
  blocked: () => t('cloudCantRun', {}, "Can't run on this account")
}

/** The few words the Comfy Cloud choice shows for `block`, or '' for none. */
export const blockWords = (block) =>
  Object.hasOwn(WORDS, block ?? '') ? WORDS[block]() : ''

const WAIT_MS = 5000
const QUIET_MS = 2000
const LEAST_FRESH_MS = 5000
const MOST_FRESH_MS = 60 * 60 * 1000
const FALLBACK_FRESH_MS = 60_000

const freshFor = (expiresAt) => {
  const left = Date.parse(expiresAt) - Date.now()
  return left >= LEAST_FRESH_MS
    ? Math.min(left, MOST_FRESH_MS)
    : FALLBACK_FRESH_MS
}

async function ask(signal) {
  if (globalThis.comfyDesktopApps && !inDesktop()) return { block: null }
  const auth = await webAuth()
  if (auth.kind === 'none' || !auth.cloud) return { block: null }
  const res = await cloudFetch(auth, '/billing/capabilities', { signal })
  if (!res.ok) return { block: null }
  const body = await res.json()
  return {
    block: blockOf(body),
    scope: JSON.stringify(auth.scope ?? null),
    fresh: freshFor(body?.expires_at)
  }
}

function capped(work, late, onLate = () => {}) {
  let timer
  return Promise.race([
    work,
    new Promise((resolve) => {
      timer = setTimeout(() => {
        onLate()
        resolve(late)
      }, WAIT_MS)
    })
  ]).finally(() => clearTimeout(timer))
}

const within = (controller) =>
  capped(
    ask(controller.signal).catch(() => ({ block: null })),
    { block: null },
    () => controller.abort()
  )

const listeners = new Set()
let now = { block: null, scope: null }
let round = 0
let newest
let askedAt = -Infinity
let watching = false
let expiry

function expireAfter(ms) {
  clearTimeout(expiry)
  expiry =
    ms === undefined
      ? undefined
      : setTimeout(() => {
          if (document.visibilityState === 'visible') recheck()
        }, ms)
}

function tell(next) {
  const scope = next.block ? (next.scope ?? null) : null
  if (next.block === now.block && scope === now.scope) return
  now = { block: next.block, scope }
  for (const listener of listeners) listener(now.block)
}

/** Asks Comfy Cloud again whether the account signed in now can run, keeping the last answer until the new one comes. With `soon`, it skips the ask when one started in the last 2 seconds. No answer within 5 seconds counts as nothing stopping the run. A refusal holds until the answer's `expires_at` (at least 5 seconds and at most an hour away, else a minute), then the page asks again if it is in view. */
export function recheck({ soon = false } = {}) {
  if (soon && Date.now() - askedAt < QUIET_MS) return
  void askNow()
}

function askNow() {
  askedAt = Date.now()
  const mine = ++round
  const controller = new AbortController()
  newest = within(controller).then((next) => {
    if (mine !== round) return newest
    tell(next)
    expireAfter(next.block ? next.fresh : undefined)
    return next.block
  })
  return newest
}

/** What stops a new run on Comfy Cloud (see `blockOf`), for the moment before it uploads or sends anything. Null at once when the last answer let the account run or none came yet. After a "can't run", Cloud is asked once more, since the person may have just bought a plan or credits, and the newest answer counts, even from an ask that started after this one; no answer within 5 seconds counts as nothing stopping the run. */
export async function blockBeforeRun() {
  return now.block ? capped(askNow(), null) : null
}

function watch() {
  if (watching) return
  watching = true
  window.addEventListener('focus', () => recheck({ soon: true }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') recheck({ soon: true })
  })
  window.addEventListener('comfycloudrefused', () => recheck())
  onAuthChange(() => {
    tell({ block: null })
    recheck()
  })
  recheck()
}

/** Calls `listener` with what stops a run on Comfy Cloud now (see `blockOf`) each time that or the workspace it is for changes. Cloud is asked at once, and again when the page comes back into view, Comfy Desktop's sign-in or workspace changes, or Cloud refuses a run. Returns a function that stops calling it. */
export function watchCloud(listener) {
  listeners.add(listener)
  watch()
  if (now.block) listener(now.block)
  return () => listeners.delete(listener)
}

const reported = new Set()

/** Reports once per page load that the person was shown Comfy Cloud refusing to run for `block`. */
export function reportBlock(block) {
  if (!Object.hasOwn(WORDS, block ?? '') || reported.has(block)) return
  reported.add(block)
  track('cloud_blocked', { reason: block })
}
