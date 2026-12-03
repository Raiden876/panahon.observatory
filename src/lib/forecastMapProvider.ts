import type { LineLayerSpecification, Map as ForecastMap, MapOptions, StyleSpecification } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { MAPBOX_BASEMAP_STYLE } from './mapboxConfig'

type ForecastMapLibrary = Pick<typeof import('maplibre-gl'), 'Map' | 'Marker'>
export type ForecastCamera = Pick<MapOptions, 'center' | 'zoom' | 'bearing' | 'pitch'>

export const defaultForecastOpacity = 90
export const forecastCompactQuery = '(max-width: 700px)'
export const forecastHomeView = { center: [123, 13] as [number, number], zoom: 4.8, bearing: 0, pitch: 0 }
export const forecastWaterColor = '#b7b3aa'
const forecastLandColor = '#eeece5'
const forecastCameraDuration = 200

export function createForecastCameraControls() {
  let targetZoom: number | undefined

  return {
    zoom(map: ForecastMap | undefined, step: -1 | 1) {
      if (!map) return
      // Reverse or repeat a button press relative to the destination, even
      // when the current zoom is still between two levels.
      const from = targetZoom ?? map.getZoom()
      const target = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), from + step))
      if (target === from) return
      targetZoom = target
      map.zoomTo(target, { duration: forecastCameraDuration, easeId: 'forecast-zoom' })
    },
    reset(map: ForecastMap | undefined) {
      targetZoom = undefined
      map?.easeTo({ ...forecastHomeView, duration: forecastCameraDuration })
    },
    clear() {
      targetZoom = undefined
    },
  }
}

export function forecastCamera(map: ForecastMap): ForecastCamera {
  return { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }
}

const coastlineSource = {
  type: 'geojson' as const,
  data: '/coastline.geojson?v=ne-10m-3',
  tolerance: 0.05,
  maxzoom: 14,
  attribution: 'Natural Earth',
}
const coastlineHalo: LineLayerSpecification = {
  id: 'forecast-coastline-halo',
  type: 'line',
  source: 'forecast-coastline',
  paint: { 'line-color': '#f5fbff', 'line-width': 1.5, 'line-opacity': 0.42 },
}
const coastlineLine: LineLayerSpecification = {
  id: 'forecast-coastline',
  type: 'line',
  source: 'forecast-coastline',
  layout: { 'line-join': 'round', 'line-cap': 'round' },
  paint: {
    'line-color': '#142f41',
    'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.55, 8, 1, 12, 1.35],
    'line-opacity': 0.85,
  },
}

export async function loadForecastMap(token?: string) {
  if (token?.startsWith('pk.')) {
    const [module] = await Promise.all([import('mapbox-gl'), import('mapbox-gl/dist/mapbox-gl.css')])
    return { library: module.default as unknown as ForecastMapLibrary, isMapbox: true }
  }
  const [library] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')])
  library.setWorkerUrl(maplibreWorkerUrl)
  return { library: library as ForecastMapLibrary, isMapbox: false }
}

export function forecastMapOptions(container: HTMLElement, token: string | undefined, minimumZoom: number, camera: ForecastCamera = forecastHomeView): MapOptions {
  const isMapbox = !!token?.startsWith('pk.')
  const fallback: StyleSpecification = {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
      },
      'forecast-coastline': coastlineSource,
    },
    layers: [
      { id: 'forecast-background', type: 'background', paint: { 'background-color': forecastWaterColor } },
      {
        id: 'osm',
        type: 'raster',
        source: 'osm',
        paint: { 'raster-saturation': -1, 'raster-brightness-min': 0.12, 'raster-contrast': -0.12 },
      },
      coastlineHalo,
      coastlineLine,
    ],
  }
  return {
    container,
    ...camera,
    renderWorldCopies: true,
    minZoom: minimumZoom,
    maxTileCacheSize: 64,
    style: isMapbox ? MAPBOX_BASEMAP_STYLE : fallback,
    maxZoom: 12,
    ...(isMapbox ? { accessToken: token, projection: 'mercator' } : {}),
  } as MapOptions
}

/** Use neutral geography beneath the forecast and keep boundaries and labels above it. */
export function ensureForecastCoastline(map: ForecastMap) {
  const layers = typeof map.getStyle === 'function' ? map.getStyle()?.layers ?? [] : []
  const geographicLabels = new Set(['settlement-label', 'settlement-subdivision-label', 'state-label', 'country-label', 'water-line-label', 'water-point-label'])
  const navigation = /^(road-|bridge-|tunnel-|ferry|aerialway|aeroway|building-outline|land-structure-line|pitch-outline|golf-)/
  for (const layer of layers) {
    if (layer.type === 'background') {
      map.setPaintProperty(layer.id, 'background-color', forecastLandColor)
    }
    if (layer.type === 'fill') {
      const sourceLayer = layer['source-layer']
      if (layer.id === 'water' || sourceLayer === 'water') {
        map.setPaintProperty(layer.id, 'fill-color', forecastWaterColor)
      } else if (sourceLayer === 'landuse' || sourceLayer === 'landcover') {
        map.setPaintProperty(layer.id, 'fill-color', forecastLandColor)
      }
    }
    if ((layer.type === 'symbol' && !geographicLabels.has(layer.id)) || (layer.type === 'line' && navigation.test(layer.id))) {
      map.setLayoutProperty(layer.id, 'visibility', 'none')
    }
    if (layer.type === 'symbol' && geographicLabels.has(layer.id)) {
      map.setPaintProperty(layer.id, 'text-color', '#142d3e')
      map.setPaintProperty(layer.id, 'text-halo-color', 'rgba(248, 252, 255, 0.93)')
      map.setPaintProperty(layer.id, 'text-halo-width', 1.35)
      map.setPaintProperty(layer.id, 'text-halo-blur', 0.3)
    }
    if (layer.type === 'line' && layer.id.startsWith('admin-')) {
      if (layer.id === 'admin-0-boundary-bg') {
        map.setLayoutProperty(layer.id, 'visibility', 'none')
        continue
      }
      const national = layer.id.startsWith('admin-0-')
      map.setPaintProperty(layer.id, 'line-color', '#243d50')
      map.setPaintProperty(layer.id, 'line-opacity', national ? 0.75 : 0.6)
      map.setPaintProperty(layer.id, 'line-width', national
        ? ['interpolate', ['linear'], ['zoom'], 3, 0.7, 8, 1, 12, 1.2]
        : ['interpolate', ['linear'], ['zoom'], 3, 0.3, 8, 0.45, 12, 0.65])
    }
  }
  const before = layers.find(layer => layer.type === 'line' && layer.id.startsWith('admin-'))?.id
    ?? layers.find(layer => layer.type === 'symbol')?.id
  if (!map.getSource('forecast-coastline')) map.addSource('forecast-coastline', coastlineSource)
  if (!map.getLayer('forecast-coastline-halo')) map.addLayer(coastlineHalo, before)
  if (!map.getLayer('forecast-coastline')) map.addLayer(coastlineLine, before)
}

export type ForecastProjection = 'mercator' | 'globe'

/** Switch projection without disturbing the selected forecast or raster layers. */
export function createForecastProjectionController() {
  let flatCamera: ForecastCamera | undefined
  return {
    change(map: ForecastMap, container: HTMLElement, isMapbox: boolean, projection: ForecastProjection) {
      if (projection === 'globe') flatCamera = forecastCamera(map)
      const target = map as unknown as { setProjection(value: unknown): unknown }
      map.setMinZoom(0)
      target.setProjection(isMapbox ? projection : { type: projection })
      if (projection === 'globe') {
        const size = Math.max(1, Math.min(container.clientWidth, container.clientHeight))
        const zoom = Math.max(0, Math.min(1.5, Math.log2(size * Math.PI / 512)))
        map.easeTo({ zoom, pitch: 0, duration: 400 })
      } else {
        map.setMinZoom(Math.max(0, Math.min(12, Math.log2(container.clientWidth / 512))))
        if (flatCamera) map.easeTo({ ...flatCamera, duration: 400 })
      }
    },
    restore(map: ForecastMap, isMapbox: boolean, projection: ForecastProjection) {
      if (projection === 'globe') {
        map.setMinZoom(0)
        ;(map as unknown as { setProjection(value: unknown): unknown }).setProjection(isMapbox ? 'globe' : { type: 'globe' })
      }
    },
  }
}

/** Suppress canvas annotations on the hidden hemisphere of a zoomed-out globe. */
export function forecastPointVisible(map: Pick<ForecastMap, 'getCenter' | 'getZoom'>, longitude: number, latitude: number, globe: boolean) {
  if (!globe || map.getZoom() >= 6) return true
  const center = map.getCenter(), radians = Math.PI / 180
  const lat = latitude * radians, centerLat = center.lat * radians
  return Math.sin(lat) * Math.sin(centerLat) + Math.cos(lat) * Math.cos(centerLat) * Math.cos((longitude - center.lng) * radians) > 0
}
