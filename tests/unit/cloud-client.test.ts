import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const block = vi.hoisted(() => ({ now: null as unknown }))

vi.mock('/apps/lib/cloud-check.js', () => ({
  blockBeforeRun: async () => block.now
}))
vi.mock('/apps/lib/credits.js', () => ({
  refusal: async () => new Error('out of credits'),
  refusalFor: () => new Error('cannot run')
}))
vi.mock('/apps/lib/hub-session.js', () => ({
  webAuth: async () => ({ kind: 'none' })
}))

const { cloudClient } = await import('/apps/lib/cloud-client.js')

const signedIn = async () => ({
  kind: 'user',
  cloud: 'https://cloud.test',
  headers: { Authorization: 'Bearer token' },
  scope: { user: 'u1' }
})

const answer = (status: number, body = '', headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : body, { status, headers })

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  block.now = null
  fetchMock = vi.fn(async () => answer(200, '{}'))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const client = (over: Record<string, unknown> = {}) =>
  cloudClient({
    auth: signedIn,
    signInFirst: 'Sign in first.',
    signInAgain: 'Sign in again.',
    tooBig: 'Too big.',
    busy: 'Comfy Cloud is busy. Try again in a moment.',
    failed: (status: number, body: string) => `Comfy Cloud answered ${status}: ${body}`,
    moved: () => new Error('Another account is signed in now.'),
    ...over
  })

describe('cloudClient sends one app’s asks to Comfy Cloud', () => {
  test('sends to /api with the sign-in headers and no cookies', async () => {
    await client().request('/jobs/1', { method: 'GET' })
    expect(fetchMock).toHaveBeenCalledWith('https://cloud.test/api/jobs/1', {
      method: 'GET',
      credentials: 'omit',
      headers: { Authorization: 'Bearer token' }
    })
  })

  test('asks for a sign-in first, and sends nothing, while signed out', async () => {
    await expect(client({ auth: async () => ({ kind: 'none' }) }).submit({ method: 'POST' })).rejects.toThrow(
      'Sign in first.'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('refuses when another account is signed in than the one the run was set up for', async () => {
    await expect(client().submit({ method: 'POST' }, { user: 'u2' })).rejects.toThrow('Another account is signed in now.')
  })

  test.each([401, 403])('answers %i with sign in again', async (status) => {
    fetchMock.mockResolvedValueOnce(answer(status))
    await expect(client().submit({ method: 'POST' })).rejects.toMatchObject({ message: 'Sign in again.', step: 'sign_in' })
  })

  test('answers 402 with the credits refusal', async () => {
    fetchMock.mockResolvedValueOnce(answer(402))
    await expect(client().submit({ method: 'POST' })).rejects.toThrow('out of credits')
  })

  test('answers 413 with too big', async () => {
    fetchMock.mockResolvedValueOnce(answer(413))
    await expect(client().submit({ method: 'POST' })).rejects.toThrow('Too big.')
  })

  test('answers 429 with busy, marked busy and rate limited, after a single request', async () => {
    fetchMock.mockResolvedValue(answer(429, 'slow down', { 'Retry-After': '1' }))
    await expect(client().submit({ method: 'POST' })).rejects.toMatchObject({
      message: 'Comfy Cloud is busy. Try again in a moment.',
      busy: true,
      step: 'rate_limited'
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('without a busy message, answers 429 like any other refusal', async () => {
    fetchMock.mockResolvedValueOnce(answer(429, 'slow down'))
    await expect(client({ busy: undefined }).submit({ method: 'POST' })).rejects.toThrow('Comfy Cloud answered 429: slow down')
  })

  test('answers a 5xx with the failed message and its body, after a single request', async () => {
    fetchMock.mockResolvedValue(answer(503, 'upstream down'))
    await expect(client().submit({ method: 'POST' })).rejects.toMatchObject({
      message: 'Comfy Cloud answered 503: upstream down',
      step: 'submit'
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('hands a 404 back as the answer to a request, so a page can tell a missing job apart', async () => {
    fetchMock.mockResolvedValueOnce(answer(404))
    expect((await client().request('/jobs/gone')).status).toBe(404)
  })

  test('stops a run that a standing refusal blocks, sending nothing', async () => {
    block.now = { kind: 'no_credits' }
    await expect(client().submit({ method: 'POST' })).rejects.toMatchObject({ message: 'cannot run', step: 'rejected' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('lets a dropped connection through as it is', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(client().submit({ method: 'POST' })).rejects.toThrow('Failed to fetch')
  })

  describe('known gap: no retry for an answer that asks to try again', () => {
    test.fails('retries a 429 after its Retry-After before giving up', async () => {
      fetchMock.mockResolvedValueOnce(answer(429, '', { 'Retry-After': '0' })).mockResolvedValueOnce(answer(200, '{"prompt_id":"p"}'))
      expect((await client().submit({ method: 'POST' })).status).toBe(200)
    })

    test.fails('retries a 503 once before giving up', async () => {
      fetchMock.mockResolvedValueOnce(answer(503, '')).mockResolvedValueOnce(answer(200, '{"prompt_id":"p"}'))
      expect((await client().submit({ method: 'POST' })).status).toBe(200)
    })
  })
})
