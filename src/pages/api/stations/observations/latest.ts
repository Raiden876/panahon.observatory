import '@/lib/runtime-env'

import type { APIRoute } from 'astro'
import { getSecret } from 'astro:env/server'
import axios from 'axios'

export const GET: APIRoute = async ({ request }) => {
  const { searchParams } = new URL(request.url)
  const stationId = searchParams.get('stationId')
  const point = searchParams.get('pt')
  // Runtime secret (container env), so the key can be rotated without a rebuild.
  const apiKey = getSecret('PANAHON_API_KEY')

  if (!apiKey) return new Response(JSON.stringify({ error: 'Station API key is not configured' }), { status: 500 })
  if (!stationId && !point) return new Response(JSON.stringify({ error: 'Missing stationId or pt parameter' }), { status: 400 })

  const baseUrl = import.meta.env.PUBLIC_API_URL.replace(/\/$/, '')
  const path = stationId
    ? `stations/${encodeURIComponent(stationId)}/observations/latest`
    : 'stations/nearest/observations/latest'
  const upstream = new URL(`${baseUrl}/${path}`)
  if (point) upstream.searchParams.set('pt', point)
  upstream.searchParams.set('api_key', apiKey)

  try {
    const response = await axios.get(upstream.toString(), { responseType: 'arraybuffer' })
    const contentType = String(response.headers['content-type'] ?? 'application/json')
    return new Response(response.data, {
      status: response.status,
      headers: { 'Content-Type': contentType },
    })
  } catch (error) {
    // Don't log the upstream URL: it contains the api_key.
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    console.error(`Station API request failed: ${path} (status ${status ?? 'n/a'})`)
    return new Response(JSON.stringify({ error: 'Station API is unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    })
  }
}
