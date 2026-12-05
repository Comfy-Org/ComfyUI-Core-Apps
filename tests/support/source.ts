import { readFileSync } from 'node:fs'
import { parse } from 'acorn'
import { inlineModules } from './slice'
import { pageFile } from './pages'

interface AstNode {
  type: string
  start: number
  end: number
  [key: string]: unknown
}

const children = (node: AstNode): AstNode[] =>
  Object.values(node).flatMap((v) =>
    Array.isArray(v)
      ? v.filter((x): x is AstNode => !!x && typeof x === 'object' && 'type' in x)
      : v && typeof v === 'object' && 'type' in v
        ? [v as AstNode]
        : []
  )

export function callGuards(app: string, callee: string): string[] {
  const guards: string[] = []
  for (const source of inlineModules(readFileSync(pageFile(app), 'utf8'))) {
    const ast = parse(source, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      allowAwaitOutsideFunction: true
    }) as unknown as AstNode
    const visit = (node: AstNode, path: AstNode[]): void => {
      const target = node['callee'] as AstNode | undefined
      if (node.type === 'CallExpression' && target?.type === 'Identifier' && target['name'] === callee) {
        const guard = [...path]
          .reverse()
          .find((p) => p.type === 'ConditionalExpression' || p.type === 'IfStatement')
        const test = guard?.['test'] as AstNode | undefined
        guards.push(test ? source.slice(test.start, test.end) : '')
      }
      for (const child of children(node)) visit(child, [...path, node])
    }
    visit(ast, [])
  }
  return guards
}
