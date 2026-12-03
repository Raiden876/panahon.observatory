<template>
  <section class="forecast-stations forecast-surface" aria-label="Weather station observations">
    <div class="forecast-stations-heading">
      <div><h2>Weather stations</h2><p>Select a station marker to see its latest observation and location forecast.</p></div>
      <span class="forecast-station-key"><span></span> Station</span>
    </div>
    <p v-if="listError" class="forecast-series-status" role="status">{{ stations.length ? 'Station refresh failed. Showing the last available observations.' : 'Weather stations are unavailable.' }}</p>
    <p v-else-if="!stations.length" class="forecast-series-status" role="status">Loading weather stations…</p>
    <template v-if="selectedId !== null">
      <p v-if="observationStatus" class="forecast-series-status" role="status">{{ observationStatus }}</p>
      <div v-if="observation" class="forecast-station-observation">
        <div class="forecast-station-title"><strong>{{ observation.name }}</strong><span>Observed {{ observedAt }}</span></div>
        <div class="forecast-station-values">
          <div v-for="item in readings" :key="item.label"><span>{{ item.label }}</span><strong>{{ item.value }}</strong></div>
        </div>
        <p v-if="!readings.length">No measurement values are available for this observation.</p>
        <p>Latest station observation · Forecast below uses the station location and the nearest model grid cell.</p>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { Map, Marker } from 'maplibre-gl'
import { stationObsLatest } from '../schemas/station'
import type { StationObsLatest } from '../types/station'

const props = defineProps<{ map: Map; markerClass: typeof import('maplibre-gl').Marker; selectedId: number | null }>()
const emit = defineEmits<{ select: [station: { id: number; lat: number; lon: number }] }>()
const stations = shallowRef<StationObsLatest[]>([])
const listError = ref(false)
let markers: Marker[] = []
let request: AbortController | undefined
let timer: ReturnType<typeof setInterval> | undefined

const observation = computed(() => stations.value.find(station => station.id === props.selectedId))
const observationStatus = computed(() => {
  if (props.selectedId === null || observation.value) return ''
  return listError.value || stations.value.length
    ? 'Latest station observation is unavailable.'
    : 'Loading latest station observation…'
})

const observedAt = computed(() => {
  const value = observation.value?.obs.timestamp
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(date) + ' PHT'
    : 'time unavailable'
})
const readings = computed(() => {
  const obs = observation.value?.obs
  if (!obs) return []
  const items: [string, number | null | undefined, string, number][] = [
    ['Temperature', obs.temp, '°C', 1], ['Humidity', obs.rh, '%', 0], ['Wind speed', obs.wspd, 'm/s', 1],
    ['Wind direction', obs.wdir, '°', 0], ['Gust', obs.gust, 'm/s', 1], ['Pressure', obs.mslp, 'hPa', 0],
    ['Rain', obs.rain, 'mm', 1], ['24-hour rain', obs.rainAccum, 'mm', 1],
  ]
  return items.filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .map(([label, value, unit, digits]) => ({ label, value: `${value!.toFixed(digits)} ${unit}` }))
})
function clearMarkers() { markers.forEach(marker => marker.remove()); markers = [] }
async function loadStations() {
  if (request) return
  const controller = new AbortController()
  request = controller
  try {
    const response = await fetch('/api/stations/observations', { signal: controller.signal, cache: 'no-store' })
    if (!response.ok) throw new Error()
    const data: unknown = await response.json()
    if (!Array.isArray(data)) throw new Error()
    const parsed = data.map(item => stationObsLatest.safeParse(item)).filter(item => item.success).map(item => item.data)
      .filter(item => Number.isFinite(item.lat) && Number.isFinite(item.lon) && Math.abs(item.lat) <= 90 && Math.abs(item.lon) <= 180)
    if (controller.signal.aborted) return
    if (!parsed.length) throw new Error()
    stations.value = parsed
    listError.value = false
    clearMarkers()
    for (const station of parsed) {
      const button = document.createElement('button')
      button.type = 'button'; button.className = 'forecast-station-marker'
      button.setAttribute('aria-label', `Weather station: ${station.name}`)
      button.title = station.name
      button.addEventListener('click', event => { event.stopPropagation(); emit('select', { id: station.id, lat: station.lat, lon: station.lon }) })
      markers.push(new props.markerClass({ element: button, anchor: 'center' }).setLngLat([station.lon, station.lat]).addTo(props.map))
    }
  } catch {
    if (!controller.signal.aborted) listError.value = true
  } finally {
    request = undefined
  }
}
onMounted(() => {
  void loadStations()
  timer = setInterval(loadStations, 10 * 60 * 1000)
})
onBeforeUnmount(() => { request?.abort(); clearMarkers(); if (timer) clearInterval(timer) })
</script>
