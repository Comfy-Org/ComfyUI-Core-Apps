/** An app's saved versions and pending run for one signed-in scope; rejects when unreadable. */
export async function versionsStore(runner, app, scope) {
  const shaped = (saved) => {
    const data = saved ?? {}
    data.steps ??= {}
    for (const s of app.steps) data.steps[s.id] ??= { versions: [], on: null }
    return data
  }
  const opened = await runner.readIndex(app.id, scope)
  let known = opened != null
  let data = shaped(opened)
  let turn = Promise.resolve()
  const change = (apply) => {
    const next = turn.then(async () => {
      data = await runner.changeIndex(
        app.id,
        (saved) => {
          const latest = shaped(
            saved ?? (known ? structuredClone(data) : null)
          )
          apply(latest)
          return latest
        },
        scope
      )
      known = true
    })
    turn = next.catch(() => {})
    return next
  }
  return {
    listVersions: (stepId) => data.steps[stepId].versions,
    loadVersion: (stepId, id) =>
      data.steps[stepId].versions.find((v) => v.id === id) ?? null,
    saveVersion: (stepId, v) =>
      change((latest) => {
        const step = latest.steps[stepId]
        const at = step.versions.findIndex((x) => x.id === v.id)
        if (at >= 0) step.versions[at] = v
        else step.versions.push(v)
        if (v.ok) step.on = v.id
      }),
    chosen: (stepId) => data.steps[stepId].on,
    choose: (picks) =>
      change((latest) => {
        for (const [id, on] of Object.entries(picks)) latest.steps[id].on = on
      }),
    get pending() {
      return data.pending ?? null
    },
    setPending: (p) =>
      change((latest) => {
        if (p) latest.pending = p
        else delete latest.pending
      })
  }
}
