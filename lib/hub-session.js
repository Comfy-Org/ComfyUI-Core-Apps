import { t } from './copy.js'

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

/** Who is signed in on this page, from the session and not from a fresh token: 'none', [user, workspace], or null while that is not known. */
export async function webSignedIn() {
  const s = await session()
  if (!s) return 'none'
  const now = await settled(s)
  if (!now.settled) return null
  if (!now.signedIn) return 'none'
  return now.user && now.workspace ? [now.user, now.workspace] : null
}

/** This page's Comfy Cloud sign-in: { kind, cloud, headers, extra, scope }. */
export async function webAuth() {
  const s = await session()
  const now = s ? await settled(s) : null
  if (now?.signedIn) {
    const token = await s.token()
    if (token)
      return {
        kind: 'account',
        cloud: s.cloud,
        headers: { Authorization: `Bearer ${token}` },
        extra: { auth_token_comfy_org: token },
        scope: now.user && now.workspace ? [now.user, now.workspace] : null
      }
  }
  return { kind: 'none', canSignIn: !!s, headers: {}, extra: {}, scope: null }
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

/** The website's own sign-in page, which comes back here after. */
export function goSignIn() {
  const page = inHubPage() ? window.parent.location : location
  page.assign(
    `/login/?returnTo=${encodeURIComponent(page.pathname + page.search + page.hash)}`
  )
}

/** True when this page sits inside a website page that has its own header. */
export const inHubPage = () =>
  Boolean(framedBy()?.location.pathname.startsWith('/hub/'))
