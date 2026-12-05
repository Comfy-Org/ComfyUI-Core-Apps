import { beforeEach, describe, expect, test } from 'vitest'
import { slice } from '../support/slice'

const graphs = await slice({ app: 'product-swap', take: ['graphOf'] })
const { graphOf } = await graphs.load()

const ps = await slice({
  app: 'product-swap',
  take: ['fitSpan', 'moveEdge', 'state', 'limits', 'LIMITS'],
  defaults: [['setClip', 'length']]
})

let page: Record<string, any>

beforeEach(async () => {
  page = await ps.load()
})

const newClip = (seconds: number): number => {
  page['state'].clip = { duration: seconds }
  page['state'].start = 0
  page['state'].end = 0
  const length = page['__defaults']['setClip.length']()
  page['state'].length = length
  page['fitSpan'](length)
  return Math.round((page['state'].end - page['state'].start) * 10) / 10
}

describe('Product Swap: the part of a clip a run uses', () => {
  test('Seedance takes 4 to 15 seconds', () => {
    expect(page['limits']()).toEqual({ min: 4, max: 15 })
  })

  test('a clip shorter than the minimum is used whole', () => {
    expect(newClip(3)).toBe(3)
  })

  test('the end of the span cannot be dragged past 15 seconds from its start', () => {
    newClip(20)
    page['moveEdge']('end', 19)
    expect(page['state'].end - page['state'].start).toBeLessThanOrEqual(15)
  })

  test('Seedance 2.5 Flash is sent the selected part of the clip', () => {
    const g = graphOf('flash', { clipName: 'clip.mp4', start: 2, length: 4, quality: '480p', refNames: ['bag.png'], prompt: 'Replace the product in @video1 with the one in @image1.' })
    expect(g['cut'].inputs).toMatchObject({ start_time: 2, duration: 4 })
    expect(g['gen'].inputs['model.duration']).toBe(4)
  })

  describe('known bug (2026-12-04): Seedance 2.5 Flash returns no sound although the clip has some', () => {
    test.fails('the result keeps sound: Seedance makes it, or the clip sound is put back', () => {
      const g: Record<string, any> = graphOf('flash', { clipName: 'clip.mp4', start: 0, length: 4, quality: '480p', refNames: ['bag.png'], prompt: 'Replace the product in @video1 with the one in @image1.' })
      const madeWithSound = g['gen'].inputs['model.generate_audio'] === true
      const soundPutBack = Object.values(g).some((n: any) => n.class_type === 'CreateVideo' && n.inputs.audio)
      expect(madeWithSound || soundPutBack).toBe(true)
    })
  })

  describe('known odd (new-clip-longest-span, 2026-12-04): a new clip starts with the longest, most expensive span', () => {
    test('a new 20 s clip starts with 15.0 s selected', () => {
      expect(newClip(20)).toBe(15)
    })
  })
})
