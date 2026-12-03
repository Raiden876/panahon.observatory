import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => { vi.resetModules(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('shared station feed cache', () => {
  it('coalesces concurrent visitors, reuses results, and refreshes after one minute', async () => {
    let resolve!: (response: Response) => void
    const fetcher = vi.fn(() => new Promise<Response>(r => { resolve = r }))
    vi.stubGlobal('fetch', fetcher)
    const { stationFeed } = await import('../../../src/lib/stationFeedCache')
    const requests = Array.from({ length: 100 }, () => stationFeed('https://example.test/feed'))
    expect(fetcher).toHaveBeenCalledTimes(1)
    resolve(new Response('[{"id":1}]'))
    const results = await Promise.all(requests)
    expect(results.every(body => new TextDecoder().decode(body) === '[{"id":1}]')).toBe(true)
    await stationFeed('https://example.test/feed')
    expect(fetcher).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    const refresh = Array.from({ length: 100 }, () => stationFeed('https://example.test/feed'))
    expect(fetcher).toHaveBeenCalledTimes(2)
    resolve(new Response('[{"id":2}]'))
    expect((await Promise.all(refresh)).every(body => new TextDecoder().decode(body) === '[{"id":2}]')).toBe(true)
  })

  it('does not cache failures or malformed feeds and retries', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('error', { status: 500 }))
      .mockResolvedValueOnce(new Response('{}')).mockResolvedValueOnce(new Response('[]'))
    vi.stubGlobal('fetch', fetcher)
    const { stationFeed } = await import('../../../src/lib/stationFeedCache')
    await expect(stationFeed('https://example.test/feed')).rejects.toThrow()
    await expect(stationFeed('https://example.test/feed')).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2_000)
    await expect(stationFeed('https://example.test/feed')).rejects.toThrow()
    vi.advanceTimersByTime(2_000)
    expect(new TextDecoder().decode(await stationFeed('https://example.test/feed'))).toBe('[]')
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
  it('rejects an oversized streamed response and recovers after backoff', async () => {
    const cancel = vi.fn()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(5 * 1024 * 1024 + 1)) },
      cancel,
    })
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(stream)).mockResolvedValueOnce(new Response('[]'))
    vi.stubGlobal('fetch', fetcher)
    const { stationFeed } = await import('../../../src/lib/stationFeedCache')
    await expect(stationFeed('https://example.test/feed')).rejects.toThrow('too large')
    expect(cancel).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(2_000)
    expect(new TextDecoder().decode(await stationFeed('https://example.test/feed'))).toBe('[]')
  })

  it('does not serve expired data after a failed refresh and recovers', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('[{"id":1}]'))
      .mockResolvedValueOnce(new Response('error', { status: 503 }))
      .mockResolvedValueOnce(new Response('[{"id":2}]'))
    vi.stubGlobal('fetch', fetcher)
    const { stationFeed } = await import('../../../src/lib/stationFeedCache')
    await stationFeed('https://example.test/feed')
    vi.advanceTimersByTime(60_000)
    const failures = await Promise.allSettled(Array.from({ length: 100 }, () => stationFeed('https://example.test/feed')))
    expect(failures.every(result => result.status === 'rejected')).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(2_000)
    expect(new TextDecoder().decode(await stationFeed('https://example.test/feed'))).toBe('[{"id":2}]')
  })

})
