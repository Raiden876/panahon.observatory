import { afterEach, beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => { vi.resetModules(); vi.stubEnv('PUBLIC_API_URL', 'https://example.test/api/') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('shares the feed between requests and sends independent no-store responses', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('[{"id":1}]'))
  vi.stubGlobal('fetch', fetcher)
  const { GET } = await import('../../../../../src/pages/api/stations/observations/index')
  const [first, second] = await Promise.all([GET({} as any), GET({} as any)])
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][0]).toBe('https://example.test/api/observations/latest')
  expect(first.headers.get('cache-control')).toBe('no-store')
  expect(await first.json()).toEqual([{ id: 1 }])
  expect(await second.json()).toEqual([{ id: 1 }])
})

it('returns a no-store error without leaking upstream details', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('secret upstream detail')))
  const { GET } = await import('../../../../../src/pages/api/stations/observations/index')
  const response = await GET({} as any)
  expect(response.status).toBe(502)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ error: 'Station feed unavailable' })
})
