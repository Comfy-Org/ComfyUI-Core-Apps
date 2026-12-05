import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'acorn'
import { analyze } from 'eslint-scope'
import { ROOT, pageFile } from './pages'

interface AstNode {
  type: string
  start: number
  end: number
  [key: string]: unknown
}

interface Decl {
  names: string[]
  start: number
  end: number
  text: string
  importFrom?: string
  importSpec?: string
}

interface ParsedScript {
  source: string
  decls: Map<string, Decl>
  uses: Map<Decl, Set<string>>
}

export interface SliceOptions {
  app: string
  file?: string
  take: string[]
  give?: string[]
  defaults?: [fn: string, param: string][]
}

export interface Slice {
  load(given?: Record<string, unknown>): Promise<Record<string, any>>
  source: string
  file: string
  included: string[]
}

const SLICE_DIR = path.join(ROOT, '.slices')

export function inlineModules(html: string): string[] {
  const out: string[] = []
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1] ?? ''
    if (/\bsrc\s*=/.test(attrs) || !/type\s*=\s*["']module["']/.test(attrs)) continue
    out.push(m[2] ?? '')
  }
  return out
}

function declsOf(source: string, body: AstNode[]): Decl[] {
  const text = (n: AstNode): string => source.slice(n.start, n.end)
  const out: Decl[] = []
  for (const raw of body) {
    const node =
      raw.type === 'ExportNamedDeclaration' && raw['declaration']
        ? (raw['declaration'] as AstNode)
        : raw
    if (node.type === 'ImportDeclaration') {
      const from = (node['source'] as { value: string }).value
      for (const spec of node['specifiers'] as AstNode[]) {
        const local = (spec['local'] as { name: string }).name
        const clause =
          spec.type === 'ImportDefaultSpecifier'
            ? local
            : spec.type === 'ImportNamespaceSpecifier'
              ? `* as ${local}`
              : `{ ${text(spec['imported'] as AstNode)} as ${local} }`
        out.push({
          names: [local],
          start: spec.start,
          end: spec.end,
          text: '',
          importFrom: from,
          importSpec: clause
        })
      }
    } else if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
      out.push({
        names: [(node['id'] as { name: string }).name],
        start: node.start,
        end: node.end,
        text: text(node)
      })
    } else if (node.type === 'VariableDeclaration') {
      for (const d of node['declarations'] as AstNode[]) {
        out.push({
          names: boundNames(d['id'] as AstNode),
          start: d.start,
          end: d.end,
          text: `let ${text(d)}`
        })
      }
    }
  }
  return out
}

function boundNames(pattern: AstNode): string[] {
  if (pattern.type === 'Identifier') return [pattern['name'] as string]
  if (pattern.type === 'ObjectPattern')
    return (pattern['properties'] as AstNode[]).flatMap((p) =>
      boundNames((p.type === 'RestElement' ? p['argument'] : p['value']) as AstNode)
    )
  if (pattern.type === 'ArrayPattern')
    return (pattern['elements'] as (AstNode | null)[])
      .filter((e): e is AstNode => e !== null)
      .flatMap(boundNames)
  if (pattern.type === 'AssignmentPattern') return boundNames(pattern['left'] as AstNode)
  if (pattern.type === 'RestElement') return boundNames(pattern['argument'] as AstNode)
  return []
}

function parseScript(source: string): ParsedScript {
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ranges: true,
    allowAwaitOutsideFunction: true
  }) as unknown as AstNode & { body: AstNode[] }
  const manager = analyze(ast, {
    ecmaVersion: 2022,
    sourceType: 'module',
    fallback: 'iteration'
  })
  const moduleScope = manager.globalScope.childScopes.find((s) => s.type === 'module')
  if (!moduleScope) throw new Error('the page script has no module scope')
  const decls = new Map<string, Decl>()
  for (const d of declsOf(source, ast.body)) for (const n of d.names) decls.set(n, d)
  const uses = new Map<Decl, Set<string>>()
  const all = [...new Set(decls.values())]
  for (const scope of manager.scopes) {
    for (const ref of scope.references) {
      if (ref.resolved?.scope !== moduleScope) continue
      const at = ref.identifier.range?.[0] ?? -1
      const owner = all.find((d) => at >= d.start && at < d.end)
      if (!owner || owner.names.includes(ref.resolved.name)) continue
      if (!uses.has(owner)) uses.set(owner, new Set())
      uses.get(owner)!.add(ref.resolved.name)
    }
  }
  return { source, decls, uses }
}

function scriptDeclaring(app: string, file: string, names: string[]): ParsedScript {
  const full = pageFile(app, file)
  const raw = readFileSync(full, 'utf8')
  const scripts = file.endsWith('.html') ? inlineModules(raw) : [raw]
  for (const s of scripts) {
    const parsed = parseScript(s)
    if (names.every((n) => parsed.decls.has(n))) return parsed
  }
  throw new Error(`${app}/${file}: no module script declares ${names.join(', ')}`)
}

function paramDefault(parsed: ParsedScript, fn: string, param: string): string {
  const decl = parsed.decls.get(fn)
  if (!decl) throw new Error(`no ${fn}`)
  const ast = parse(decl.text.replace(/^let /, 'const __x = '), {
    ecmaVersion: 'latest',
    sourceType: 'module'
  }) as unknown as { body: AstNode[] }
  const top = ast.body[0] as AstNode
  const fnNode =
    top.type === 'FunctionDeclaration'
      ? top
      : ((top['declarations'] as AstNode[])[0]!['init'] as AstNode)
  for (const p of fnNode['params'] as AstNode[]) {
    if (p.type !== 'AssignmentPattern') continue
    const left = p['left'] as AstNode
    if (left.type === 'Identifier' && left['name'] === param) {
      const right = p['right'] as AstNode
      return decl.text.replace(/^let /, 'const __x = ').slice(right.start, right.end)
    }
  }
  throw new Error(`${fn} has no default for ${param}`)
}

export async function slice(options: SliceOptions): Promise<Slice> {
  const file = options.file ?? 'desktop.html'
  const give = new Set(options.give ?? [])
  const parsed = scriptDeclaring(options.app, file, options.take)
  const wanted = new Set<Decl>()
  const queue = [...options.take]
  const defaults = (options.defaults ?? []).map(([fn, param]) => ({
    key: `${fn}.${param}`,
    expr: paramDefault(parsed, fn, param)
  }))
  for (const d of defaults) {
    for (const name of parsed.decls.keys()) if (new RegExp(`\\b${name}\\b`).test(d.expr)) queue.push(name)
  }
  const seen = new Set<string>()
  while (queue.length) {
    const name = queue.shift()!
    if (seen.has(name) || give.has(name)) continue
    seen.add(name)
    const decl = parsed.decls.get(name)
    if (!decl) throw new Error(`${options.app}: ${name} is not a top-level name of the page script`)
    wanted.add(decl)
    for (const dep of parsed.uses.get(decl) ?? []) queue.push(dep)
  }
  const ordered = [...wanted].sort((a, b) => a.start - b.start)
  const imports = ordered
    .filter((d) => d.importFrom)
    .map((d) => {
      const from = d.importFrom!.startsWith('.')
        ? `/apps/${options.app}/${d.importFrom!.replace(/^\.\//, '')}`
        : d.importFrom!
      return `import ${d.importSpec} from ${JSON.stringify(from)}`
    })
  const code = ordered.filter((d) => !d.importFrom).map((d) => d.text)
  const given = [...give].map((n) => `  let ${n} = __given[${JSON.stringify(n)}]`)
  const names = [...new Set(options.take)]
  const source = [
    ...imports,
    'export async function load(__given = {}) {',
    ...given,
    ...code,
    `  return { ${names.join(', ')}, __defaults: { ${defaults
      .map((d) => `${JSON.stringify(d.key)}: () => (${d.expr})`)
      .join(', ')} } }`,
    '}',
    ''
  ].join('\n')
  mkdirSync(SLICE_DIR, { recursive: true })
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 12)
  const out = path.join(SLICE_DIR, `${options.app}-${hash}.mjs`)
  writeFileSync(out, source)
  const mod = (await import(/* @vite-ignore */ pathToFileURL(out).href)) as {
    load: Slice['load']
  }
  return {
    load: (given) => mod.load(given),
    source,
    file: out,
    included: ordered.flatMap((d) => d.names)
  }
}
