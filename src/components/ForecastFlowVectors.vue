<template>
  <canvas ref="canvas" class="forecast-flow-canvas" aria-hidden="true"></canvas>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Map as ForecastMap } from 'maplibre-gl'
import { forecastViewportTiles } from '../lib/forecastRaster'
import { forecastPointVisible } from '../lib/forecastMapProvider'

const props = defineProps<{ map: ForecastMap; url: string; globe?: boolean; kind: 'wind' | 'current'; streamlines?: boolean }>()
const emit = defineEmits<{ unavailable: [value: boolean] }>()
const canvas = ref<HTMLCanvasElement>()
type VectorSample = [east: number, north: number] | null
type VectorTile = { size: number; samples: VectorSample[] }
type Vector = { lon: number; lat: number; east: number; north: number; speed: number; phase: number }
type Arrow = { x: number; y: number; dx: number; dy: number; length: number; strength: number; phase: number }

const tiles = new Map<string, Vector[]>()
let visibleKeys: string[] = []
let controller: AbortController | undefined
let context: CanvasRenderingContext2D | null = null
let reducedMotion: MediaQueryList
let animation = 0
let lastPaint = -Infinity
let needsProjection = true
let arrows: Arrow[] = []
let streamlines: { x: number; y: number }[][] = []

function tileVectors(tile: VectorTile, z: number, x: number, y: number): Vector[] {
  const { size, samples } = tile
  if (!Number.isInteger(size) || size < 1 || size > 32 || samples?.length !== size * size) {
    throw new Error('Invalid vector tile')
  }
  const count = 2 ** z
  const vectors: Vector[] = []
  samples.forEach((sample, index) => {
    if (!sample || !Number.isFinite(sample[0]) || !Number.isFinite(sample[1])) return
    const [east, north] = sample
    const speed = Math.hypot(east, north)
    if (speed < (props.kind === 'current' ? 0.03 : 0.6)) return
    const tileX = x + (index % size + 0.5) / size
    const tileY = y + (Math.floor(index / size) + 0.5) / size
    const lon = tileX / count * 360 - 180
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * tileY / count))) * 180 / Math.PI
    const phase = (tileX * 12.9898 + tileY * 78.233) % 1
    vectors.push({ lon, lat, east, north, speed, phase })
  })
  return vectors
}

async function updateTiles() {
  if (!context) return
  const zoom = Math.max(0, Math.min(12, Math.floor(props.map.getZoom())))
  const requests = forecastViewportTiles(props.map, zoom).map(({ x, y }) => ({
    x, y, key: props.url.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y)),
  }))
  const keys = requests.map(({ key }) => key)
  if (keys.length === visibleKeys.length && keys.every(key => visibleKeys.includes(key)) &&
      (controller || keys.every(key => tiles.has(key)))) return
  controller?.abort()
  const request = new AbortController()
  controller = request
  visibleKeys = keys
  projectNextFrame()

  // Limit concurrent requests while the speed raster is also loading tiles.
  const missing = requests.filter(({ key }) => !tiles.has(key))
  let cursor = 0
  async function fetchNext() {
    while (cursor < missing.length && !request.signal.aborted) {
      const { x, y, key } = missing[cursor++]
      try {
        const response = await fetch(key, { signal: request.signal, priority: 'low' })
        const vectors = response.status === 404 ? [] : response.ok
          ? tileVectors(await response.json(), zoom, x, y)
          : undefined
        if (vectors && !request.signal.aborted) {
          tiles.set(key, vectors)
          projectNextFrame()
        }
      } catch { /* Retry missing tiles on the next viewport update. */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, missing.length) }, fetchNext))
  if (request.signal.aborted) return
  controller = undefined
  emit('unavailable', keys.length > 0 && keys.every(key => !tiles.has(key)))
  for (const key of tiles.keys()) {
    if (tiles.size <= 64) break
    if (!keys.includes(key)) tiles.delete(key)
  }
}

function projectArrows(width: number, height: number) {
  const map = props.map
  const center = map.getCenter().lng
  arrows = []
  for (const key of visibleKeys) {
    for (const { lon, lat, east, north, speed, phase } of tiles.get(key) ?? []) {
      if (!forecastPointVisible(map, lon, lat, !!props.globe)) continue
      const longitude = lon + 360 * Math.round((center - lon) / 360)
      const { x, y } = map.project([longitude, lat])
      if (x < -20 || x > width + 20 || y < -20 || y > height + 20) continue
      // A short geographic displacement also accounts for camera pitch and bearing.
      const offset = 0.0001 / speed
      const tip = map.project([longitude + east * offset / Math.cos(lat * Math.PI / 180), lat + north * offset])
      const projected = Math.hypot(tip.x - x, tip.y - y)
      if (!projected) continue
      const strength = props.kind === 'current' ? speed * 20 : speed
      arrows.push({ x, y, dx: (tip.x - x) / projected, dy: (tip.y - y) / projected,
        length: Math.min(15, 6 + strength * 0.43), strength, phase })
    }
  }
  if (props.streamlines) {
    // Trace through the projected vector field only when the viewport changes.
    // Bins keep tracing bounded even when many tiles are visible.
    const cell = 32, bins = new Map<string, Arrow[]>()
    for (const arrow of arrows) {
      const key = `${Math.floor(arrow.x / cell)},${Math.floor(arrow.y / cell)}`
      const bin = bins.get(key) ?? []
      bin.push(arrow); bins.set(key, bin)
    }
    const direction = (x:number, y:number) => {
      const bx = Math.floor(x / cell), by = Math.floor(y / cell)
      let dx = 0, dy = 0, weight = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        for (const a of bins.get(`${bx + i},${by + j}`) ?? []) {
          const d2 = (a.x - x) ** 2 + (a.y - y) ** 2
          if (d2 > 40 ** 2) continue
          const w = 1 / Math.max(d2, 4)
          dx += a.dx * w; dy += a.dy * w; weight += w
        }
      }
      const length = Math.hypot(dx, dy)
      return weight && length > 1e-6 ? [dx / length, dy / length] : undefined
    }
    const occupied = new Set<string>()
    streamlines = []
    for (const seed of arrows) {
      const key = `${Math.floor(seed.x / 28)},${Math.floor(seed.y / 28)}`
      if (occupied.has(key)) continue
      occupied.add(key)
      const path = [{ x: seed.x, y: seed.y }]
      for (let step = 0; step < 8; step++) {
        const last = path[path.length - 1], vector = direction(last.x, last.y)
        if (!vector) break
        const next = { x: last.x + vector[0] * 5, y: last.y + vector[1] * 5 }
        if (next.x < 0 || next.x > width || next.y < 0 || next.y > height) break
        path.push(next)
      }
      if (path.length > 2) streamlines.push(path)
      if (streamlines.length >= 400) break
    }
  }
}

function projectNextFrame() {
  needsProjection = true
  if (!animation) animation = requestAnimationFrame(paint)
}

function resize() {
  projectNextFrame()
  void updateTiles()
}

function paint(now: number) {
  animation = 0
  const element = canvas.value
  if (!element || !context) return
  if (needsProjection || now - lastPaint >= 1000 / 30) {
    const width = element.clientWidth, height = element.clientHeight
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio)
    if (element.width !== pixelWidth || element.height !== pixelHeight) {
      element.width = pixelWidth
      element.height = pixelHeight
      needsProjection = true
    }
    if (needsProjection) projectArrows(width, height)
    needsProjection = false
    lastPaint = now
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, width, height)
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    const staticArrows = reducedMotion.matches
    if (props.streamlines) {
      for (const path of streamlines) {
        context.moveTo(path[0].x, path[0].y)
        for (const point of path.slice(1)) context.lineTo(point.x, point.y)
        const end = path[path.length - 1], prev = path[path.length - 2]
        const dx = (end.x - prev.x) / 5, dy = (end.y - prev.y) / 5
        context.moveTo(end.x - dx * 4 - dy * 2, end.y - dy * 4 + dx * 2)
        context.lineTo(end.x, end.y)
        context.lineTo(end.x - dx * 4 + dy * 2, end.y - dy * 4 - dx * 2)
      }
    } else for (const { x, y, dx, dy, length, strength, phase } of arrows) {
      // Grow and shrink at either end of a short downwind glide.
      const progress = (now * (0.00028 + Math.min(strength, 25) * 0.000014) + phase) % 1
      const travel = staticArrows ? 0 : (progress - 0.5) * 10
      const shaft = staticArrows ? length : length * Math.min(1, progress * 8, (1 - progress) * 8)
      if (shaft < 2) continue
      const endX = x + dx * (shaft / 2 + travel), endY = y + dy * (shaft / 2 + travel)
      const head = Math.min(3.6, shaft * 0.3)
      context.moveTo(endX - dx * shaft, endY - dy * shaft)
      context.lineTo(endX, endY)
      context.moveTo(endX - dx * head - dy * head * 0.55, endY - dy * head + dx * head * 0.55)
      context.lineTo(endX, endY)
      context.lineTo(endX - dx * head + dy * head * 0.55, endY - dy * head - dx * head * 0.55)
    }
    context.lineWidth = 2.35
    context.strokeStyle = 'rgba(13, 34, 55, 0.49)'
    context.stroke()
    context.lineWidth = 1.1
    context.strokeStyle = 'rgba(248, 255, 255, 0.82)'
    context.stroke()
  }
  if (!props.streamlines && arrows.length && !reducedMotion.matches) animation = requestAnimationFrame(paint)
}

watch(() => props.url, () => {
  emit('unavailable', false)
  void updateTiles()
})
onMounted(() => {
  context = canvas.value?.getContext('2d') ?? null
  if (!context) { emit('unavailable', true); return }
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.addEventListener('change', projectNextFrame)
  props.map.on('move', projectNextFrame)
  props.map.on('moveend', updateTiles)
  props.map.on('resize', resize)
  void updateTiles()
})
onBeforeUnmount(() => {
  controller?.abort()
  cancelAnimationFrame(animation)
  reducedMotion?.removeEventListener('change', projectNextFrame)
  props.map.off('move', projectNextFrame)
  props.map.off('moveend', updateTiles)
  props.map.off('resize', resize)
})
</script>
