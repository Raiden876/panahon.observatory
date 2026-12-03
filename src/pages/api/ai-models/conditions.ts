import type { APIRoute } from 'astro'
import type { HourlyConditions } from '../../../lib/forecastConditions'

const TTL_MS = 15 * 60 * 1000
const MAX_CACHED_LOCATIONS = 256
const MAX_PENDING_LOCATIONS = 8
const MAX_BYTES = 64 * 1024
const MAX_HOURS = (16 + 1) * 24

type Entry = { hourly: HourlyConditions; expiresAt: number }
const cached = new Map<string, Entry>()
const pending = new Map<string, Promise<Entry>>()

function isHourlyConditions(hourly: unknown): hourly is HourlyConditions {
  if (!hourly || typeof hourly !== 'object') return false
  const { time, weather_code, is_day } = hourly as Partial<HourlyConditions>
  return Array.isArray(time) && time.length > 0 && time.length <= MAX_HOURS
    && time.every((value, index) => Number.isSafeInteger(value) && (index === 0 || Number(value) > Number(time[index - 1])))
    && Array.isArray(weather_code) && weather_code.length === time.length
    && weather_code.every(value => value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 99))
    && Array.isArray(is_day) && is_day.length === time.length
    && is_day.every(value => value === null || value === 0 || value === 1)
}

async function fetchConditions(latitude: string, longitude: string): Promise<Entry> {
  const forecast = new URL('https://api.open-meteo.com/v1/forecast')
  forecast.search = new URLSearchParams({
    latitude, longitude, hourly: 'weather_code,is_day',
    forecast_days: '16', past_days: '1', timeformat: 'unixtime', cell_selection: 'nearest',
  }).toString()

  const response = await fetch(forecast, { signal: AbortSignal.timeout(5000), redirect: 'error' })
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel()
    throw new Error('Weather guidance unavailable')
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Missing weather guidance')
  const decoder = new TextDecoder()
  let bytes = 0
  let body = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BYTES) throw new Error('Weather guidance is too large')
      body += decoder.decode(value, { stream: true })
    }
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
  const hourly: unknown = JSON.parse(body + decoder.decode())?.hourly
  if (!isHourlyConditions(hourly)) throw new Error('Invalid weather guidance')
  return { hourly, expiresAt: Date.now() + TTL_MS }
}

function unavailable() {
  return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '1' } })
}

function serve(entry: Entry) {
  const maxAge = Math.max(0, Math.floor((entry.expiresAt - Date.now()) / 1000))
  return Response.json(entry.hourly, { headers: { 'Cache-Control': `public, max-age=${maxAge}` } })
}

export const GET: APIRoute = async ({ url, request }) => {
  const latParam = url.searchParams.get('lat')?.trim()
  const lonParam = url.searchParams.get('lon')?.trim()
  const latitude = Number(latParam)
  const longitude = Number(lonParam)
  if (!latParam || !lonParam || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || latParam.length > 32 || lonParam.length > 32
    || url.searchParams.getAll('lat').length !== 1 || url.searchParams.getAll('lon').length !== 1
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return new Response(null, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }
  if (request.signal.aborted) return unavailable()
  const roundedLat = latitude.toFixed(3).replace(/^-0\.000$/, '0.000')
  const roundedLon = longitude.toFixed(3).replace(/^-0\.000$/, '0.000')
  const key = `${roundedLat},${roundedLon}`
  const entry = cached.get(key)
  if (entry) {
    cached.delete(key)
    if (entry.expiresAt > Date.now()) {
      cached.set(key, entry)
      return serve(entry)
    }
  }

  let refresh = pending.get(key)
  if (!refresh) {
    if (pending.size >= MAX_PENDING_LOCATIONS) return unavailable()
    refresh = fetchConditions(roundedLat, roundedLon).then(next => {
      if (cached.size >= MAX_CACHED_LOCATIONS) {
        const oldest = cached.keys().next().value
        if (oldest !== undefined) cached.delete(oldest)
      }
      cached.set(key, next)
      return next
    }).finally(() => pending.delete(key))
    pending.set(key, refresh)
  }
  try {
    const next = await refresh
    return request.signal.aborted ? unavailable() : serve(next)
  } catch {
    return unavailable()
  }
}
