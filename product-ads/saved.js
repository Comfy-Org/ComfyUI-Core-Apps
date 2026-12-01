/**
 * Product Ads' saved ads. A Studio ad (v: 3) is kept under `${app}-studio`, which the page before Studio ads never
 * lists, until its film run exists; then it moves to `app` for good, with the fields that page carries on from.
 * A move reads both places in one step, so a page holding an older copy never puts it over the ad another page
 * moved and finished.
 */
export function adStores(app, takeStore) {
  const shared = takeStore(app)
  const studio = takeStore(`${app}-studio`)
  const early = (t) => t.v === 3 && !t.runs?.film
  const promote = (t) =>
    shared.adopt(`${app}-studio`, t, (saved) => !early(saved))
  return {
    early,
    async save(t) {
      if (early(t)) return studio.save(t)
      await shared.save(t)
      if (t.v === 3) await studio.drop(t)
    },
    async drop(t) {
      await Promise.all([shared.drop(t), studio.drop(t)])
    },
    async all() {
      const [later, first] = await Promise.all([shared.all(), studio.all()])
      const ads = new Map(later.map((t) => [t.id, t]))
      for (const t of first) {
        const there = ads.get(t.id)
        if (there && !early(there)) await studio.drop(t)
        else ads.set(t.id, (!early(t) && (await promote(t))) || t)
      }
      return [...ads.values()]
    },
    async update(t, change) {
      let there = false
      await shared.update(t, (saved) => {
        if (early(saved)) return false
        there = true
        return change(saved)
      })
      if (there) return
      let found = false
      let changed = null
      await studio.update(t, (saved) => {
        found = true
        if (!change(saved)) return false
        changed = saved
        return true
      })
      if (changed && !early(changed)) await promote(changed)
      if (!found) await shared.update(t, change)
    }
  }
}
