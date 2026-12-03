import type { APIContext } from 'astro'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../../../../../src/pages/api/ai-models/[...path]'

function call(path: string, search = '?format=webp') {
  const request = new Request('http://localhost/api/ai-models/' + path + search)
  return GET({ params: { path }, request } as unknown as APIContext)
}

afterEach(() => vi.unstubAllGlobals())

describe('AI Models proxy', () => {
  it('streams allowed forecast responses with their cache and content types', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('forecast', {
      headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=3600' },
    }))
    vi.stubGlobal('fetch', fetcher)
    const path = 'tiles/Outputs_20261119_0000Z/sfno/wind/6/0/0/0.png'
    const response = await call(path)
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining('/ai-models/' + path + '?format=webp'),
      expect.objectContaining({ redirect: 'error', signal: expect.any(AbortSignal) }),
    )
    expect(await response.text()).toBe('forecast')
    expect(response.headers.get('content-type')).toBe('image/webp')
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('returns 404 for non-forecast routes without contacting upstream', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    expect((await call('health')).status).toBe(404)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('returns a non-cacheable 503 when the upstream request rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Upstream request failed')))
    const response = await call('catalog')
    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('rejects HTML returned by the upstream forecast service', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Service page</html>', {
      headers: { 'content-type': 'text/html' },
    })))
    const response = await call('catalog')
    expect(response.status).toBe(503)
    expect(response.headers.get('content-type')).toBe('application/json')
  })

  it('rejects oversized queries before contacting the backend', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    expect((await call('catalog', '?v=' + '0'.repeat(512))).status).toBe(414)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('preserves the retry window and prevents caching an overload response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ detail: 'Busy' }, {
      status: 503, headers: { 'Retry-After': '1', 'Cache-Control': 'public, max-age=900' },
    })))
    const response = await call('catalog', '')
    expect(response.status).toBe(503)
    expect(response.headers.get('retry-after')).toBe('1')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
