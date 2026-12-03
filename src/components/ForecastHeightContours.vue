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
type HeightContour = [height: number, coordinates: [longitude: number, latitude: number][]]
const cache = new Map<string, HeightContour[]>()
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
  const major = new Path2D(), minor = new Path2D()
  const labels: { x: number; y: number; value: number }[] = []
  for (const tile of visible) {
    for (const [level, coordinates] of cache.get(tile) ?? []) {
      if (coordinates.length < 2) continue
      const path = level % 60 === 0 ? major : minor
      const offset = 360 * Math.round((center - coordinates[Math.floor(coordinates.length / 2)][0]) / 360)
      let previous: { x: number; y: number } | undefined
      let distance = 0
      for (const [longitude, latitude] of coordinates) {
        if (!forecastPointVisible(props.map, longitude, latitude, !!props.globe)) { previous = undefined; distance = 0; continue }
        const { x, y } = props.map.project([longitude + offset, latitude])
        if (!previous) path.moveTo(x, y)
        else path.lineTo(x, y)
        if (previous && level % 60 === 0) {
          distance += Math.hypot(x - previous.x, y - previous.y)
          if (distance >= 180) { labels.push({ x, y, value: level }); distance = 0 }
        }
        previous = { x, y }
      }
    }
  }
  context.lineWidth = 0.85
  context.strokeStyle = 'rgba(246, 251, 255, 0.52)'
  context.stroke(minor)
  context.lineWidth = 2.4
  context.strokeStyle = 'rgba(19, 37, 57, 0.38)'
  context.stroke(major)
  context.lineWidth = 1.25
  context.strokeStyle = 'rgba(250, 253, 255, 0.90)'
  context.stroke(major)
  context.font = '600 11px sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineWidth = 3
  context.strokeStyle = 'rgba(12, 30, 48, 0.85)'
  context.fillStyle = '#fff'
  const placed: { x: number; y: number }[] = []
  for (const label of labels) {
    if (label.x < 20 || label.y < 20 || label.x > width - 20 || label.y > height - 20 ||
        placed.some(point => Math.hypot(point.x - label.x, point.y - label.y) < 100)) continue
    placed.push(label)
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
        const { lines } = await response.json() as { lines: HeightContour[] }
        if (!pending.signal.aborted && Array.isArray(lines)) {
          cache.set(url, lines)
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
