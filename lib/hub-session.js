import { t } from './copy.js'
import { runFailed, track } from './track.js'

let found = null

function framedBy() {
  try {
    return window.parent !== window ? window.parent : null
  } catch {
    return null
  }
}

function session() {
  const own = window.comfyHubSession ?? framedBy()?.comfyHubSession
  if (own) return Promise.resolve(own)
  found ??= new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.src = '/apps/session/'
    frame.hidden = true
    frame.title = t('sessionTitle')
    const started = Date.now()
    const look = () => {
      let s = null
      try {
        s = frame.contentWindow?.comfyHubSession ?? null
      } catch {
        return resolve(null)
      }
      if (s) return resolve(s)
      if (Date.now() - started > 15_000) return resolve(null)
      setTimeout(look, 100)
    }
    frame.addEventListener('load', look)
    document.body.append(frame)
  })
  return found
}

async function settled(s) {
  const started = Date.now()
  while (!s.state().settled && Date.now() - started < 15_000)
    await new Promise((r) => setTimeout(r, 100))
  return s.state()
}

const account = (cloud, token, partnerNodeToken, scope) => ({
  kind: 'account',
  cloud,
  headers: { Authorization: `Bearer ${token}` },
  extra: { auth_token_comfy_org: partnerNodeToken },
  scope
})

const signedOut = (canSignIn) => ({
  kind: 'none',
  canSignIn,
  headers: {},
  extra: {},
  scope: null
})

/** True when Comfy Desktop hosts this page and shares its sign-in with it. */
export const inDesktop = () =>
  typeof window.comfyDesktopAuth?.getState === 'function'

async function desktopCloud(desktop) {
  try {
    return (await desktop.getCloudOrigin?.()) ?? null
  } catch {
    return null
  }
}

async function desktopAuth(desktop) {
  const [s, now] = await Promise.all([session(), desktop.getState()])
  const workspace = now.status === 'signed_in' ? now.workspaceId : null
  if (!s || !workspace) return signedOut(!!s && now.status !== 'disabled')
  const [token, partnerNodeToken, cloud] = await Promise.all([
    desktop.getWorkspaceToken(workspace),
    desktop.getPartnerNodeToken(workspace),
    desktopCloud(desktop)
  ])
  if (!token) return signedOut(true)
  return account(cloud ?? s.cloud, token, partnerNodeToken ?? token, [
    now.userId,
    workspace
  ])
}

async function desktopSignedIn(desktop) {
  const now = await desktop.getState()
  if (now.status !== 'signed_in' || !now.workspaceId) return 'none'
  return [now.userId, now.workspaceId]
}

/** Who is signed in on this page, from the session and not from a fresh token: 'none', [user, workspace], or null while that is not known. Comfy Desktop's account when Desktop hosts the page. */
export async function webSignedIn() {
  if (inDesktop()) return desktopSignedIn(window.comfyDesktopAuth)
  const s = await session()
  if (!s) return 'none'
  const now = await settled(s)
  if (!now.settled) return null
  if (!now.signedIn) return 'none'
  return now.user && now.workspace ? [now.user, now.workspace] : null
}

/** This page's Comfy Cloud sign-in: { kind, cloud, headers, extra, scope }. Comfy Desktop's own when Desktop hosts the page. */
export async function webAuth() {
  if (inDesktop()) return desktopAuth(window.comfyDesktopAuth)
  const s = await session()
  const now = s ? await settled(s) : null
  const token = now?.signedIn ? await s.token() : null
  if (!token) return signedOut(!!s)
  return account(
    s.cloud,
    token,
    token,
    now.user && now.workspace ? [now.user, now.workspace] : null
  )
}

function originOf(address) {
  try {
    return new URL(address).origin
  } catch {
    return null
  }
}

async function billingOf(s) {
  if (!inDesktop()) return s.billing
  const origin = originOf(await desktopCloud(window.comfyDesktopAuth))
  const own = origin ? s.billingByCloud?.[origin] : null
  return typeof own === 'string' ? own : s.billing
}

/** Comfy Platform's billing page, or its `page` under it, for the workspace signed in on this page, on the same Comfy Cloud the page runs on (Comfy Desktop's when Desktop hosts it); null when the site gave no billing address or no workspace is signed in. */
export async function billingUrl(page = '') {
  const s = await session()
  if (typeof s?.billing !== 'string') return null
  const who = await webSignedIn()
  if (!Array.isArray(who)) return null
  const billing = await billingOf(s)
  const url = new URL(page ? `${billing}/${page}` : billing)
  url.searchParams.set('workspace', who[1])
  return url.href
}

/** Calls `listener` when Comfy Desktop's sign-in changes under this page; returns a function that stops it. */
export function onAuthChange(listener) {
  if (!inDesktop()) return () => {}
  return window.comfyDesktopAuth.onChanged(() => listener())
}

/** One node's Comfy Cloud price badge, worked out by the site's shared price formula engine. */
export async function evaluatePrice(nodeType, badge, context) {
  const s = await session()
  if (!s?.price) throw new Error('No price formula engine on this page.')
  return s.price(nodeType, badge, context)
}

const COPY_WAIT_MS = 5000

function installCopy(s) {
  if (typeof window.comfyAppsCopy === 'function') return false
  if (typeof s?.copy !== 'function') return false
  window.comfyAppsCopy = s.copy(document.documentElement.lang)
  return true
}

/**
 * Resolves once this page has the site's copy for `t()`, from the Hub page around it or the sign-in frame.
 * When the copy comes after the wait, it is installed then and `comfyappscopy` fires on `window` so the page can redraw.
 */
export async function copyReady() {
  if (typeof window.comfyAppsCopy === 'function') return
  const found = session()
  const s = await Promise.race([
    found,
    new Promise((resolve) => setTimeout(() => resolve(undefined), COPY_WAIT_MS))
  ])
  if (s !== undefined) {
    installCopy(s)
    return
  }
  found.then((late) => {
    if (installCopy(late)) window.dispatchEvent(new Event('comfyappscopy'))
  })
}

/** Comfy Desktop's sign-in when Desktop hosts the page, resolving when it ends; else the website's sign-in page, which comes back here after. */
export async function goSignIn() {
  if (inDesktop()) {
    return window.comfyDesktopAuth.requestSignIn()
  }
  const page = inHubPage() ? window.parent.location : location
  page.assign(
    `/login/?returnTo=${encodeURIComponent(page.pathname + page.search + page.hash)}`
  )
}

let signingIn = false

/** Signs `cloud` in before a run, telling the person through `say`, and resolves true once it is signed in; inside Comfy Desktop a sign-in that ends signed out says so. While that sign-in is open, another call only brings it back up and resolves false, so one sign-in starts one run. */
export async function signInToRun(cloud, say, { propagateError = false } = {}) {
  if (signingIn) {
    Promise.resolve(cloud.signIn()).catch(() => {})
    return false
  }
  signingIn = true
  track('sign_in_started')
  say(t('signInWithComfy'))
  try {
    const result = await cloud.signIn()
    if (result !== false && await cloud.signedIn()) return true
    runFailed('cloud', 'sign_in')
    if (inDesktop()) say(t('notSignedInYet'), true)
    return false
  } catch (error) {
    if (propagateError) throw error
    runFailed('cloud', 'sign_in')
    say(t('notSignedInYet'), true)
    return false
  } finally {
    signingIn = false
  }
}

/** True when this page sits inside a website page that has its own header. */
export const inHubPage = () =>
  Boolean(framedBy()?.location.pathname.startsWith('/hub/'))
