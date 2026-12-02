// Desktop binds untargeted requests to the last getLocal/startLocal for this page.
// Let calls for one instance overlap (especially downloads), and drain them before rebinding.
let group
export function instanceDesk(desk, build) {
  if (!desk?.localBuilds) return desk
  async function select(method, requirements) {
    if (!build) return desk[method](requirements)
    const expected = (await desk.localBuilds()).find((item) => item.id === build)
    const unavailable = 'The selected ComfyUI instance is no longer available. Choose an instance and try again.'
    if (!expected) throw new Error(unavailable)
    const state = await desk[method]({ ...requirements, build })
    if (state.name && state.name !== expected.name) throw new Error(unavailable)
    return state
  }
  function onInstance(work, requirements = {}) {
    if (!work || !group || group.desk !== desk || group.build !== build) {
      const previous = group?.done ?? Promise.resolve()
      const ready = previous.then(() => select('getLocal', requirements))
      const next = { desk, build, ready, done: previous }
      group = next
      const forget = () => { if (group === next) group = undefined }
      ready.then((state) => { if (state.state === 'unsupported') forget() }, forget)
    }
    const task = group.ready.then((state) => {
      if (!work) return state
      if (state.state === 'unsupported') throw new Error(state.error || 'This computer cannot run ComfyUI.')
      return work()
    })
    group.done = Promise.allSettled([group.done, task]).then(() => {})
    return task
  }
  return {
    onLocalEvent: (listen) => desk.onLocalEvent(listen),
    getLocal: (requirements) => onInstance(null, requirements),
    startLocal: (requirements) => onInstance(() => select('startLocal', requirements)),
    localDownload: (file) => onInstance(() => desk.localDownload(file)),
    localFetch(request) {
      // Desktop routes history, results and cancellations by the original prompt ID.
      if (/^\/(history\/|view\?|interrupt$)/.test(request.path) || (request.path === '/queue' && request.method === 'POST'))
        return desk.localFetch(request)
      return onInstance(() => desk.localFetch(request))
    },
  }
}
