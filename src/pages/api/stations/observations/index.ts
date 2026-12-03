import type { APIRoute } from 'astro'
import { stationFeed } from '../../../../lib/stationFeedCache'

export const GET: APIRoute = async () => {
  try {
    const base = import.meta.env.PUBLIC_API_URL.replace(/\/$/, '')
    const body = await stationFeed(`${base}/observations/latest`)
    return new Response(body.slice(), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
  } catch {
    return new Response(JSON.stringify({ error: 'Station feed unavailable' }), { status: 502, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
  }
}
