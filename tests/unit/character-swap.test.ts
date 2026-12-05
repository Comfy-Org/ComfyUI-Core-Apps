import { describe, expect, test } from 'vitest'
import { slice } from '../support/slice'

const cs = await slice({ app: 'character-swap', take: ['usedPictures', 'addPictures'] })
const { usedPictures, addPictures } = await cs.load()

const PICTURES = ['a.png', 'b.png', 'c.png']

describe('Character Swap: which pictures a run sends', () => {
  test('sends every picture when the prompt names none', () => {
    expect(usedPictures(PICTURES, 'Swap the person for the one in the picture.').used).toEqual(PICTURES)
  })

  test('renumbers the pictures the prompt names, in order', () => {
    const { used, renumber } = usedPictures(PICTURES, 'Put @image3 where @image2 stands.')
    expect(used).toEqual(['b.png', 'c.png'])
    expect(renumber('Put @image3 where @image2 stands.')).toBe('Put @image2 where @image1 stands.')
  })

  test('wires each sent picture into the model input slot it is numbered for', () => {
    const g: Record<string, any> = { gen: { class_type: 'X', inputs: { 'model.prompt': 'Use @image2.' } } }
    addPictures(g, PICTURES, 'Use @image2.', (i: number) => `model.reference_images.image_${i}`)
    expect(g['gen'].inputs['model.prompt']).toBe('Use @image1.')
    expect(g['img1'].inputs.image).toBe('b.png')
    expect(g['gen'].inputs['model.reference_images.image_1']).toEqual(['img1', 0])
    expect(g['img2']).toBeUndefined()
  })

  describe('known odd (extra-pictures-dropped, 2026-12-04): pictures the prompt does not name are left out without a word', () => {
    test('3 pictures added, prompt names only @image1: 1 is sent', () => {
      const prompt = 'Replace the person in @video1 with the person in @image1.'
      expect(usedPictures(PICTURES, prompt).used).toEqual(['a.png'])
    })
  })
})
