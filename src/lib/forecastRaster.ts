import type { Map as ForecastMap } from 'maplibre-gl'

export const forecastTileSize = 256
export const forecastPrefetchGraceMs = 250

export function addForecastRaster(map: ForecastMap, id: string, url: string, maxZoom: number, discrete: boolean) {
  map.addSource(id, { type: 'raster', tiles: [url], tileSize: forecastTileSize, maxzoom: maxZoom })
  map.addLayer({
    id,
    type: 'raster',
    source: id,
    paint: {
      // Load the incoming frame while the outgoing frame remains visible.
      'raster-opacity': 0.001,
      'raster-opacity-transition': { duration: 0 },
      'raster-fade-duration': 0,
      'raster-resampling': discrete ? 'nearest' : 'linear',
    },
  }, 'forecast-coastline-halo')
}

export function removeForecastRaster(map: ForecastMap, id: string) {
  if (map.getLayer(id)) map.removeLayer(id)
  if (map.getSource(id)) map.removeSource(id)
}

/** Keep two previously viewed frames ready to compare in the same viewport. */
export function createForecastRasterCache() {
  const layers = new Map<string, string>()

  return {
    take(map: ForecastMap, key: string) {
      const id = layers.get(key)
      if (!id) return
      layers.delete(key)
      if (!map.isMoving() && map.getLayer(id) && map.getSource(id) && map.isSourceLoaded(id)) return id
      removeForecastRaster(map, id)
    },
    retain(map: ForecastMap, key: string, id: string) {
      if (map.isMoving() || !map.getSource(id) || !map.isSourceLoaded(id)) {
        removeForecastRaster(map, id)
        return
      }
      map.setPaintProperty(id, 'raster-opacity', 0)
      const duplicate = layers.get(key)
      if (duplicate && duplicate !== id) removeForecastRaster(map, duplicate)
      layers.delete(key)
      layers.set(key, id)
      if (layers.size > 2) {
        const [oldKey, oldId] = layers.entries().next().value!
        removeForecastRaster(map, oldId)
        layers.delete(oldKey)
      }
    },
    clear(map: ForecastMap) {
      for (const id of layers.values()) removeForecastRaster(map, id)
      layers.clear()
    },
  }
}

type Viewport = Pick<ForecastMap, 'getZoom' | 'getBounds'>

/** Raster sources round camera zoom and use 256px tiles in a 512px world. */
export function forecastTileZoom(cameraZoom: number, maxZoom: number) {
  return Math.max(0, Math.min(maxZoom, Math.round(cameraZoom + Math.log2(512 / forecastTileSize))))
}

export function forecastTileUrls(map: Viewport, template: string, maxZoom: number) {
  const zoom = forecastTileZoom(map.getZoom(), maxZoom)
  return forecastViewportTiles(map, zoom).slice(0, 16).map(({ x, y }) =>
    template.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y)),
  )
}

export function forecastViewportTiles(map: Pick<Viewport, 'getBounds'>, zoom: number) {
  const count = 2 ** zoom
  const bounds = map.getBounds()
  const west = bounds.getWest()
  const east = bounds.getEast()
  const tileX = (lng: number) => Math.floor((lng + 180) / 360 * count)
  const tileY = (lat: number) => {
    const radians = Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI / 180
    const y = Math.floor((1 - Math.asinh(Math.tan(radians)) / Math.PI) * count / 2)
    return Math.max(0, Math.min(count - 1, y))
  }
  const minX = tileX(west)
  const maxX = Math.min(minX + count - 1, tileX(east < west ? east + 360 : east))
  const minY = tileY(bounds.getNorth())
  const maxY = tileY(bounds.getSouth())
  const centerX = (minX + maxX) / 2
  const centerY = (minY + maxY) / 2
  const tiles: Array<{ x: number; y: number; distance: number }> = []

  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      tiles.push({ x: ((x % count) + count) % count, y, distance: (x - centerX) ** 2 + (y - centerY) ** 2 })
    }
  }
  return tiles.sort((a, b) => a.distance - b.distance)
}

export async function prefetchForecastTiles(urls: string[], signal: AbortSignal) {
  // A wrapped world can put the same tile in the viewport more than once.
  const uniqueUrls = [...new Set(urls)]
  let cursor = 0
  const fetchNext = async () => {
    while (cursor < uniqueUrls.length && !signal.aborted) {
      try {
        const response = await fetch(uniqueUrls[cursor++], { cache: 'force-cache', signal, priority: 'low' })
        const reader = response.body?.getReader()
        if (reader) {
          try {
            // Fill the HTTP cache without allocating another complete tile in JavaScript.
            while (!(await reader.read()).done) { /* Discard each chunk. */ }
          } finally {
            reader.releaseLock()
          }
        }
      } catch { /* The map can retry visible tiles. */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, uniqueUrls.length) }, fetchNext))
}
