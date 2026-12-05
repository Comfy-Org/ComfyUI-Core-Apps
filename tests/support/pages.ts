import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '..')
export const PAGES = path.resolve(ROOT, '..')

export function pageFile(app: string, file = 'desktop.html'): string {
  return path.join(PAGES, app, file)
}

export function pagePath(specifier: string): string {
  const bare = specifier.replace(/\?v=[0-9a-z]+$/i, '')
  return bare.startsWith('/apps/') ? path.join(PAGES, bare.slice('/apps/'.length)) : bare
}
