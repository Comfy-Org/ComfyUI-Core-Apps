import { cloudFetch } from './cloud-client.js'
import { t } from './copy.js'
import * as hub from './hub-session.js'

const PLAN_TYPES = [
  'FREE_TIER_EXHAUSTED',
  'CLOUD_SUBSCRIPTION_REQUIRED',
  'PARTNER_NODE_PAYMENT_REQUIRED',
  'MODEL_PAYMENT_REQUIRED'
]
const REASONS = {
  no_funds: 'credits',
  subscription_inactive: 'plan',
  manual_block: 'blocked',
  workspace_cap_exceeded: 'limit',
  project_cap_exceeded: 'limit',
  user_cap_exceeded: 'limit'
}

/** Why Comfy Cloud's 402 answer `body` refused the run: 'credits', 'plan', 'limit' for a spending limit, 'blocked', or 'unknown' when the answer does not say which purchase would help. Only 'credits' and 'plan' are fixed by buying something. */
export function refusalOf(body) {
  const e = body?.error ?? {}
  if (e.reason) return REASONS[e.reason] ?? 'blocked'
  if (PLAN_TYPES.includes(e.type)) return 'plan'
  const said = String(e.message ?? '')
  if (/^insufficient credits/i.test(said)) return 'credits'
  if (/^subscription required/i.test(said)) return 'plan'
  return 'unknown'
}

const SAYS = {
  credits: () => t('outOfCredits', {}, 'Your Comfy account is out of credits.'),
  plan: () =>
    t('needsPlan', {}, 'Your Comfy account needs a plan to run on Comfy Cloud.'),
  unknown: () =>
    t('outOfCredits', {}, 'Your Comfy account is out of credits.'),
  limit: () =>
    t('spendLimit', {}, "You've reached a spending limit on this workspace."),
  blocked: () =>
    t('accountBlocked', {}, "Comfy Cloud can't run this on your account.")
}

const WAIT_MS = 3000

function within(work) {
  let timer
  return Promise.race([
    work.catch(() => null),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), WAIT_MS)
    })
  ]).finally(() => clearTimeout(timer))
}

/** The error for Comfy Cloud's 402 answer `res`, with `pay` naming what the account can buy ('credits' or 'plan') to let the run go. A body that is unreadable or does not arrive within 3 seconds says out of credits and offers nothing to buy. Fires `comfycloudrefused` on the window, so the page asks Cloud again whether the account can run. */
export async function refusal(res) {
  globalThis.window?.dispatchEvent(new Event('comfycloudrefused'))
  const body = await within(res.json())
  if (!body) return new Error(SAYS.credits())
  return refusalFor(refusalOf(body))
}

/** The error for a run Comfy Cloud refuses for `why` (see `refusalOf`), with `pay` set when buying credits or a plan lets the run go. */
export function refusalFor(why) {
  const err = new Error((SAYS[why] ?? SAYS.unknown)())
  return why === 'credits' || why === 'plan'
    ? Object.assign(err, { pay: why })
    : err
}

const MAY_BUY = { credits: 'can_top_up', plan: 'can_subscribe_self_serve' }
const ASK = {
  not_workspace_owner: 'owner',
  not_original_owner: 'creator',
  creator_only_provisioning: 'creator'
}
const asking = new Map()

async function whoToAsk(pay, url) {
  const auth = await hub.webAuth()
  if (auth.kind === 'none') return null
  const key = [pay, url, auth.headers.Authorization].join(' ')
  if (!asking.has(key)) {
    const ask = within(
      cloudFetch(auth, '/billing/capabilities').then(async (res) => {
        if (!res.ok) return null
        const body = await res.json()
        const field = MAY_BUY[pay]
        if (body?.capabilities?.[field] !== false) return null
        return ASK[body?.denied_reasons?.[field]] ?? null
      })
    ).finally(() => asking.delete(key))
    asking.set(key, ask)
  }
  return asking.get(key)
}

/** A link to where the account adds what `pay` names, shown once the billing page of the workspace signed in now is known, and hidden while the browser still holds a hub-session.js from before `billingUrl`. A person Comfy Cloud says cannot buy it because they are not the owner (or, for a plan, not the person who created the workspace) gets a line asking that person instead. Null when `pay` is neither 'credits' nor 'plan'. Comfy Desktop opens the link in the browser. */
export function payLink(pay, { className = 'pay' } = {}) {
  if (pay !== 'credits' && pay !== 'plan') return null
  const link = document.createElement('a')
  link.className = className
  link.target = '_blank'
  link.rel = 'noopener'
  link.dataset.track = pay === 'credits' ? 'add-credits' : 'see-plans'
  link.textContent =
    pay === 'credits'
      ? t('addCredits', {}, 'Add credits')
      : t('seePlans', {}, 'See plans')
  link.hidden = true
  const ask =
    typeof hub.billingUrl === 'function'
      ? hub.billingUrl(pay === 'plan' ? 'plans' : '')
      : Promise.resolve(null)
  ask
    .then(async (url) => {
      if (!url) return
      const who = await whoToAsk(pay, url).catch(() => null)
      if (who) {
        link.className = 'pay-note'
        delete link.dataset.track
        link.textContent =
          who === 'creator'
            ? pay === 'credits'
              ? t(
                  'askCreatorCredits',
                  {},
                  'Ask the person who created this workspace to add credits.'
                )
              : t(
                  'askCreatorPlan',
                  {},
                  'Ask the person who created this workspace about a plan.'
                )
            : pay === 'credits'
              ? t('askOwnerCredits', {}, 'Ask your workspace owner to add credits.')
              : t('askOwnerPlan', {}, 'Ask your workspace owner about a plan.')
      } else link.href = url
      link.hidden = false
    })
    .catch(() => {})
  return link
}
