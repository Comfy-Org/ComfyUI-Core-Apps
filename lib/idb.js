let opened = null
function db() {
  opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('comfy-apps', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('files')
      req.result.createObjectStore('versions')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return opened
}
function tx(store, mode, fn, { stores = [], guard } = {}) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const scope = new Set([store, ...stores])
        if (guard) scope.add(guard.store)
        const txn = d.transaction([...scope], mode)
        let req, reason
        txn.oncomplete = () => resolve(req.result ?? null)
        txn.onabort = () => reject(reason ?? txn.error ?? new DOMException('Transaction aborted', 'AbortError'))
        const start = () => {
          try {
            req = fn(txn.objectStore(store), txn)
          } catch (error) {
            reason = error
            txn.abort()
          }
        }
        if (guard) {
          const check = txn.objectStore(guard.store).get(guard.key)
          check.onsuccess = () => {
            if (guard.accepts(check.result)) start()
            else {
              reason = new DOMException('The record is no longer available.', 'AbortError')
              txn.abort()
            }
          }
        } else start()
      })
  )
}
export const idb = {
  get: (store, key) => tx(store, 'readonly', (s) => s.get(key)),
  put: (store, key, value, options) => tx(store, 'readwrite', (s) => s.put(value, key), options),
  update: (store, key, change, options) => {
    let value = null
    return tx(store, 'readwrite', (s, txn) => {
      const req = s.get(key)
      req.onsuccess = () => {
        value = change(req.result ?? null, txn)
        s.put(value, key)
      }
      return req
    }, options).then(() => value)
  }
}
