import { webAuth, webSignedIn } from './hub-session.js'

const RETIRED_STORES = [
  'genjutsu-studio',
  'product-ads',
  'sdr-to-hdr',
  'remove-background',
  'extend-picture'
]

let opened = null
function dropRetiredStores() {
  for (const name of RETIRED_STORES)
    void Promise.resolve()
      .then(() => indexedDB.deleteDatabase(name))
      .catch(() => {})
}
function db() {
  if (!opened) dropRetiredStores()
  opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('comfy-apps-takes', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('takes')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return opened
}
function tx(mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const txn = d.transaction('takes', mode)
        const req = fn(txn.objectStore('takes'))
        txn.oncomplete = () => resolve(req.result ?? null)
        txn.onabort = () => reject(txn.error ?? req.error)
        txn.onerror = () => reject(txn.error ?? req.error)
      })
  )
}

async function desktopOwner(bridge) {
  if (typeof bridge.getAuthState !== 'function') return 'desktop'
  const auth = await bridge.getAuthState()
  return auth?.signedIn ? JSON.stringify(['desktop', auth.email ?? '']) : 'desktop'
}

/** Who this page's saved runs belong to: the account signed in to Comfy Desktop, the signed-in account and workspace, or this browser or Desktop signed out; null when that is not known yet. */
export async function takeOwner() {
  const bridge = window.comfyDesktopApps
  if (bridge) return desktopOwner(bridge)
  const who = await webSignedIn()
  if (who === 'none') return 'signed-out'
  return who && JSON.stringify(who)
}

/** An app page's saved runs, kept apart for each owner so one account never sees another's. `stored(take)` gives the copy `save` writes, the whole run when absent. `update(take, change)` changes the saved copy in place, writing it only when `change(saved)` returns true. */
export function takeStore(app, { stored = (take) => ({ ...take }) } = {}) {
  const mine = (owner) => IDBKeyRange.bound([app, owner], [app, owner, []])
  return {
    async save(take) {
      take.owner ??= await takeOwner()
      if (!take.owner) return
      const copy = stored(take)
      await tx('readwrite', (s) => s.put(copy, [app, take.owner, take.id]))
    },
    async all() {
      const owner = await takeOwner()
      if (!owner) return []
      return (await tx('readonly', (s) => s.getAll(mine(owner)))) ?? []
    },
    async update(take, change) {
      const owner = take.owner ?? (await takeOwner())
      if (!owner) return
      const key = [app, owner, take.id]
      await tx('readwrite', (s) => {
        const req = s.get(key)
        req.onsuccess = () => {
          if (req.result && change(req.result)) s.put(req.result, key)
        }
        return req
      })
    },
    async drop(take) {
      const owner = take.owner ?? (await takeOwner())
      if (owner) await tx('readwrite', (s) => s.delete([app, owner, take.id]))
    },
    /** Moves `take` here from the app page `from` in one step: the copy saved there comes here when it passes `ready` and the copy here does not, and goes once the copy here does. Gives the copy saved here when it passes `ready`, or null. */
    async adopt(from, take, ready) {
      const owner = take.owner ?? (await takeOwner())
      if (!owner) return null
      const key = [app, owner, take.id]
      const old = [from, owner, take.id]
      let kept = null
      await tx('readwrite', (s) => {
        const here = s.get(key)
        const there = s.get(old)
        there.onsuccess = () => {
          kept = here.result ?? null
          if (kept && ready(kept)) {
            if (there.result) s.delete(old)
          } else if (there.result && ready(there.result)) {
            kept = there.result
            s.put(kept, key)
            s.delete(old)
          }
        }
        return there
      })
      return kept && ready(kept) ? kept : null
    }
  }
}

/** Calls `onChange` when the page comes back into view under another owner, or Comfy Desktop's sign-in changes, so it can clear what it shows and draw again. */
export function watchOwner(onChange) {
  let known = takeOwner().catch(() => null)
  const check = async () => {
    const was = await known
    const next = takeOwner().catch(() => null)
    known = next.then((now) => now ?? was)
    const now = await next
    if (now !== null && now !== was) await onChange(now, was)
  }
  window.addEventListener('focus', check)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check()
  })
  window.comfyDesktopAuth?.onChanged?.(() => void check())
  return check
}

/**
 * Where a page keeps the name of a file it uploaded for `owner` to `where`, so a run under one owner never sends a name
 * uploaded under another. `to` names the server when `where` can be more than one (a ComfyUI address or Desktop build),
 * so a name uploaded to one ComfyUI is never sent to another.
 */
export const uploadKey = (owner, where, to) =>
  JSON.stringify(to == null ? [owner, where] : [owner, where, to])

const moved = () =>
  Object.assign(new Error('This page now belongs to another account.'), {
    moved: true
  })

const notReady = () =>
  new Error('Your Comfy account is not ready yet. Trying again.')

const settle = (reply) =>
  Promise.resolve(reply).then(
    (value) => ({ value }),
    (error) => ({ error })
  )

const quiet = (fn) =>
  Promise.resolve()
    .then(fn)
    .catch(() => {})

/**
 * The unfinished runs an app page follows, each held by the owner it was saved under.
 * `follow(take)` gives the job that follows one run, or null while another job follows it; the job
 * passes every reply through `hold`, which throws an error with `moved` once the run's owner is no
 * longer the page's. When the page comes back under another owner, the other owners' jobs stop
 * without saving anything, `active` keeps only the new owner's runs, and `onChange` draws the page
 * again so it follows that owner's unfinished runs. While the owner is not known, as when a sign-in
 * refresh fails, jobs keep their runs and nothing changes. `auth()` is the Comfy Cloud sign-in,
 * refused with `moved` when it belongs to someone other than the owner the page shows, and with an
 * error that is not about signing in while the account or its token is not ready. A page that
 * shows nobody signed in first takes on the account the person has just signed in with, as after
 * signing in from Run inside Comfy Desktop, which never leaves the page. `end(take)` stops
 * following a run that is over, and asks for a request still out for it to be stopped.
 *
 * `job.start(step, send, late)` sends the request that starts a paid step once for each owner and
 * run: a later job for the same run gets the answer of a request still out instead of sending it
 * again. A request outlives the job that sent it until its answer reaches the saved run. When the
 * answer arrives after its job stopped, `late.keep(answer)` adds it to the saved run, or
 * `late.fail(error)` saves the run as failed when the request was refused. When the run ended
 * before the answer arrived, as after Cancel, `late.stop(answer)` stops the run it started,
 * under its owner: for a run on Comfy Cloud, once the page shows that owner again.
 * `sending(take)` says whether such a request is still out.
 * `startedSince(time)` says whether a run of the page started at `time` or later, so a second press while the first
 * one waits starts no second run.
 * `turn(take, build)` holds a new run while an earlier run of the page in the same place is still being sent, and a
 * This computer run also while an earlier one on another build has not ended, because Comfy Desktop sends a page's
 * uploads and runs to one build at a time: it answers true once none is, and false when the run ends first, as after
 * Cancel. A run counts as sent once its first `job.start` settles; from then on Comfy Cloud's or ComfyUI's own queue
 * orders it. An earlier run counts from `follow`, so one still being saved or drawn before its own `turn` holds
 * the later run too. `take.inLine` is `'build'` while it waits for another build, else true while it waits.
 * `localBusy()` says whether a This computer run of the page has not ended.
 * `socket(open)` keeps one live connection for the owner the page shows: `open(owner, mine)` makes
 * it, `mine()` gives that owner's unfinished runs while the connection is the page's and none once
 * it is not, and an owner change closes it and opens one for the new owner. It returns a function
 * that gives the current connection.
 */
export function ownedRuns(onChange) {
  const active = new Map()
  const jobs = new Map()
  const sent = new Map()
  const stops = []
  const sockets = new Set()
  const inLine = new Set()
  const moveLine = () => {
    for (const next of [...inLine]) next()
  }
  let shown = takeOwner().catch(() => null)
  const shows = async (owner) =>
    (await shown) === owner && (await takeOwner().catch(() => null)) === owner
  const signedInHere = async (was, now) => {
    if (was !== 'signed-out' || now === 'signed-out') return false
    await check()
    return (await shown) === now
  }
  const check = watchOwner(async (now, was) => {
    shown = Promise.resolve(now)
    for (const job of [...jobs.values()]) if (job.owner !== now) job.drop()
    for (const [id, take] of active) if (take.owner !== now) active.delete(id)
    moveLine()
    for (const reopen of sockets) reopen(now)
    for (const stop of stops.filter((s) => s.owner === now)) {
      stops.splice(stops.indexOf(stop), 1)
      void quiet(stop.run)
    }
    await onChange(now, was)
  })
  async function stopLate(out, answer) {
    const run = () => out.late?.stop?.(answer)
    if (out.local || (await shows(out.owner))) return quiet(run)
    stops.push({ owner: out.owner, run })
  }
  async function takerOf(out) {
    for (;;) {
      const job = out.job
      if (out.ended) return null
      if (await job.mine()) return job
      if (out.job === job) return null
    }
  }
  async function landed(at, out, got) {
    const taker = await takerOf(out)
    if (taker) {
      out.pending = false
      return { got, taker }
    }
    if (out.ended || got.error?.moved) {
      if (sent.get(at) === out) sent.delete(at)
      out.pending = false
      if (out.ended && !('error' in got)) await stopLate(out, got.value)
      else if (!out.ended && (await shows(out.owner)))
        await onChange(out.owner, out.owner)
      return { got, taker }
    }
    await quiet(() =>
      'error' in got ? out.late?.fail?.(got.error) : out.late?.keep?.(got.value)
    )
    out.pending = false
    return { got, taker }
  }
  function follow(take) {
    if (jobs.has(take.id)) return null
    const job = {
      owner: take.owner,
      live: true,
      drop() {
        job.live = false
        if (jobs.get(take.id) === job) jobs.delete(take.id)
        if (active.get(take.id) === take) active.delete(take.id)
        moveLine()
      },
      async mine() {
        if (!job.live) return false
        const now = await takeOwner().catch(() => null)
        if (!job.live) return false
        if (now === job.owner || now === null) return true
        job.drop()
        await check()
        if ((await shown) === job.owner) await onChange(job.owner, job.owner)
        return false
      },
      async hold(reply) {
        const got = await settle(reply)
        if (!(await job.mine())) throw moved()
        if ('error' in got) throw got.error
        return got.value
      },
      async start(step, send, late) {
        try {
          return await job.send(step, send, late)
        } finally {
          if (!take.sent) {
            take.sent = true
            moveLine()
          }
        }
      },
      async send(step, send, late) {
        const at = JSON.stringify([job.owner, take.id, step])
        for (;;) {
          let out = sent.get(at)
          if (out && !out.ended) Object.assign(out, { job, late })
          else {
            await job.hold()
            out = {
              owner: job.owner,
              id: take.id,
              local: take.where === 'local',
              job,
              late,
              pending: true,
              ended: false
            }
            const mine = out
            sent.set(at, mine)
            mine.result = settle(Promise.resolve().then(send)).then((got) =>
              landed(at, mine, got)
            )
          }
          const { got, taker } = await out.result
          if (taker !== job && !(await job.mine())) throw moved()
          if (sent.get(at) === out) sent.delete(at)
          if (got.error?.moved) continue
          if ('error' in got) throw got.error
          return got.value
        }
      }
    }
    jobs.set(take.id, job)
    active.set(take.id, take)
    return job
  }
  function socket(open) {
    let turn = 0
    let conn = null
    let owner = null
    const reopen = (now) => {
      if (turn && now === owner) return
      conn?.close()
      const mine = ++turn
      owner = now
      const runs = () =>
        turn === mine
          ? [...active.values()].filter((take) => take.owner === now)
          : []
      conn = now ? open(now, runs) : null
    }
    sockets.add(reopen)
    void shown.then((now) => {
      if (!turn) reopen(now)
    })
    return () => conn
  }
  return {
    active,
    follow,
    socket,
    end(take) {
      jobs.get(take.id)?.drop()
      active.delete(take.id)
      moveLine()
      for (const out of sent.values())
        if (out.pending && out.owner === take.owner && out.id === take.id)
          out.ended = true
    },
    startedSince(time) {
      return [...active.values()].some((take) => take.created >= time)
    },
    localBusy() {
      return [...active.values()].some((take) => take.where === 'local')
    },
    turn(take, build) {
      take.build = build ?? null
      const otherBuild = (other) =>
        take.where === 'local' && 'build' in other && other.build !== take.build
      return new Promise((resolve) => {
        const next = () => {
          const ahead = [...active.values()]
          const place = ahead.indexOf(take)
          const before = ahead
            .slice(0, Math.max(place, 0))
            .filter((other) => other.where === take.where)
          const waiting = before.filter((other) => !other.sent || otherBuild(other))
          if (waiting.length) {
            take.inLine = waiting.some(otherBuild) ? 'build' : true
            return
          }
          inLine.delete(next)
          delete take.inLine
          resolve(place >= 0)
        }
        take.inLine = true
        inLine.add(next)
        next()
      })
    },
    sending(take) {
      return [...sent.values()].some(
        (out) => out.pending && out.owner === take.owner && out.id === take.id
      )
    },
    async auth() {
      const want = shown
      const auth = await webAuth()
      const now = await takeOwner().catch(() => null)
      if (now === null) throw notReady()
      if (now !== (await want) && !(await signedInHere(await want, now))) {
        void check()
        throw moved()
      }
      if (auth.kind === 'none' && now !== 'signed-out') throw notReady()
      return auth
    }
  }
}
