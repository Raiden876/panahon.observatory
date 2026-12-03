import type { APIRoute } from 'astro'
import { loadEnv } from 'vite'

const visualizationService = process.env.VISUALIZATION_SERVICE_URL
  || loadEnv(import.meta.env.MODE, process.cwd(), '').VISUALIZATION_SERVICE_URL
  || 'http://127.0.0.1:8002'

const windVectorPath = /^wind-vectors\/Outputs_[0-9]{8}_[0-9]{4}Z\/(sfno|convnext)\/[0-9]+\/[0-9]+\/[0-9]+\/[0-9]+\.json$/
const pressureWindVectorPath = /^pressure-wind-vectors\/Outputs_[0-9]{8}_[0-9]{4}Z\/(?:wind925|wind850|wind200|wind500)\/[0-9]+\/[0-9]+\/[0-9]+\/[0-9]+\.json$/
const currentVectorPath = /^current-vectors\/Ocean_[0-9]{8}\/[0-9]+\/depth\/[0-9]+\/[0-9]+\/[0-9]+\/[0-9]+\.json$/
const heightContoursPath = /^(?:height-contours|pressure-contours)\/Outputs_[0-9]{8}_[0-9]{4}Z\/[0-9]+\/[0-9]+\/[0-9]+\/[0-9]+\.json$/

function unavailable(status = 503) {
  return Response.json({ detail: 'Forecast service is unavailable' }, {
    status, headers: { 'cache-control': 'no-store' },
  })
}

// Keep the browser on HTTPS and credentials entirely on the backend.
export const GET: APIRoute = async ({ params, request }) => {
  const path = params.path ?? ''
  if (path.length > 256 || (!windVectorPath.test(path) && !pressureWindVectorPath.test(path) && !currentVectorPath.test(path) && !heightContoursPath.test(path) && !/^(catalog|convective\/Outputs_[0-9]{8}_[0-9]{4}Z|tiles\/(?:Outputs_[0-9]{8}_[0-9]{4}Z|Ocean_[0-9]{8})\/(sfno|convnext|glonet)\/[a-z][a-z0-9]*\/[0-9]+\/(?:depth\/[0-9]+\/)?[0-9]+\/[0-9]+\/[0-9]+\.png|series\/(?:Outputs_[0-9]{8}_[0-9]{4}Z|Ocean_[0-9]{8})\/(?:sfno|convnext|glonet)\/[a-z][a-z0-9]*|point\/(?:Outputs_[0-9]{8}_[0-9]{4}Z|Ocean_[0-9]{8})\/(?:sfno|convnext|glonet)\/[a-z][a-z0-9]*\/[0-9]+)$/.test(path))) {
    return new Response('Not found', { status: 404 })
  }
  try {
    const query = new URL(request.url).search
    if (query.length > 512) return new Response(null, { status: 414, headers: { 'Cache-Control': 'no-store' } })
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20000)])
    const upstream = await fetch(`${visualizationService}/ai-models/${path}${query}`, { signal, redirect: 'error' })
    const mime = upstream.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
    const isImage = upstream.ok && path.endsWith('.png')
    if (isImage ? mime !== 'image/png' && mime !== 'image/webp' : mime !== 'application/json') {
      await upstream.body?.cancel()
      return unavailable(upstream.status >= 400 ? upstream.status : 503)
    }
    const headers = new Headers()
    for (const key of ['content-type', 'cache-control']) {
      const value = upstream.headers.get(key)
      if (value) headers.set(key, value)
    }
    if (!upstream.ok) {
      headers.set('cache-control', 'no-store')
      const retry = upstream.headers.get('retry-after')
      if (retry && /^[0-9]{1,4}$/.test(retry)) headers.set('retry-after', retry)
    }
    headers.set('x-content-type-options', 'nosniff')
    return new Response(upstream.body, { status: upstream.status, headers })
  } catch {
    return unavailable()
  }
}
