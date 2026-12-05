import { describe, expect, test, vi } from 'vitest'
import { badgeOf, evaluateBadge, MEASURED } from '../support/pricing'
import { slice } from '../support/slice'

vi.mock('/apps/lib/runner.js', () => ({
  pickRunner: () => ({ nodePrice: (type: string) => badgeOf(type) })
}))
vi.mock('/apps/lib/hub-session.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  evaluatePrice: (type: string, badge: never, context: Record<string, unknown>) =>
    evaluateBadge(type, badge, context)
}))

const est = await import('/apps/lib/estimate.js')

const answering = (result: unknown) => ({
  badge: async () => ({ expr: 'fixed' }),
  evaluate: async () => result
})

const charged = (area: string, id: string): number => {
  const run = MEASURED.find((r) => r.area === area && r.id === id)
  if (!run) throw new Error(`no measured run ${area}/${id}`)
  return run.cents / 100
}

const MEASUREMENT_SLACK = 1.05

describe('estimate.js turns a Comfy Cloud price badge into dollars', () => {
  test('multiplies a per-second price by the seconds the page passes as units', async () => {
    const pricing = answering({ type: 'usd', usd: 0.05, format: { suffix: '/second' } })
    const p = await est.priceNode({ class_type: 'X', inputs: {} }, { units: 2.5 }, pricing)
    expect(p.lo).toBeCloseTo(0.125, 10)
    expect(p.hi).toBeCloseTo(0.125, 10)
  })

  test('keeps a per-run price as it is, whatever the units', async () => {
    const pricing = answering({ type: 'usd', usd: 0.05, format: { suffix: '/Run' } })
    const p = await est.priceNode({ class_type: 'X', inputs: {} }, { units: 9 }, pricing)
    expect(p).toEqual({ lo: 0.05, hi: 0.05, approximate: false })
  })

  test('places a price range by the input seconds, counting at most 30 of them', async () => {
    const pricing = answering({ type: 'range_usd', min_usd: 0.2, max_usd: 0.8 })
    const at15 = await est.priceNode({ class_type: 'X', inputs: {} }, { inputSeconds: 15 }, pricing)
    const at90 = await est.priceNode({ class_type: 'X', inputs: {} }, { inputSeconds: 90 }, pricing)
    expect(at15.lo).toBeCloseTo(0.5, 10)
    expect(at90.lo).toBeCloseTo(0.8, 10)
  })

  test('keeps the whole range when the page gives no input seconds', async () => {
    const pricing = answering({ type: 'range_usd', min_usd: 0.2, max_usd: 0.8, format: { approximate: true } })
    expect(await est.priceNode({ class_type: 'X', inputs: {} }, {}, pricing)).toEqual({
      lo: 0.2,
      hi: 0.8,
      approximate: true
    })
  })

  test('prices input and output tokens from a list price', async () => {
    const pricing = answering({ type: 'list_usd', usd: [0.000003, 0.000015] })
    const p = await est.priceNode({ class_type: 'X', inputs: {} }, { tokens: [1000, 200] }, pricing)
    expect(p.lo).toBeCloseTo(0.006, 10)
  })

  test('gives no price when Cloud has no badge or its formula fails', async () => {
    const none = { badge: async () => null, evaluate: async () => ({}) }
    const broken = { badge: async () => ({ expr: 'x' }), evaluate: async () => Promise.reject(new Error('bad')) }
    expect(await est.priceNode({ class_type: 'X', inputs: {} }, {}, none)).toBeNull()
    expect(await est.priceNode({ class_type: 'X', inputs: {} }, {}, broken)).toBeNull()
  })

  test('hands the badge its widgets typed as Cloud types them, and counts linked input groups', async () => {
    const seen: Record<string, unknown>[] = []
    const pricing = {
      badge: async () => ({
        expr: 'x',
        depends_on: {
          widgets: [
            { name: 'seconds', type: 'INT' },
            { name: 'sound', type: 'BOOLEAN' },
            { name: 'size', type: 'COMBO' }
          ],
          inputs: ['first_frame'],
          input_groups: ['refs']
        }
      }),
      evaluate: async (_t: string, _b: unknown, context: Record<string, unknown>) => {
        seen.push(context)
        return { type: 'usd', usd: 1 }
      }
    }
    await est.priceNode(
      {
        class_type: 'X',
        inputs: { seconds: '5', sound: 'true', size: ' 720P ', first_frame: ['load', 0], 'refs.a': ['a', 0], 'refs.b': 'text' }
      },
      {},
      pricing
    )
    expect(seen[0]).toEqual({
      widgets: { seconds: 5, sound: true, size: '720p' },
      inputs: { first_frame: { connected: true } },
      inputGroups: { refs: 1 }
    })
  })
})

describe('estimate.js adds up a run', () => {
  const perRun = answering({ type: 'usd', usd: 0.1 })

  test('adds Comfy Cloud GPU time at 0.39 credits a second, 211 credits to the dollar', async () => {
    const run = await est.priceRun([{ workflow: {}, gpu: 20 }], perRun)
    expect(run.lo).toBeCloseTo((20 * 0.39) / 211, 10)
    expect(est.GPU_CREDITS_PER_SECOND).toBe(0.39)
    expect(est.CREDITS_PER_USD).toBe(211)
  })

  test('assumes 4 GPU seconds around a paid node and 15 for a graph with none, when the page gives no GPU time', async () => {
    const paid = await est.priceRun([{ workflow: { a: { class_type: 'X', inputs: {} } } }], perRun)
    const free = await est.priceRun([{ workflow: {} }], perRun)
    expect(paid.lo).toBeCloseTo(0.1 + (4 * 0.39) / 211, 10)
    expect(free.lo).toBeCloseTo((15 * 0.39) / 211, 10)
  })

  test('repeats a graph once for each time it is sent', async () => {
    const run = await est.priceRun(
      [{ workflow: { a: { class_type: 'X', inputs: {} } }, gpu: 0, times: 3 }],
      perRun
    )
    expect(run.lo).toBeCloseTo(0.3, 10)
  })

  test('gives no total when a paid node has no price, so part of a price never shows as the whole', async () => {
    const none = { badge: async () => null, evaluate: async () => null }
    const items = [{ workflow: { a: { class_type: 'Paid', inputs: {} } }, gpu: 10 }]
    expect(await est.priceWhole(items, ['Paid'], none)).toBeNull()
    expect(await est.priceWhole(items, ['Other'], none)).not.toBeNull()
  })

  test('shows at least 1 credit, and a range when the ends differ', () => {
    expect(est.credits(0.0001)).toBe(1)
    expect(est.credits(1)).toBe(211)
    expect(est.creditsAmount({ lo: 0.1, hi: 0.1 })).toBe('21')
    expect(est.dollarsText({ lo: 0.061, hi: 0.061 })).toBe('$0.06')
    expect(est.dollarsText({ lo: 0.33, hi: 0.88 })).toBe('range')
  })
})

describe('estimates of the 2026-12-04 runs, worked out by the page code with the badges Cloud serves', () => {
  const briaEstimate = async () => {
    const rb = await slice({ app: 'remove-background', take: ['priceOf'] })
    const { priceOf } = await rb.load()
    return priceOf('video', 'transparent', 1.0, 'bria', 960, 960, 'birefnet', 24)
  }

  const seedanceEstimate = async () => {
    const ev = await slice({
      app: 'extend-video',
      take: ['priceItem', 'PAID'],
      give: ['state', 'askOf']
    })
    const state = { model: 'seedance', where: 'cloud', add: 4, quality: '480p', sound: true, turbo: false }
    const askOf = (over: Record<string, unknown> = {}) => ({
      model: 'seedance',
      where: 'cloud',
      clipName: 'clip.mp4',
      start: 0,
      length: 5,
      add: 4,
      w: 1280,
      h: 720,
      quality: '480p',
      sound: true,
      prompt: '',
      ...over
    })
    const { priceItem, PAID } = await ev.load({ state, askOf })
    return est.priceWhole([priceItem()], PAID)
  }

  test('Remove Background, Bria, see-through, 1.0 s: the page code gives what the page showed (about 13 credits, $0.06)', async () => {
    const e = await briaEstimate()
    expect(est.credits(e.lo)).toBe(13)
    expect(est.dollarsText(e)).toBe('$0.06')
  })

  test('Extend Video, Seedance 2.5 480p, add 4 s to 5.0 s: the page code gives what the page showed (about 176 credits, $0.83)', async () => {
    const e = await seedanceEstimate()
    expect(est.credits(e.lo)).toBe(176)
    expect(est.dollarsText(e)).toBe('$0.83')
  })

  describe('known bug: the run costs more than the estimate shown before it', () => {
    test.fails('Bria, 1.0 s of video: charged 12.66 cents, about twice the $0.06 shown', async () => {
      const e = await briaEstimate()
      expect(charged('real-rb', 'run-bria')).toBeLessThanOrEqual(e.hi * MEASUREMENT_SLACK)
    })

    test.fails('Seedance extend, 4 s added to 5.0 s: charged 100.28 cents against the $0.83 shown', async () => {
      const e = await seedanceEstimate()
      expect(charged('real-ev', 'run-ev-seedance')).toBeLessThanOrEqual(e.hi * MEASUREMENT_SLACK)
    })
  })
})
