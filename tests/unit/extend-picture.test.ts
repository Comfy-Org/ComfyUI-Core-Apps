import { describe, expect, test } from 'vitest'
import { nodesOf, upstreamOf, type Graph } from '../support/page'
import { slice } from '../support/slice'

const ep = await slice({ app: 'extend-picture', take: ['graph', 'frameOf', 'padsOf'] })
const { graph, frameOf, padsOf } = await ep.load()

const frame = (w: number, h: number, shape: string) => frameOf(w, h, padsOf(w, h, { shape }))

const build = (where: string, count: number): Graph =>
  graph({
    where,
    file: 'cowboy.png',
    frame: frame(1080, 607, '1:1'),
    prompt: 'A dusty desert road at noon.',
    count,
    seed: 7,
    describe: null,
    size: '1k'
  })

const samplerBatch = (g: Graph): number => {
  const latent = g['sample']!.inputs['latent_image'] as [string, number]
  const source = g[latent[0]]
  return source?.class_type === 'RepeatLatentBatch' ? Number(source.inputs['amount']) : 1
}

describe('Extend Picture: the graph sent for Pictures above 1', () => {
  test('Qwen samples 2 pictures as one latent batch of 2', () => {
    const g = build('cloud', 2)
    expect(nodesOf(g, /^RepeatLatentBatch$/)).toHaveLength(1)
    expect(samplerBatch(g)).toBe(2)
  })

  test('MiniMax H3 with 1 picture samples a single latent', () => {
    expect(samplerBatch(build('h3', 1))).toBe(1)
  })

  test('the MiniMax H3 graph uses the H3 loaders and its outpaint LoRA', () => {
    const g = build('h3', 1)
    expect(g['text']!.class_type).toBe('MiniMaxH3ImageConditioning')
    expect(String(g['model']!.inputs['lora_name'])).toMatch(/minimax-h3-image-outpaint/)
  })

  test('pastes the original picture back over the result, at its place in the frame', () => {
    const g = build('cloud', 1)
    expect(g['put']!.inputs['source']).toEqual(['load', 0])
    expect(g['save']!.inputs['images']).toEqual(['put', 0])
  })

  describe('known bug (alpha, 2026-12-04): the see-through part of a PNG comes back solid black', () => {
    test.fails('the saved result carries the see-through part of the picture', () => {
      const g = build('cloud', 1)
      const used = upstreamOf(g, 'save')
      const keepsAlpha = [...used].some((id) => {
        const node = g[id]!
        if (/JoinImageWithAlpha|PorterDuff/.test(node.class_type)) return true
        return Object.values(node.inputs).some((v) => JSON.stringify(v) === JSON.stringify(['load', 1]))
      })
      expect(keepsAlpha).toBe(true)
    })
  })

  describe('known bug (run-h3, 2026-12-04): Cloud refuses MiniMax H3 with Pictures 2, "MiniMax H3 supports batch size 1"', () => {
    test.fails('MiniMax H3 never gets a latent batch above 1', () => {
      expect(samplerBatch(build('h3', 2))).toBe(1)
    })
  })
})
