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
function tx(store, mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const txn = d.transaction(store, mode)
        const req = fn(txn.objectStore(store))
        const failed = () =>
          reject(
            txn.error ??
              req.error ??
              new DOMException('Transaction aborted', 'AbortError')
          )
        txn.oncomplete = () => resolve(req.result ?? null)
        txn.onabort = failed
        txn.onerror = failed
      })
  )
}
export const idb = {
  get: (store, key) => tx(store, 'readonly', (s) => s.get(key)),
  put: (store, key, value) => tx(store, 'readwrite', (s) => s.put(value, key)),
  update: (store, key, change) => {
    let value = null
    return tx(store, 'readwrite', (s) => {
      const req = s.get(key)
      req.onsuccess = () => {
        value = change(req.result ?? null)
        s.put(value, key)
      }
      return req
    }).then(() => value)
  }
}
