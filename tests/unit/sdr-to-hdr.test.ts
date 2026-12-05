import { describe, expect, test } from 'vitest'
import { upstreamOf, type Graph } from '../support/page'
import { slice } from '../support/slice'

const hdr = await slice({ app: 'sdr-to-hdr', take: ['graph', 'VIDEO'] })
const { graph, VIDEO } = await hdr.load()
const rb = await slice({ app: 'remove-background', take: ['fitSize'] })
const { fitSize } = await rb.load()

const SIZE_STEPS = /^(ImageScale|ImageScaleBy|ImageCrop|ImageCropV2|ResizeAndPadImage|ImageScaleToTotalPixels)$/

const video = (over: Record<string, unknown> = {}): Graph =>
  graph({ kind: 'video', file: 'odd.webm', nits: 650, fit: false, start: 0, secs: 1, id: 't1', pro: true, prores: false, ...over })

const sizeStepsBefore = (g: Graph, encoder: string): string[] =>
  [...upstreamOf(g, encoder)].filter((id) => SIZE_STEPS.test(g[id]!.class_type))

describe('SDR to HDR: the graph for a video', () => {
  test('encodes the HDR video as AV1 10-bit and the SDR copy as H.264', () => {
    const g = video()
    expect(g['save']!.inputs['format.codec']).toBe('av1')
    expect(g['sdrmp4']!.inputs['format.codec']).toBe('h264')
  })

  test('adds ProRes only when ProRes is ticked', () => {
    expect(video()['prores']).toBeUndefined()
    expect(video({ prores: true })['prores']?.inputs['format.codec']).toBe('prores')
  })

  test(`scales a clip down to ${1920} on its long side only when it is too big`, () => {
    expect(VIDEO.side).toBe(1920)
    expect(video({ fit: true })['fit']?.class_type).toBe('ImageScaleToMaxDimension')
    expect(video({ fit: false })['fit']).toBeUndefined()
  })

  test('Remove Background, by contrast, rounds a 641 x 361 clip to even sides before it encodes', () => {
    expect(fitSize(641, 361, 1920)).toEqual([642, 362])
  })

  describe('known bug (run-odd, 2026-12-04): a 641 x 361 clip fails in libx264, "width not divisible by 2"', () => {
    test.fails('a clip that needs no scaling still reaches the H.264 encoder at even sides', () => {
      expect(sizeStepsBefore(video({ fit: false }), 'sdrmp4').length).toBeGreaterThan(0)
    })
  })
})
