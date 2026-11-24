export function keepText(key, read, write) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (saved && typeof saved === 'object') write(saved)
  } catch {}
  const save = () => {
    try {
      sessionStorage.setItem(key, JSON.stringify(read()))
    } catch {}
  }
  addEventListener('input', save, true)
  addEventListener('pagehide', save)
}
