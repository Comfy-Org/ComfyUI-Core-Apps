import { beforeEach, describe, expect, test } from 'vitest'
import { mountPage } from '../support/page'
import { slice } from '../support/slice'

const vg = await slice({ app: 'video-generator', take: ['planNow', 'state', 'MAX_SEED'] })

let page: Record<string, any>

beforeEach(async () => {
  mountPage('video-generator')
  page = await vg.load()
  page['state'].prompt = 'A red kite over a green hill, slow camera pan.'
})

const planWithSeed = (typed: string) => {
  page['state'].seed = typed
  return page['planNow']()
}

describe('Video Generator: the plan a run is sent with', () => {
  test('sends a typed seed below 2^31 as typed', () => {
    expect(planWithSeed('12345').seedUsed).toBe(12345)
    expect(planWithSeed('0').seedUsed).toBe(0)
    expect(planWithSeed('2147483647').seedUsed).toBe(2147483647)
  })

  test('draws a random seed below 2^31 when the box is empty', () => {
    const seed = planWithSeed('').seedUsed
    expect(Number.isInteger(seed)).toBe(true)
    expect(seed).toBeGreaterThanOrEqual(0)
    expect(seed).toBeLessThan(2 ** 31)
  })

  test('sends the prompt as written, trimmed', () => {
    page['state'].prompt = '  A paper boat drifts down a rainy street.  '
    expect(page['planNow']().prompt).toBe('A paper boat drifts down a rainy street.')
  })

  describe('known odd (seed-wraps, 2026-12-04): a seed of 2^31 or more is sent as a different seed', () => {
    test('2147483648 is sent as 0 and 4294967295 as 2147483647, while the box keeps the typed value', () => {
      expect(page['MAX_SEED']).toBe(2 ** 31)
      expect(planWithSeed('2147483648').seedUsed).toBe(0)
      expect(planWithSeed('4294967295').seedUsed).toBe(2147483647)
      expect(planWithSeed('4294967295').seed).toBe('4294967295')
    })
  })

  describe('known odd (empty-prompt-sends-placeholder, 2026-12-04): an empty prompt runs with the grey example text', () => {
    test('the plan for an empty prompt carries the placeholder of the prompt box', () => {
      const placeholder = document.getElementById('prompt')?.getAttribute('placeholder') ?? ''
      page['state'].prompt = ''
      expect(placeholder).toMatch(/glass bottle/i)
      expect(page['planNow']().prompt).toBe(placeholder)
    })
  })
})
