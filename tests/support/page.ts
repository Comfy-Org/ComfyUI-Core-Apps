import { readFileSync } from 'node:fs'
import { pageFile } from './pages'

export function mountPage(app: string): void {
  const html = readFileSync(pageFile(app), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '')
  const body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html
  document.body.innerHTML = body
}

export type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>

export const nodesOf = (graph: Graph, type: RegExp): string[] =>
  Object.entries(graph)
    .filter(([, n]) => type.test(n.class_type))
    .map(([id]) => id)

export function upstreamOf(graph: Graph, id: string): Set<string> {
  const seen = new Set<string>()
  const visit = (at: string): void => {
    const node = graph[at]
    if (!node || seen.has(at)) return
    seen.add(at)
    for (const v of Object.values(node.inputs)) {
      if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'number')
        visit(v[0])
    }
  }
  visit(id)
  return seen
}
