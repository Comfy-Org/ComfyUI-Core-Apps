import { readFileSync } from 'node:fs'
import path from 'node:path'
import jsonata from 'jsonata'
import { ROOT } from './pages'

export interface Badge {
  expr: string
  depends_on?: {
    widgets?: { name: string; type: string }[]
    inputs?: string[]
    input_groups?: string[]
  }
}

const fixture = JSON.parse(
  readFileSync(path.join(ROOT, 'fixtures', 'price-badges.json'), 'utf8')
) as { badges: Record<string, Badge> }

export const BADGES = fixture.badges

export const badgeOf = async (type: string): Promise<Badge | null> => BADGES[type] ?? null

export const evaluateBadge = async (
  _type: string,
  badge: Badge,
  context: Record<string, unknown>
): Promise<unknown> => jsonata(badge.expr).evaluate(context)

export const fixturePricing = { badge: badgeOf, evaluate: evaluateBadge }

export interface MeasuredRun {
  area: string
  id: string
  what: string
  shown: string
  cents: number
}

export const MEASURED: MeasuredRun[] = JSON.parse(
  readFileSync(path.join(ROOT, 'fixtures', 'measured-charges-2026-12-04.json'), 'utf8')
).runs
