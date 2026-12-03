import type { APIContext } from 'astro'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../../../../../src/pages/api/ai-models/conditions'

const hourly = { time: [1_800_000_000, 1_800_003_600], weather_code: [2, null], is_day: [1, 0] }

function call(query: string, signal?: AbortSignal) {
  const url = new URL('http://localhost/api/ai-models/conditions?' + query)
  return GET({ url, request: new Request(url, { signal }) } as unknown as APIContext)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('AI Models hourly guidance', () => {
  it('shares concurrent requests per rounded coordinate, independent of an aborted visitor', async () => {
    const prepare = Promise.withResolvers<Response>()
    const fetcher = vi.fn().mockReturnValue(prepare.promise)
    vi.stubGlobal('fetch', fetcher)
    const visitor = new AbortController()
    const first = call('lat=14.12301&lon=121.98701', visitor.signal)
    const others = Array.from({ length: 11 }, () => call('lat=14.12304&lon=121.98704'))
    visitor.abort()
    prepare.resolve(Response.json({ hourly }))
    expect((await first).status).toBe(503)
    for (const response of await Promise.all(others)) {
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual(hourly)
    }
    expect(await (await call('lat=14.123&lon=121.987')).json()).toEqual(hourly)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0].searchParams.get('latitude')).toBe('14.123')
  })

  it('refreshes expired guidance and gives cached responses their remaining lifetime', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const fetcher = vi.fn(async () => Response.json({ hourly }))
    vi.stubGlobal('fetch', fetcher)
    const query = 'lat=31.1&lon=121'
    expect((await call(query)).headers.get('cache-control')).toBe('public, max-age=900')
    clock.mockReturnValue(1_300_000)
    expect((await call(query)).headers.get('cache-control')).toBe('public, max-age=600')
    clock.mockReturnValue(1_900_000)
    expect((await call(query)).headers.get('cache-control')).toBe('public, max-age=900')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('rejects invalid requests, malformed arrays, and oversized upstream bodies', async () => {
    const fetcher = vi.fn()
      .mockImplementationOnce(async () => Response.json({ hourly: { ...hourly, weather_code: [2] } }))
      .mockImplementationOnce(async () => new Response('x'.repeat(65537)))
      .mockImplementationOnce(async () => Response.json({ hourly }))
    vi.stubGlobal('fetch', fetcher)
    expect((await call('lat=91&lon=121')).status).toBe(400)
    expect((await call('lat=12&lat=13&lon=121')).status).toBe(400)
    expect(fetcher).not.toHaveBeenCalled()
    const query = 'lat=40&lon=121'
    expect((await call(query)).status).toBe(503)
    expect((await call(query)).status).toBe(503)
    expect((await call(query)).status).toBe(200)
  })

  it('bounds concurrent requests to distinct locations and recovers after the backlog clears', async () => {
    const completions = Array.from({ length: 8 }, () => Promise.withResolvers<Response>())
    const fetcher = vi.fn()
    for (const entry of completions) fetcher.mockReturnValueOnce(entry.promise)
    fetcher.mockImplementation(async () => Response.json({ hourly }))
    vi.stubGlobal('fetch', fetcher)
    const visitors = completions.map((_, index) => call(`lat=5&lon=${index}`))
    const busy = await call('lat=5&lon=9')
    expect(busy.status).toBe(503)
    expect(busy.headers.get('retry-after')).toBe('1')
    expect(fetcher).toHaveBeenCalledTimes(8)
    completions.forEach(entry => entry.resolve(Response.json({ hourly })))
    expect((await Promise.all(visitors)).every(response => response.ok)).toBe(true)
    expect((await call('lat=5&lon=9')).status).toBe(200)
  })
})
