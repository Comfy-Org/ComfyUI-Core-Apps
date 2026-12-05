import { describe, expect, test } from 'vitest'

const { cloudRunState, reopenAs } = await import('/apps/lib/run-state.js')

type Answer = [status: number, body?: unknown]

function cloud(routes: Record<string, Answer[]>) {
  const calls: string[] = []
  const web = async (path: string) => {
    calls.push(path)
    const queue = routes[path] ?? []
    const [status, body] = (queue.length > 1 ? queue.shift() : queue[0]) ?? [404]
    return {
      status,
      ok: status >= 200 && status < 300,
      json: async () => body
    }
  }
  return { web, calls }
}

const waits: number[] = []
const wait = async (ms: number) => {
  waits.push(ms)
}

const ID = 'run-1'
const HISTORY = `/history_v2/${ID}`
const JOB = `/jobs/${ID}`
const done = { [ID]: { status: { completed: true, status_str: 'success' }, outputs: { save: { images: [{ filename: 'a.png' }] } } } }

describe('cloudRunState reads where a Comfy Cloud run stands', () => {
  test('a finished history entry is done, with its outputs', async () => {
    const { web } = cloud({ [HISTORY]: [[200, done]] })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'done', outputs: done[ID].outputs })
  })

  test('an errored history entry fails with the exception message', async () => {
    const entry = {
      [ID]: {
        status: {
          status_str: 'error',
          messages: [['execution_error', { exception_message: 'MiniMax H3 supports batch size 1', exception_type: 'ValueError' }]]
        }
      }
    }
    const { web } = cloud({ [HISTORY]: [[200, entry]] })
    expect(await cloudRunState(web, ID, wait)).toMatchObject({ state: 'failed', error: 'MiniMax H3 supports batch size 1' })
  })

  test('an interrupted history entry is a cancelled run', async () => {
    const entry = { [ID]: { status: { status_str: 'error', messages: [['execution_interrupted', {}]] } } }
    const { web } = cloud({ [HISTORY]: [[200, entry]] })
    expect(await cloudRunState(web, ID, wait)).toMatchObject({ state: 'failed', cause: 'cancelled' })
  })

  test('a job Cloud no longer has ends as resultsGone', async () => {
    const { web } = cloud({ [HISTORY]: [[404]], [JOB]: [[404]] })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'failed', error: 'resultsGone' })
  })

  test('a job Cloud cannot answer for right now keeps waiting', async () => {
    const { web } = cloud({ [HISTORY]: [[404]], [JOB]: [[502]] })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'waiting' })
  })

  test('a running job keeps waiting', async () => {
    const { web } = cloud({ [HISTORY]: [[404]], [JOB]: [[200, { status: 'in_progress' }]] })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'waiting' })
  })

  test('a failed job fails with its exception message', async () => {
    const { web } = cloud({
      [HISTORY]: [[404]],
      [JOB]: [[200, { status: 'failed', execution_error: { exception_message: 'width not divisible by 2 (641x361)' } }]]
    })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'failed', error: 'width not divisible by 2 (641x361)' })
  })

  test('a cancelled job is a cancelled run', async () => {
    const { web } = cloud({ [HISTORY]: [[404]], [JOB]: [[200, { status: 'cancelled' }]] })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'failed', error: 'runCancelled', cause: 'cancelled' })
  })

  test('a completed job with no outputs is done with none', async () => {
    const { web } = cloud({ [HISTORY]: [[404]], [JOB]: [[200, { status: 'completed', outputs_count: 0 }]] })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'done', outputs: {} })
  })

  test('a completed job whose history lags one second is still read', async () => {
    const { web } = cloud({
      [HISTORY]: [[404], [404], [200, done]],
      [JOB]: [[200, { status: 'completed', outputs_count: 1 }]]
    })
    expect(await cloudRunState(web, ID, wait)).toMatchObject({ state: 'done' })
  })

  test('today it reads the history of a completed job 3 more times, 1 second apart, then gives up', async () => {
    waits.length = 0
    const { web, calls } = cloud({
      [HISTORY]: [[404]],
      [JOB]: [[200, { status: 'completed', outputs_count: 2 }]]
    })
    expect(await cloudRunState(web, ID, wait)).toEqual({ state: 'failed', error: 'resultsGone' })
    expect(calls.filter((c) => c === HISTORY)).toHaveLength(4)
    expect(waits).toEqual([1000, 1000])
  })

  describe('known bug: a completed, charged run is reported lost when its history lags', () => {
    test.fails('keeps reading the history of a completed job for longer than 2 seconds', async () => {
      const { web } = cloud({
        [HISTORY]: [[404], [404], [404], [404], [200, done]],
        [JOB]: [[200, { status: 'completed', outputs_count: 1 }]]
      })
      expect(await cloudRunState(web, ID, wait)).toMatchObject({ state: 'done' })
    })
  })
})

describe('reopenAs decides what a page does with a saved unfinished run', () => {
  test('a run never sent is closed', () => {
    expect(reopenAs({ where: 'cloud' }, true)).toBe('closed')
  })

  test('a Comfy Cloud run is watched again', () => {
    expect(reopenAs({ runId: 'r', where: 'cloud' }, false)).toBe('watch')
  })

  test('a This computer run sent to the build found stopped is lost', () => {
    expect(reopenAs({ runId: 'r', where: 'local', place: 'desktop:b1' }, true, { stopped: 'desktop:b1' })).toBe('lost')
  })

  test('a This computer run waits to connect while the page has no ComfyUI', () => {
    expect(reopenAs({ runId: 'r', where: 'local', place: 'http://127.0.0.1:8188' }, false)).toBe('connect')
  })

  test('a run sent to another ComfyUI address waits until the page connects there', () => {
    expect(
      reopenAs({ runId: 'r', where: 'local', place: 'http://127.0.0.1:8188' }, true, { place: 'http://127.0.0.1:8000' })
    ).toBe('connect')
  })
})
