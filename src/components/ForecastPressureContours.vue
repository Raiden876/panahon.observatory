<template>
  <canvas ref="canvas" class="forecast-flow-canvas" aria-hidden="true"></canvas>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Map as ForecastMap } from 'maplibre-gl'
import { forecastViewportTiles } from '../lib/forecastRaster'
import { forecastPointVisible } from '../lib/forecastMapProvider'

const props = defineProps<{ map: ForecastMap; url: string; globe?: boolean }>()
const emit = defineEmits<{ unavailable: [value: boolean] }>()
const canvas = ref<HTMLCanvasElement>()
type Contour = [level: number, coordinates: [longitude: number, latitude: number][]]
type Centre = [kind: 'H' | 'L', value: number, longitude: number, latitude: number]
type PressureTile = { lines: Contour[]; centres: Centre[] }
const cache = new Map<string, PressureTile>()
let visible: string[] = []
let request: AbortController | undefined
let context: CanvasRenderingContext2D | null = null
let frame = 0

function scheduleDraw() {
  if (!frame) frame = requestAnimationFrame(draw)
}

function draw() {
  frame = 0
  if (!context || !canvas.value) return
  const element = canvas.value
  const width = element.clientWidth, height = element.clientHeight
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio)
  if (element.width !== pixelWidth) element.width = pixelWidth
  if (element.height !== pixelHeight) element.height = pixelHeight
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)
  context.lineCap = 'round'
  context.lineJoin = 'round'

  const center = props.map.getCenter().lng
  const lines = new Path2D()
  const labels: { x: number; y: number; value: number }[] = []
  const centres: { x: number; y: number; kind: Centre[0]; value: number }[] = []
  for (const tile of visible) {
    const data = cache.get(tile)
    if (!data) continue
    for (const [level, coordinates] of data.lines) {
      if (coordinates.length < 2) continue
      const offset = 360 * Math.round((center - coordinates[Math.floor(coordinates.length / 2)][0]) / 360)
      let previous: { x: number; y: number } | undefined
      let distance = 0
      for (const [longitude, latitude] of coordinates) {
        if (!forecastPointVisible(props.map, longitude, latitude, !!props.globe)) { previous = undefined; distance = 0; continue }
        const point = props.map.project([longitude + offset, latitude])
        if (previous) {
          lines.lineTo(point.x, point.y)
          distance += Math.hypot(point.x - previous.x, point.y - previous.y)
          if (distance >= 180) { labels.push({ ...point, value: level }); distance = 0 }
        } else lines.moveTo(point.x, point.y)
        previous = point
      }
    }
    for (const [kind, value, longitude, latitude] of data.centres) {
      if (!forecastPointVisible(props.map, longitude, latitude, !!props.globe)) continue
      const offset = 360 * Math.round((center - longitude) / 360)
      centres.push({ ...props.map.project([longitude + offset, latitude]), kind, value })
    }
  }
  context.lineWidth = 2.3
  context.strokeStyle = 'rgba(12, 30, 48, 0.48)'
  context.stroke(lines)
  context.lineWidth = 1
  context.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  context.stroke(lines)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  const occupied: { x: number; y: number }[] = []
  const place = (x: number, y: number, gap: number) => {
    if (x < 20 || y < 20 || x > width - 20 || y > height - 20 || occupied.some(p => Math.hypot(p.x - x, p.y - y) < gap)) return false
    occupied.push({ x, y }); return true
  }
  for (const centre of centres) {
    if (!place(centre.x, centre.y, 90)) continue
    context.strokeStyle = '#fff'
    context.fillStyle = centre.kind === 'H' ? '#164aab' : '#b5232d'
    context.lineWidth = 4
    context.font = 'bold 17px sans-serif'
    context.strokeText(centre.kind, centre.x, centre.y - 6)
    context.fillText(centre.kind, centre.x, centre.y - 6)
    context.font = 'bold 11px sans-serif'
    context.strokeText(String(centre.value), centre.x, centre.y + 9)
    context.fillText(String(centre.value), centre.x, centre.y + 9)
  }
  context.font = '600 11px sans-serif'
  context.lineWidth = 3
  context.strokeStyle = 'rgba(12, 30, 48, 0.85)'
  context.fillStyle = '#fff'
  for (const label of labels) {
    if (!place(label.x, label.y, 100)) continue
    context.strokeText(String(label.value), label.x, label.y)
    context.fillText(String(label.value), label.x, label.y)
  }
}

async function refresh() {
  scheduleDraw()
  if (!context) return
  const zoom = Math.max(1, Math.min(6, Math.floor(props.map.getZoom())))
  const tiles = forecastViewportTiles(props.map, zoom).slice(0, 24).map(({ x, y }) =>
    props.url.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y)),
  )
  if (tiles.length === visible.length && tiles.every(url => visible.includes(url)) &&
      (request || tiles.every(url => cache.has(url)))) return
  request?.abort()
  const pending = new AbortController()
  request = pending
  visible = tiles
  let cursor = 0
  const missing = tiles.filter(url => !cache.has(url))
  const fetchNext = async () => {
    while (cursor < missing.length && !pending.signal.aborted) {
      const url = missing[cursor++]
      try {
        const response = await fetch(url, { signal: pending.signal, priority: 'low' })
        if (!response.ok) continue
        const data = await response.json() as PressureTile
        if (!pending.signal.aborted && Array.isArray(data.lines) && Array.isArray(data.centres)) {
          cache.set(url, data)
          scheduleDraw()
        }
      } catch { /* Retry missing contours at the next viewport update. */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, missing.length) }, fetchNext))
  if (pending.signal.aborted) return
  request = undefined
  emit('unavailable', tiles.length > 0 && tiles.every(url => !cache.has(url)))
  for (const url of cache.keys()) {
    if (cache.size <= 48) break
    if (!tiles.includes(url)) cache.delete(url)
  }
}

watch(() => props.url, refresh)
onMounted(() => {
  context = canvas.value?.getContext('2d') ?? null
  if (!context) { emit('unavailable', true); return }
  props.map.on('move', scheduleDraw)
  props.map.on('moveend', refresh)
  props.map.on('resize', refresh)
  void refresh()
})
onBeforeUnmount(() => {
  request?.abort()
  cancelAnimationFrame(frame)
  props.map.off('move', scheduleDraw)
  props.map.off('moveend', refresh)
  props.map.off('resize', refresh)
})
</script>
