import { describe, expect, test } from 'vitest'
import { callGuards } from '../support/source'

const asksFirst = (app: string): boolean => {
  const guards = callGuards(app, 'downloadWhileInstalling')
  expect(guards.length, `${app} downloads models while ComfyUI installs`).toBeGreaterThan(0)
  return guards.every((g) => /\.agreed\b/.test(g))
}

describe('This computer: models are downloaded only after the person agreed to the download', () => {
  test.each(['video-generator', 'extend-video', 'extend-picture'])('%s waits for the answer', (app) => {
    expect(asksFirst(app)).toBe(true)
  })

  describe('known bug (2026-12-04): these start the model download without asking', () => {
    test.fails.each(['character-swap', 'product-swap', 'product-ads'])('%s waits for the answer', (app) => {
      expect(asksFirst(app)).toBe(true)
    })
  })
})
