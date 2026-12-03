// Run with: node --import tsx tools/benchmark-station-cache.ts
// Controlled simulated upstream, not a production HTTP load test.
import { performance } from 'node:perf_hooks'
import { stationFeed } from '../src/lib/stationFeedCache'

const count = 100, delayMs = 25, url = 'https://example.test/feed'
const payload = JSON.stringify(Array.from({ length: 100 }, (_, id) => ({ id, name: `Station ${id}` })))
let calls = 0, failing = false, now = 1_000_000
Date.now = () => now
globalThis.fetch = async () => {
  calls++
  await new Promise(resolve => setTimeout(resolve, delayMs))
  return new Response(failing ? 'error' : payload, { status: failing ? 503 : 200 })
}
async function upstream() {
  const response = await fetch(url)
  if (!response.ok) throw new Error('unavailable')
  return new Uint8Array(await response.arrayBuffer())
}
function ttlCache(coalesce: boolean) {
  let value: Uint8Array | undefined, expires = 0, pending: Promise<Uint8Array> | undefined
  return async () => {
    if (value && now < expires) return value
    if (coalesce && pending) return pending
    const request = upstream().then(result => { value = result; expires = now + 60_000; return result })
    if (coalesce) pending = request
    try { return await request } finally { if (pending === request) pending = undefined }
  }
}
async function run(name: string, request: () => Promise<unknown>) {
  calls = 0; failing = false; now = 1_000_000
  const results = []
  for (const [phase, advance, fail] of [
    ['cold', 0, false], ['warm', 1_000, false], ['expired', 60_000, false],
    ['outage', 60_000, true], ['outage retry', 100, true], ['recovered', 2_000, false],
  ] as const) {
    now += advance; failing = fail
    const before = calls, start = performance.now()
    const responses = await Promise.allSettled(Array.from({ length: count }, request))
    results.push({ phase, upstreamCalls: calls - before, failures: responses.filter(r => r.status === 'rejected').length, ms: +(performance.now() - start).toFixed(1) })
  }
  console.log(JSON.stringify({ strategy: name, requestsPerPhase: count, results }))
}
await run('no cache', upstream)
await run('TTL only', ttlCache(false))
await run('TTL and coalescing', ttlCache(true))
await run('production: TTL, coalescing, failure backoff', () => stationFeed(url))
