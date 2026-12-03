<template>
  <main class="forecast-explorer">
    <header class="forecast-header">
      <div>
        <h1>Renewable Resources</h1>
        <p>Wind, solar and ocean resource forecasts</p>
      </div>
      <div class="forecast-header-actions">
        <div class="forecast-run" v-if="selected">
          <span class="forecast-run-dot" aria-hidden="true"></span>
          <div>
            <strong>{{ temporalLabel }}</strong>
            <small>{{ selected.id === 'wave-flux' ? 'Retrieved' : 'Initialized' }} {{ formatUtc(selected.initialized_utc) }}</small>
          </div>
        </div>
        <ForecastModelInfo />
      </div>
    </header>

    <nav class="forecast-tabs forecast-view-nav model-tabs" aria-label="Select forecast">
      <button type="button" @click="emit('select-model', 'sfno')">Atmosphere</button>
      <button type="button" @click="emit('select-model', 'glonet')">Ocean</button>
      <button type="button" class="active" aria-current="page">Renewables</button>
    </nav>

    <section class="forecast-workspace" aria-label="Renewable resource map">
      <div ref="container" class="forecast-map" aria-label="Map of renewable resources"></div>
      <ForecastMapTools v-model:visible="overlayVisible" v-model:opacity="overlayOpacity" :projection="projection" :ready="mapReady" @projection="changeProjection"
        @zoom-in="cameraControls.zoom(map, 1)" @zoom-out="cameraControls.zoom(map, -1)" @reset-view="cameraControls.reset(map)" />

      <ForecastLayerPicker ref="layerPicker" :label="selected?.label">
          <p v-if="loading" class="forecast-panel-note">Checking available forecasts…</p>
          <p v-else-if="!products.length" class="forecast-panel-note">{{ error || 'No renewable products are available yet.' }}</p>
          <template v-else>
            <div class="forecast-layer-list">
              <button v-for="product in products" :key="product.id" type="button" class="forecast-layer"
                :class="{ selected: productId === product.id }" :aria-pressed="productId === product.id" @click="chooseProduct(product.id)">
                <span class="forecast-icon layer-icon" :class="icons[product.id] || 'i-mdi-waves'" aria-hidden="true"></span>
                <span class="forecast-layer-name">{{ product.label }}</span>
                <small>{{ product.unit }}</small>
                <span v-if="productId === product.id" class="forecast-icon layer-check i-mdi-check" aria-hidden="true"></span>
              </button>
            </div>
          </template>
      </ForecastLayerPicker>

      <div class="forecast-map-feedback">
        <p v-if="mapError || (error && products.length)" class="forecast-surface forecast-notice" role="status">{{ mapError || error }}</p>
        <div v-if="pointLocation && legendLayer" class="forecast-surface forecast-point" role="region" aria-label="Selected location">
          <div class="forecast-point-heading">
            <span class="forecast-icon i-mdi-map-marker-outline" aria-hidden="true"></span>
            <span>{{ pointLocation.lat.toFixed(3) }}°, {{ pointLocation.lon.toFixed(3) }}°</span>
            <button class="forecast-icon-button" type="button" aria-label="Close selected location" title="Close selected location" @click="clearLocation">
              <span class="forecast-icon i-mdi-close" aria-hidden="true"></span>
            </button>
          </div>
          <p>{{ legendLayer.label }}</p>
          <strong>{{ pointValue }}</strong>
          <small v-if="renderedProduct">Displayed forecast · Frame {{ (renderedFrame ?? 0) + 1 }}</small>
        </div>
        <p v-else-if="selected && !mapError" class="forecast-surface forecast-map-hint">
          <span class="forecast-icon i-mdi-map-marker-outline" aria-hidden="true"></span>
          <span>Select a location for its forecast</span>
        </p>
      </div>

      <div class="forecast-bottom">
        <ForecastTimeline v-model="frame" :max="Math.max(0, (selected?.times.length ?? 1) - 1)" :disabled="!selected" :playing="playing"
          :valid-time="timeLabel || 'Select an available forecast'" :frame-label="selected?.times.length ? `${frame + 1} / ${selected.times.length}` : undefined"
          :status="frameStatus" :cadence="selected ? 'Native forecast times · Philippine time' : undefined" :loading="frameLoading && overlayVisible"
          @toggle-play="playing = !playing" @step="stepForecast"
          @begin-scrub="beginScrub" @scrub="pauseForScrub" @end-scrub="endScrub" />
        <ForecastLegend v-if="legendLayer" :layer="legendLayer" :overlay-visible="rasterOpacity > 0"
          :summary="forecastLayerSummary('renewables', legendLayer.id, legendLayer.label)" :description="legendLayer.description"
          :context="temporalLabels[legendLayer.temporal] ? `Forecast · ${temporalLabels[legendLayer.temporal]}` : 'Forecast'"
          :ocean="marineLegend" />
      </div>
    </section>
    <footer class="forecast-credit">
      <span>Research resource screening · Use site-specific assessments for feasibility.</span>
      <span>Ocean and wave data © EU Copernicus Marine Service</span>
    </footer>
  </main>
</template>
<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue'
import ForecastModelInfo from './ForecastModelInfo.vue'
import ForecastLayerPicker from './ForecastLayerPicker.vue'
import ForecastLegend from './ForecastLegend.vue'
import ForecastMapTools from './ForecastMapTools.vue'
import ForecastTimeline from './ForecastTimeline.vue'
import type { MapSourceDataEvent, Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl'
import { loadForecastMap, forecastMapOptions, ensureForecastCoastline, createForecastCameraControls, createForecastProjectionController, type ForecastProjection, defaultForecastOpacity, forecastCamera, type ForecastCamera } from '../lib/forecastMapProvider'
import { addForecastRaster, createForecastRasterCache, forecastPrefetchGraceMs, forecastTileUrls, forecastTileZoom, prefetchForecastTiles, removeForecastRaster } from '../lib/forecastRaster'
import { forecastLayerSummary } from '../lib/forecastLayerDescriptions'
const props=defineProps<{mapboxToken?:string}>()
const usesMapbox=computed(()=>!!props.mapboxToken?.startsWith('pk.'))

const emit = defineEmits<{ (e:'select-model', model:string):void }>()
type Product = { id:string; label:string; min:number; max:number; palette:string; color_stops?: { position: number; color: string }[]; unit:string; description:string; temporal:string; initialized_utc:string; times:string[]; interval_starts:string[]|null; version:string }
const container=ref<HTMLElement|null>(null), products=shallowRef<Product[]>([]), productId=ref(''), frame=ref(0), loading=ref(true), error=ref(''), mapError=ref(''), playing=ref(false)
let useWebp = false
const icons: Record<string, string> = {
  'wind-density': 'i-mdi-weather-windy',
  'wind-generation': 'i-mdi-wind-turbine',
  'wind-capacity': 'i-mdi-wind-turbine',
  'solar-yield': 'i-mdi-solar-power-variant-outline',
  'otec-surface': 'i-mdi-thermometer',
  'otec-deep': 'i-mdi-thermometer',
  'otec-persistence': 'i-mdi-thermometer',
  'otec-difference': 'i-mdi-thermometer',
  'ocean-current': 'i-mdi-waves-arrow-right',
}
const layerPicker = ref<InstanceType<typeof ForecastLayerPicker>>()
function chooseProduct(id: string) {
  productId.value = id
  layerPicker.value?.selectionMade()
}
const mapReady = ref(false)
const projection = ref<ForecastProjection>('mercator')
const projectionController = createForecastProjectionController()
const overlayVisible = ref(true)
const overlayOpacity = ref(defaultForecastOpacity)
const rasterOpacity = computed(() => overlayVisible.value ? overlayOpacity.value / 100 : 0)
const frameLoading = ref(false)
const renderedFrame = ref<number>()
const renderedProduct = shallowRef<Product>()
const pointLocation = ref<{ lat: number; lon: number }>()
const pointValue = ref('')
let pointMarker: MapLibreMarker | undefined
let pointRequest: AbortController | undefined
let pointRequestKey = ''
const rasterCache = createForecastRasterCache()
const cameraControls = createForecastCameraControls()
const rasterMaxZoom = 6
const selected=computed(()=>products.value.find(p=>p.id===productId.value))
const legendLayer = computed(() => renderedProduct.value ?? selected.value)
const marineLegend = computed(() => {
  const id = legendLayer.value?.id
  return id === 'ocean-current' || id === 'wave-flux' || !!id?.startsWith('otec-')
})
const temporalLabels: Record<string,string>={interval_mean:'Interval mean',daily:'Daily forecast',forecast_window:'Full forecast window',instantaneous:'Instantaneous'}
const temporalLabel=computed(()=>temporalLabels[selected.value?.temporal || ''] || 'Forecast')
const manilaTime = new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const format=(s:string)=>manilaTime.format(new Date(s))+' PHT'
const formatUtc=(s:string)=>format(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : s+'Z')
const timeLabel=computed(()=>{ const p=selected.value; if(!p) return ''; const end=p.times[frame.value]; if(!end) return ''; if(p.temporal==='forecast_window') return `Forecast window ending ${format(end)}`; const start=p.interval_starts?.[frame.value]; return start ? `${format(start)} – ${format(end)} mean` : format(end) })
const frameStatus = computed(() => {
  if (!selected.value || !overlayVisible.value) return ''
  const mapFrame = renderedFrame.value === undefined ? '' : renderedProduct.value?.id === selected.value.id
    ? `On map frame ${renderedFrame.value + 1}`
    : `On map ${renderedProduct.value?.label}`
  if (!frameLoading.value) return mapFrame
  const loadingFrame = `Loading frame ${frame.value + 1}`
  return mapFrame ? `${loadingFrame} · ${mapFrame}` : loadingFrame
})
function cancelPointRequest() {
  if (!pointRequest) return
  pointRequest.abort()
  pointRequest = undefined
  pointRequestKey = ''
}
function clearLocation() {
  cancelPointRequest()
  pointRequestKey = ''
  pointMarker?.remove()
  pointMarker = undefined
  pointLocation.value = undefined
  pointValue.value = ''
}
async function updatePoint() {
  const location = pointLocation.value
  const product = renderedProduct.value
  const index = renderedFrame.value
  if (!location || !viewActive) return
  if (!product || index === undefined || !map) {
    cancelPointRequest()
    pointRequestKey = ''
    pointValue.value = 'Loading…'
    return
  }

  const key = `${product.id}:${product.version}:${index}:${location.lat}:${location.lon}`
  if (pointRequestKey === key) return
  cancelPointRequest()
  const request = new AbortController()
  pointRequest = request
  pointRequestKey = key
  pointValue.value = 'Loading…'
  const z = forecastTileZoom(map.getZoom(), rasterMaxZoom)
  const params = new URLSearchParams({ lat: String(location.lat), lon: String(location.lon), z: String(z) })
  try {
    const response = await fetch(`/api/renewables/point/${product.id}/${index}?${params}`, { signal: request.signal, cache: 'no-store' })
    if (!response.ok) throw new Error('Point request failed')
    const { value, unit } = await response.json()
    if (request.signal.aborted) return
    if (typeof value !== 'number') pointValue.value = 'No data at this location'
    else pointValue.value = `${value.toLocaleString('en-PH', { maximumFractionDigits: 3 })} ${unit || product.unit}`
  } catch {
    if (!request.signal.aborted) pointValue.value = 'Value unavailable'
  } finally {
    if (pointRequest === request) pointRequest = undefined
  }
}
function stepForecast(direction: -1 | 1) {
  pauseForScrub()
  frame.value = Math.max(0, Math.min((selected.value?.times.length ?? 1) - 1, frame.value + direction))
}
let map:MapLibreMap|undefined, ready=false, active=true, viewActive=true, current='', pending='', rasterSequence=0, refreshing=false
let savedCamera: ForecastCamera | undefined
let mapGeneration = 0
let pendingCleanup:(()=>void)|undefined, warmAbort:AbortController|undefined, warmKey='', warmPromise:Promise<void>|undefined, lastRenderedAt=0
let scrubActive=false, scrubRenderAt=0, scrubRenderTimer:ReturnType<typeof setTimeout>|undefined, requestedRasterKey='', displayedRasterKey=''
const PLAYBACK_FRAME_MS=1500
const SCRUB_RENDER_INTERVAL_MS=200
const FRAME_TILE_TIMEOUT_MS=10000
function tileTemplate(p:Product, index:number) {
  const format = useWebp ? '&format=webp' : ''
  return `${window.location.origin}/api/renewables/tiles/${p.id}/${index}/{z}/{x}/{y}.png?v=${encodeURIComponent(p.version)}&r=6-unified${format}`
}
function cancelWarm() { warmAbort?.abort(); warmAbort=undefined; warmKey=''; warmPromise=undefined }
function warmNext():Promise<void> {
  const p=selected.value, m=map
  if(!p || !m || p.times.length<2 || typeof m.getBounds!=='function') return Promise.resolve()
  const index=(frame.value+1)%p.times.length
  const urls=forecastTileUrls(m,tileTemplate(p,index),rasterMaxZoom)
  const key=urls.join(',')
  if(key===warmKey) return warmPromise ?? Promise.resolve()
  cancelWarm(); const controller=new AbortController(); warmAbort=controller; warmKey=key
  warmPromise=prefetchForecastTiles(urls,controller.signal)
  return warmPromise
}
let refreshTimer:ReturnType<typeof setInterval>|undefined, retryTimer:ReturnType<typeof setTimeout>|undefined, playTimer:ReturnType<typeof setTimeout>|undefined
function cancelPlaybackTimer() {
  if (playTimer !== undefined) clearTimeout(playTimer)
  playTimer=undefined
}
function schedulePlayback() {
  cancelPlaybackTimer()
  if(!playing.value || !selected.value || selected.value.times.length < 2 || pending || map?.isMoving()) return
  const warmReady=warmNext()
  const elapsed=lastRenderedAt ? performance.now()-lastRenderedAt : PLAYBACK_FRAME_MS
  const holdMs=Math.max(0,PLAYBACK_FRAME_MS-elapsed)
  const scheduled=setTimeout(async()=>{
    if(!playing.value || !selected.value || pending) return
    await waitForWarm(warmReady,forecastPrefetchGraceMs)
    if(playTimer!==scheduled || !playing.value || !selected.value || pending) return
    frame.value=(frame.value+1)%selected.value.times.length
  },holdMs)
  playTimer=scheduled
}
function waitForWarm(promise:Promise<void>,maxWait:number) {
  return new Promise<void>(resolve=>{
    const timeout=setTimeout(resolve,maxWait)
    promise.then(()=>{clearTimeout(timeout);resolve()},()=>{clearTimeout(timeout);resolve()})
  })
}
function pauseForScrub() { if(playing.value) playing.value=false }
function beginScrub() { if(!scrubActive) { scrubActive=true; scrubRenderAt=0 }; pauseForScrub() }
function requestScrubRender() {
  if(!scrubActive) { update(); return }
  const elapsed=performance.now()-scrubRenderAt
  if(elapsed>=SCRUB_RENDER_INTERVAL_MS) {
    if(scrubRenderTimer) clearTimeout(scrubRenderTimer)
    scrubRenderTimer=undefined; scrubRenderAt=performance.now(); update(); return
  }
  if(scrubRenderTimer) clearTimeout(scrubRenderTimer)
  scrubRenderTimer=setTimeout(()=>{
    scrubRenderTimer=undefined
    if(!scrubActive) return
    scrubRenderAt=performance.now(); update()
  },SCRUB_RENDER_INTERVAL_MS-elapsed)
}
function endScrub() {
  if(!scrubActive) return
  scrubActive=false
  if(scrubRenderTimer) clearTimeout(scrubRenderTimer)
  scrubRenderTimer=undefined
  update()
}
function removeRaster(id:string) {
  if(map && id) removeForecastRaster(map,id)
}
function cancelPending() {
  pendingCleanup?.(); pendingCleanup=undefined
  removeRaster(pending); pending=''; frameLoading.value=false
}
function update() {
  if(!map || !ready || !viewActive) return
  const p=selected.value
  if(!p || frame.value>=p.times.length) {
    cancelPending(); removeRaster(current); rasterCache.clear(map)
    current=''; requestedRasterKey=''; displayedRasterKey=''
    renderedFrame.value=undefined; renderedProduct.value=undefined
    return
  }
  const index=frame.value
  const targetKey=`${p.id}:${p.version}:${index}:${useWebp}`
  if(current && displayedRasterKey===targetKey) {
    if(pending) { rasterSequence++; cancelPending() }
    requestedRasterKey=targetKey
    if(playing.value) schedulePlayback()
    return
  }
  if(requestedRasterKey===targetKey && pending) return
  requestedRasterKey=targetKey
  cancelPending()

  const instance=map
  const cached=rasterCache.take(instance,targetKey)
  const sequence=++rasterSequence
  const id=cached ?? `renewable-frame-${sequence}`
  pending=id; frameLoading.value=true
  const revealWhenReady=()=>{
    if(pending!==id || !instance.getSource(id) || !instance.isSourceLoaded(id)) return
    pendingCleanup?.(); pendingCleanup=undefined
    instance.setPaintProperty(id,'raster-opacity',rasterOpacity.value)
    if(current && renderedProduct.value?.id !== p.id) rasterCache.retain(instance,displayedRasterKey,current)
    else removeRaster(current)
    current=id; displayedRasterKey=targetKey; renderedProduct.value=p; renderedFrame.value=index; pending=''; frameLoading.value=false; lastRenderedAt=performance.now(); error.value=''
    if(playing.value) schedulePlayback()
  }
  if(cached) { revealWhenReady(); return }

  const onData=(event:MapSourceDataEvent)=>{if(event.sourceId===id) revealWhenReady()}
  const onIdle=()=>revealWhenReady()
  const timeout=setTimeout(()=>{if(pending===id){cancelPending();error.value='The forecast layer took too long to load.';if(playing.value) schedulePlayback()}},FRAME_TILE_TIMEOUT_MS)
  pendingCleanup=()=>{instance.off('sourcedata',onData);instance.off('idle',onIdle);clearTimeout(timeout)}
  instance.on('sourcedata',onData)
  instance.on('idle',onIdle)
  addForecastRaster(instance,id,tileTemplate(p,index),rasterMaxZoom,false)
}

watch(productId,()=>{cancelWarm();playing.value=false;frame.value=0;update()})
watch(frame,requestScrubRender)
watch([pointLocation, renderedProduct, renderedFrame], () => { void updatePoint() })
watch(rasterOpacity, (opacity) => {
  if (current && map?.getLayer(current)) map.setPaintProperty(current, 'raster-opacity', opacity)
})
watch(playing,(value)=>{if(!value) cancelWarm();schedulePlayback()})
async function refreshCatalog() {
  if(refreshing || !viewActive || document.visibilityState==='hidden') return
  refreshing=true
  try {
    const response=await fetch('/api/renewables/catalog',{cache:'no-store'})
    if(!response.ok) throw new Error('Forecast service is unavailable.')
    const catalog=await response.json()
    if(!Array.isArray(catalog.products)) throw new Error('Forecast catalog is invalid.')
    if(!active) return
    const previous=selected.value
    const formatChanged = useWebp !== (catalog.tile_format === 'webp')
    useWebp = catalog.tile_format === 'webp'
    products.value=catalog.products.filter((p:Product)=>p.id!=='otec-suitability').map((p:Product)=>p.id==='wind-generation' ? {...p,label:'Turbine generation'} : p.id==='wind-capacity' ? {...p,label:'Turbine capacity factor'} : p)
    if(!products.value.some(p=>p.id===productId.value)) { productId.value=products.value[0]?.id || ''; frame.value=0 }
    else if(selected.value && frame.value>=selected.value.times.length) frame.value=0
    if(formatChanged || previous?.version !== selected.value?.version) update()
    if(retryTimer){clearTimeout(retryTimer);retryTimer=undefined}
    error.value=products.value.length ? '' : catalog.message || ''
  } catch(e) {if(active && !products.value.length){error.value=e instanceof Error ? e.message : 'Forecast service unavailable.';if(!retryTimer) retryTimer=setTimeout(()=>{retryTimer=undefined;void refreshCatalog()},3000)}}
  finally {if(active) loading.value=false; refreshing=false}
}
function changeProjection(next: ForecastProjection) {
 if (!map || !container.value || !ready || next === projection.value) return
 projectionController.change(map, container.value, usesMapbox.value, next)
 projection.value = next
}
function mountMap() {
  const generation = ++mapGeneration
  return loadForecastMap(props.mapboxToken).then(({library:gl,isMapbox})=>{
    if(generation !== mapGeneration || !active || !viewActive || !container.value) return
    const minimumZoom=projection.value === 'globe' ? 0 : Math.max(0,Math.min(12,Math.log2(container.value.clientWidth/512)))
    map=new gl.Map(forecastMapOptions(container.value,props.mapboxToken,minimumZoom,savedCamera))
    mapReady.value=true
    if (pointLocation.value) {
      const { lat, lon } = pointLocation.value
      pointMarker=new gl.Marker({color:'#77ead2'}).setLngLat([lon,lat]).addTo(map)
    }
    map.on('movestart',()=>{cancelPlaybackTimer(); cancelWarm(); if(map) rasterCache.clear(map)})
    map.on('moveend',()=>{cameraControls.clear(); if(playing.value) schedulePlayback()})
    map.on('click', (event) => {
      const { lng, lat } = event.lngLat.wrap()
      if (pointLocation.value?.lat === lat && pointLocation.value.lon === lng) return
      pointLocation.value = { lat, lon: lng }
      if (pointMarker) pointMarker.setLngLat([lng, lat])
      else pointMarker = new gl.Marker({ color: '#77ead2' }).setLngLat([lng, lat]).addTo(map!)
    })
    map.on('resize',()=>{if(map && container.value) {
      rasterCache.clear(map)
      map.setMinZoom(projection.value === 'globe' ? 0 : Math.max(0,Math.min(12,Math.log2(container.value.clientWidth/512))))
    }})
    map.on('error',()=>{if(isMapbox && !ready) mapError.value='The Mapbox basemap could not load. Check the configured public token and connection.'})
    map.on('style.load',()=>{if(map) projectionController.restore(map,isMapbox,projection.value);if(isMapbox && map) ensureForecastCoastline(map);ready=true;mapError.value='';update()})
  }).catch(()=>{if(active && generation === mapGeneration) mapError.value='The interactive map could not be loaded.'})
}
function releaseMap() {
  mapGeneration++
  cameraControls.clear()
  cancelPlaybackTimer()
  if(scrubRenderTimer) clearTimeout(scrubRenderTimer)
  scrubRenderTimer=undefined
  scrubActive=false
  cancelWarm()
  cancelPending()
  cancelPointRequest()
  if (map) {
    savedCamera=forecastCamera(map)
    rasterCache.clear(map)
    pointMarker?.remove()
    map.remove()
  }
  map=undefined; pointMarker=undefined
  mapReady.value=false; ready=false; mapError.value=''
  current=''; requestedRasterKey=''; displayedRasterKey=''
  renderedFrame.value=undefined; renderedProduct.value=undefined; lastRenderedAt=0
}
onMounted(()=>{
  if (viewActive) void mountMap()
  void refreshCatalog()
  refreshTimer=setInterval(()=>{void refreshCatalog()},30000)
})
onActivated(() => {
  if (viewActive) return
  viewActive=true
  void mountMap()
  void refreshCatalog()
})
onDeactivated(() => {
  viewActive=false
  playing.value=false
  releaseMap()
})
onBeforeUnmount(()=>{
  active=false
  viewActive=false
  if(refreshTimer) clearInterval(refreshTimer)
  if(retryTimer) clearTimeout(retryTimer)
  releaseMap()
})
</script>
