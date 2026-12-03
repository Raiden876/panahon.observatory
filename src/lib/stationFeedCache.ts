// One cache per server process. The upstream timeout is independent of any
// browser request so one visitor leaving cannot cancel other visitors' fetches.
const TTL_MS = 60_000
const FAILURE_BACKOFF_MS = 2_000
const MAX_BYTES = 5 * 1024 * 1024
let cached: { body: Uint8Array; expires: number } | undefined
let retryAfter = 0
let pending: Promise<Uint8Array> | undefined

export async function stationFeed(url: string): Promise<Uint8Array> {
  if (cached && Date.now() < cached.expires) return cached.body
  if (Date.now() < retryAfter) throw new Error('Station feed unavailable')
  if (!pending) {
    const task = (async () => {
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        throw new Error('Station feed unavailable')
      }
      const length = Number(response.headers.get('content-length'))
      if (length > MAX_BYTES) {
        await response.body?.cancel().catch(() => {})
        throw new Error('Station feed too large')
      }
      const reader = response.body?.getReader()
      if (!reader) throw new Error('Empty station feed')
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > MAX_BYTES) throw new Error('Station feed too large')
          chunks.push(value)
        }
      } catch (error) {
        await reader.cancel().catch(() => {})
        throw error
      }
      const body = new Uint8Array(size)
      let offset = 0
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength }
      // Do not turn a malformed upstream response into a shared success.
      if (!Array.isArray(JSON.parse(new TextDecoder().decode(body)))) throw new Error('Invalid station feed')
      cached = { body, expires: Date.now() + TTL_MS }
      return body
    })().catch(error => {
      retryAfter = Date.now() + FAILURE_BACKOFF_MS
      // Log once per upstream attempt without exposing the source URL or payload.
      console.warn('Station feed refresh failed; retrying after backoff')
      throw error
    })
    pending = task
    void task.finally(() => { if (pending === task) pending = undefined }).catch(() => {})
  }
  return pending
}
