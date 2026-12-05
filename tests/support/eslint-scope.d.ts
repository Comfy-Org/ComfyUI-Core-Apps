declare module 'eslint-scope' {
  interface Variable {
    name: string
    scope: Scope
  }
  interface Reference {
    identifier: { name: string; range?: [number, number] }
    resolved: Variable | null
  }
  interface Scope {
    type: string
    references: Reference[]
    childScopes: Scope[]
  }
  interface ScopeManager {
    globalScope: Scope
    scopes: Scope[]
  }
  export function analyze(ast: unknown, options?: Record<string, unknown>): ScopeManager
}
