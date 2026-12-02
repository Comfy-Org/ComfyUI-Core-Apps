import { payLink } from '../lib/credits.js'
import { CloudSignInCancelled } from './cloud.js'
import { ModelSetupCancelled } from './engine.js'
import { setMeter } from './run-progress.js'

// Preserve click order through setup and uploads. ComfyUI owns scheduling as soon as it returns a prompt ID.
export function mountQueue($, report, onCount, projectSignal, buildName) {
  const panel = $('queue-panel')
  const list = $('jobs')
  const title = $('activity-job')
  const stage = $('activity-stage')
  const meter = $('activity-progress')
  const preparing = new Map()
  const active = new Set()
  let imageJobs = 0
  function updateActivity() {
    const jobs = Array.from(active)
    const job = jobs.find((item) => item.fraction != null) ?? jobs[0]
    const row = job?.row ?? list.firstElementChild
    if (!row) return
    const label = row.querySelector('strong').textContent
    if (title.textContent !== label) title.textContent = title.title = label
    const text = row.querySelector('small').textContent
    if (stage.textContent !== text) stage.textContent = stage.title = text
    meter.hidden = !job
    setMeter(meter, job?.fraction)
  }
  function updateCount() {
    const failed = list.querySelectorAll('.error').length
    $('queue-count').textContent = failed
      ? (active.size ? active.size + ' active · ' : '') + failed + ' failed'
      : String(active.size)
    panel.hidden = !list.children.length
    if (panel.hidden) panel.open = false
    updateActivity()
    onCount(active.size, imageJobs)
  }
  return async function submit(label, where, work, options = {}) {
    if (projectSignal.aborted) return { ok: false, cancelled: true, error: projectSignal.reason }
    const { image = false, retryable = false, track, group } = options
    const controller = new AbortController()
    const { signal } = controller
    const row = document.createElement('li')
    const title = document.createElement('strong')
    const state = document.createElement('small')
    const button = document.createElement('button')
    const job = { row, where, group, controller, waiting: true, fraction: null }
    const destination = where === 'cloud' ? 'Comfy Cloud' : (options.build && buildName(options.build)) || 'This computer'
    title.textContent = title.title = destination + ' · ' + label
    state.textContent = preparing.has(where) ? 'Waiting to submit…' : 'Preparing…'
    const activity = track?.(cancel)
    activity?.update(state.textContent, null, true)
    button.type = 'button'
    button.className = 'ds-button'
    button.setAttribute('data-size', 'sm')
    button.textContent = 'Cancel'
    button.setAttribute('aria-label', 'Cancel ' + label)
    function cancel() {
      if (button.disabled || signal.aborted) return
      button.disabled = true
      controller.abort()
      state.textContent = 'Cancelling…'
      activity?.update(state.textContent, null, false)
      job.fraction = null
      updateActivity()
    }
    button.onclick = cancel
    projectSignal.addEventListener('abort', cancel, { once: true })
    const description = document.createElement('div')
    description.append(title, state)
    row.append(description, button)
    list.append(row)
    active.add(job)
    if (image) imageJobs++
    updateCount()
    const previous = preparing.get(where) ?? Promise.resolve()
    const ready = Promise.withResolvers()
    const next = previous.then(() => ready.promise)
    preparing.set(where, next)
    next.then(() => {
      if (preparing.get(where) === next) preparing.delete(where)
    })
    const stopped = Promise.withResolvers()
    const stopWaiting = () => stopped.reject(signal.reason)
    signal.addEventListener('abort', stopWaiting, { once: true })
    const status = (text, fraction = null) => {
      if (signal.aborted || (state.textContent === text && job.fraction === fraction)) return
      state.textContent = text
      activity?.update(text, fraction, !button.disabled)
      job.fraction = fraction
      updateActivity()
    }
    function beginSave(text) {
      signal.throwIfAborted()
      button.disabled = true
      status(text)
    }
    let failure
    try {
      await Promise.race([previous, stopped.promise])
      signal.removeEventListener('abort', stopWaiting)
      signal.throwIfAborted()
      job.waiting = false
      await work({ signal, status, accepted: ready.resolve, beginSave })
      row.remove()
      return { ok: true }
    } catch (error) {
      const skippedSignIn = error instanceof CloudSignInCancelled
      const skippedSetup = error instanceof ModelSetupCancelled
      const cancelled = skippedSignIn || skippedSetup || (signal.aborted && error === signal.reason)
      if (cancelled) {
        row.remove()
        if (!signal.aborted && (skippedSignIn || (skippedSetup && group))) {
          for (const other of active) {
            if (other.waiting && other.where === where && (skippedSignIn || other.group === group))
              other.controller.abort(error)
          }
        }
        if (skippedSignIn || skippedSetup) {
          if (!signal.aborted) report(error.message)
        } else report('Run cancelled.')
      } else {
        failure = error.message || String(error)
        state.textContent = failure
        const payment = payLink(error.pay)
        if (payment) description.append(payment)
        row.classList.add('error')
        button.disabled = false
        button.textContent = 'Dismiss'
        button.setAttribute('aria-label', 'Dismiss ' + label)
        button.onclick = () => {
          row.remove()
          updateCount()
        }
        if (retryable) {
          const retry = document.createElement('button')
          retry.type = 'button'
          retry.className = 'ds-button retry-job'
          retry.setAttribute('data-size', 'sm')
          retry.textContent = where === 'cloud' ? 'Retry on Cloud' : 'Retry'
          retry.title = 'Queue this run again with its original settings'
          retry.onclick = () => {
            row.remove()
            submit(label, where, work, { ...options, group: undefined })
          }
          row.insertBefore(retry, button)
        }
      }
      return { ok: false, error, cancelled }
    } finally {
      projectSignal.removeEventListener('abort', cancel)
      ready.resolve()
      signal.removeEventListener('abort', stopWaiting)
      activity?.finish(failure)
      active.delete(job)
      if (image) imageJobs--
      updateCount()
    }
  }
}
