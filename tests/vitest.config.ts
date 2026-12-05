import { defineConfig, type Plugin } from 'vitest/config'
import { PAGES, pagePath } from './support/pages.ts'

const VERSION_QUERY = /\?v=[0-9a-z]+$/i
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PAGE_FILES = new RegExp(`^${escape(PAGES.replace(/\\/g, '/'))}/(?!tests/node_modules/)`)

function pageModules(): Plugin {
  return {
    name: 'comfy-apps-page-modules',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      const siteRooted = source.startsWith('/apps/')
      if (!siteRooted && !VERSION_QUERY.test(source)) return null
      const bare = siteRooted ? pagePath(source) : source.replace(VERSION_QUERY, '')
      const resolved = await this.resolve(bare, importer, { ...options, skipSelf: true })
      return resolved ?? bare
    }
  }
}

export default defineConfig({
  plugins: [pageModules()],
  test: {
    environment: 'happy-dom',
    include: ['unit/**/*.test.ts'],
    restoreMocks: true,
    server: { deps: { inline: [PAGE_FILES] } }
  }
})
