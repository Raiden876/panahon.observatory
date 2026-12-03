import type { APIRoute } from 'astro'
import { loadEnv } from 'vite'

export const GET: APIRoute = async ({ params, request }) => {
  const path = params.path ?? ''
  const match = /^(?:tiles|point)\/([a-z-]+)\//.exec(path)
  const products = /^(?:wind-density|wind-capacity|wind-generation|solar-yield|otec-surface|otec-deep|otec-persistence|otec-difference|ocean-current|wave-flux)$/
  const dataPath = /^tiles\/[a-z-]+\/\d+\/\d+\/\d+\/\d+\.png$|^point\/[a-z-]+\/\d+$/
  if (path !== 'catalog' && (!match || !products.test(match[1]) || !dataPath.test(path))) {
    return new Response('Not found', { status: 404 })
  }
  const base = process.env.VISUALIZATION_SERVICE_URL || loadEnv(import.meta.env.MODE, process.cwd(), '').VISUALIZATION_SERVICE_URL || 'http://127.0.0.1:8002'
  try {
    const upstream = await fetch(`${base}/renewables/${path}${new URL(request.url).search}`, { signal: AbortSignal.timeout(20000) })
    const headers = new Headers()
    for (const key of ['content-type', 'cache-control']) {
      const value = upstream.headers.get(key)
      if (value) headers.set(key, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers })
  } catch {
    return new Response('Forecast service unavailable', { status: 503, headers: { 'cache-control': 'no-store' } })
  }
}
