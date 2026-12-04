<template>
  <main class="forecast-explorer">
    <header class="forecast-header">
      <div>
        <h1>AI Forecast Explorer</h1>
        <p>Atmosphere, ocean and renewable resource forecasts</p>
      </div>
      <div class="forecast-header-actions">
        <div class="forecast-run" v-if="sourceInitialization">
          <span class="forecast-run-dot" aria-hidden="true"></span>
          <div><strong>{{ sourceLabel }}</strong><small>{{ initLabel }}</small></div>
        </div>
        <ForecastModelInfo />
      </div>
    </header>

    <nav class="forecast-tabs forecast-view-nav tabs" aria-label="Select forecast">
      <button v-for="m in models" :key="m.id" type="button" :class="{ active: modelId === m.id }"
        :aria-current="modelId === m.id ? 'page' : undefined" @click="chooseModel(m.id)">{{ m.label }}</button>
      <button type="button" @click="emit('select-renewables')">Renewables</button>
    </nav>

    <section class="forecast-workspace" aria-label="Interactive forecast map">
      <div ref="mapContainer" class="forecast-map" aria-label="Interactive world forecast map"></div>
      <ForecastHeightContours v-if="mapReady && map && renderedHeightContours && showHeightContours && rasterOpacity > 0"
        :key="projection" :map="map" :globe="projection === 'globe'" :url="renderedHeightContours" :style="{ opacity: rasterOpacity }" @unavailable="heightContoursUnavailable = $event" />
      <ForecastPressureContours v-if="mapReady && map && renderedPressureContours && showPressureContours && rasterOpacity > 0"
        :key="projection" :map="map" :globe="projection === 'globe'" :url="renderedPressureContours" :style="{ opacity: rasterOpacity }" @unavailable="pressureContoursUnavailable = $event" />
      <ForecastFlowVectors v-if="mapReady && map && renderedVectors && showRenderedVectors && rasterOpacity > 0"
        :key="`${renderedVectors.kind}-${projection}`" :map="map" :globe="projection === 'globe'" :url="renderedVectors.url" :kind="renderedVectors.kind" :streamlines="renderedVectors.preference === 'wind925'"
        :style="{ opacity: rasterOpacity }" @unavailable="vectorsUnavailable = $event" />
      <ForecastMapTools v-model:visible="overlayVisible" v-model:opacity="overlayOpacity" :projection="projection" :ready="mapReady" @projection="changeProjection" :show-current="!rainWindow" :can-return-current="!!selectedLayer && currentHourLead !== undefined"
        @return-current="returnToCurrent" @zoom-in="cameraControls.zoom(map, 1)" @zoom-out="cameraControls.zoom(map, -1)" @reset-view="cameraControls.reset(map)">
        <ForecastDisplayToggle v-if="modelId === 'sfno'" v-model="showStations" class="forecast-stations-display-control" label="Weather stations" />
        <ForecastDisplayToggle v-if="selectedLayer?.height_contours" v-model="showHeightContours" class="forecast-layer-display-control"
          label="Height contours" :unavailable="!!renderedHeightContours && heightContoursUnavailable" />
        <ForecastDisplayToggle v-if="pressureOverlayAvailable" v-model="showPressureContours" class="forecast-layer-display-control"
          label="Pressure contours" title="H and L mark local highs and lows relative to their surroundings. Numbers show central pressure in hPa."
          :unavailable="!!renderedLayer && (!renderedPressureContours || pressureContoursUnavailable)" />
        <ForecastDisplayToggle v-if="selectedVectorPreference" v-model="vectorVisibility[selectedVectorPreference]" class="forecast-layer-display-control"
          :label="vectorControlLabel[selectedVectorPreference]"
          :unavailable="!!renderedLayer && (!renderedVectors || (renderedVectors.preference === selectedVectorPreference && vectorsUnavailable))" />
      </ForecastMapTools>

      <ForecastLayerPicker ref="layerPicker" :label="selectedLayer?.label">
          <div v-if="hasOceanDepth" class="forecast-depth">
            <label for="ocean-depth">Depth</label>
            <select id="ocean-depth" v-model.number="depthIndex" aria-label="Ocean depth">
              <option v-for="(depth, index) in selectedModel?.depths_m || []" :key="index" :value="index">
                {{ index === 0 ? `Surface · ${depth.toFixed(1)} m` : `${Math.round(depth)} m` }}
              </option>
            </select>
          </div>
          <div v-if="selectedModel" class="forecast-layer-list">
            <button v-for="layer in selectedModel.layers" :key="layer.id" type="button" class="forecast-layer layer"
              :class="{ selected: layerId === layer.id }" :aria-pressed="layerId === layer.id" :title="layer.description || layer.label" @click="chooseLayer(layer)">
              <span class="layer-icon forecast-icon" :class="icons[layer.id] || 'i-mdi-layers-outline'" aria-hidden="true"></span>
              <span class="forecast-layer-name">{{ layer.label }}</span>
              <small>{{ layer.unit }}</small>
              <span v-if="layerId === layer.id" class="forecast-icon layer-check i-mdi-check" aria-hidden="true"></span>
            </button>
            <button v-for="id in pendingConvectiveLayers" :key="id" type="button" class="forecast-layer layer" disabled title="Map data not yet available">
              <span class="layer-icon forecast-icon" :class="icons[id]" aria-hidden="true"></span>
              <span class="forecast-layer-name">{{ id.toUpperCase() }}</span>
              <small>Awaiting map</small>
            </button>
          </div>
          <p v-else class="forecast-panel-note">{{ loading ? 'Checking forecast availability…' : 'This model has no completed forecast yet.' }}</p>
      </ForecastLayerPicker>

      <div class="forecast-map-feedback">
        <p v-if="contextLost || mapError || error" class="forecast-surface forecast-notice" role="status">
          {{ contextLost ? 'The graphics context was interrupted. The map will recover when graphics memory is available.' : mapError || error }}
        </p>
        <p v-else-if="!styleLoaded && loading" class="forecast-surface forecast-notice" role="status">Loading forecast map…</p>
        <div v-if="coordinates" class="forecast-surface forecast-point" role="region" aria-label="Selected location">
          <div class="forecast-point-heading">
            <span class="forecast-icon i-mdi-map-marker-outline" aria-hidden="true"></span>
            <span>{{ coordinates }}</span>
            <button class="forecast-icon-button" type="button" aria-label="Close selected location" title="Close selected location" @click="clearLocation">
              <span class="forecast-icon i-mdi-close" aria-hidden="true"></span>
            </button>
          </div>
          <div v-if="selectedLayer">
            <p>{{ selectedLayer.label }}</p>
            <small v-if="selectedOcean">GLONET forecast<span v-if="selectedOcean.depthLabel"> · {{ selectedOcean.depthLabel }}</span></small>
            <strong>{{ pointValue }}</strong>
            <small v-if="pointDetail">{{ pointDetail }}</small>
            <small v-if="renderedRainWindow && rainWindow">{{ rainPeriodLabel(renderedRainWindow) }}</small>
            <small v-else-if="!renderedLayer || displayedIdentity === rasterIdentity()">Nearest forecast grid cell · +{{ renderedLead ?? rasterLead }}h</small>
          </div>
        </div>
        <p v-else-if="selectedLayer && !mapError && !contextLost" class="forecast-surface forecast-map-hint">
          <span class="forecast-icon i-mdi-map-marker-outline" aria-hidden="true"></span>
          <span>Select a location for its forecast</span>
        </p>
      </div>

      <div class="forecast-bottom">
        <ForecastRainWindow v-if="rainWindow" :leads="availableLeads" :start="rainWindow.start" :end="rainWindow.end"
          :time-at="rainTimeAt" :date-at="rainDateAt" :status="rainWindowStatus"
          @change="setRainPeriod" @begin-scrub="beginScrub" @end-scrub="endScrub" />
        <ForecastTimeline v-else v-model="leadIndex" :max="leadSpan" :step="leadSliderStep" :disabled="!selectedLayer" :playing="playing"
          :valid-time="validTime" :compact-valid-time="compactValidTime" :time-at-position="timelineTimeAt" :now-position="nowPosition" :frame-label="selectedLayer ? `+${lead}h` : undefined"
          :start-label="selectedLayer ? `+${firstLead}h` : undefined" :end-label="selectedLayer ? `+${firstLead + leadSpan}h` : undefined"
          :status="frameStatus" :cadence="frameCadence" :loading="frameLoading && overlayVisible"
          @toggle-play="togglePlayback" @step="stepForecast"
          @begin-scrub="beginScrub" @scrub="pauseForScrub" @end-scrub="endScrub" />
        <ForecastLegend v-if="legendLayer" :layer="legendLayer" :overlay-visible="rasterOpacity > 0"
          :summary="forecastLayerSummary(legendOcean ? 'ocean' : 'atmosphere', legendLayer.id, legendLayer.label)"
          :description="legendLayer.description || modelDescription || ''"
          :ocean="!!legendOcean" :depth-label="legendOcean?.depthLabel" :context="legendContext" />
      </div>
    </section>
    <ForecastStations v-if="modelId === 'sfno' && showStations && mapReady && map && markerClass" :map="map" :marker-class="markerClass"
      :selected-id="selectedStationId" @select="selectStation" />
    <section v-if="coordinates && selectedModel"
      
      class="forecast-series forecast-surface" aria-labelledby="location-forecast-heading">
      <div class="forecast-series-heading">
        <h2 id="location-forecast-heading">Location forecast</h2>
        <div v-if="seriesTimes.length" class="forecast-view-controls" role="group" aria-label="Forecast display">
          <button type="button" :aria-pressed="forecastView === 'table'" @click="forecastView = 'table'">Table</button>
          <button type="button" :aria-pressed="forecastView === 'graph'" @click="forecastView = 'graph'">Graph</button>
        </div>
        <p class="forecast-heading-location">{{ coordinates }} · Nearest forecast grid cell</p>
        <p class="forecast-heading-cadence">{{ modelId === 'glonet' ? 'Daily ocean forecast' : 'Every 3 hours' }} · Philippine time (PHT)</p>
      </div>
      <p v-if="seriesStatus" class="forecast-series-status" role="status">{{ seriesStatus }}</p>
      <div v-if="seriesTimes.length && forecastView === 'table'" class="forecast-table-scroll" role="region" tabindex="0" aria-label="Scrollable forecast by time">
        <table id="location-forecast-table" class="forecast-table">
          <thead>
            <tr>
              <th scope="col">Valid time</th>
              <th v-for="column in seriesColumns" :key="column.time" scope="col" :class="{ 'forecast-time-current': column.time === activeSeriesTime }">
                <button type="button" :aria-label="column.label"
                  :aria-current="column.time === activeSeriesTime ? 'time' : undefined" :disabled="!column.selectable" @click="selectSeriesTime(column.time)">
                  <span>{{ column.date }}</span>
                  <strong>{{ column.clock }}</strong>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="modelId !== 'glonet'" class="forecast-condition-row">
              <th scope="row">Outlook</th>
              <td v-for="outlook in weatherOutlooks" :key="outlook.time" :class="{ 'forecast-time-current': outlook.time === activeSeriesTime }">
                <div class="forecast-condition" :data-tone="outlook.tone" :title="outlook.detail">
                  <span v-if="outlook.icon" class="forecast-condition-icon" :class="outlook.icon" aria-hidden="true"></span>
                  <span>{{ outlook.label }}</span>
                </div>
              </td>
            </tr>
            <template v-for="row in tableRows" :key="row === 'wind-direction' ? row : row.id">
              <tr v-if="row === 'wind-direction'" class="forecast-direction-row">
                <th scope="row">Wind direction <small>Arrow shows where wind goes</small></th>
                <td v-for="time in seriesTimes" :key="time" :class="{ 'forecast-time-current': time === activeSeriesTime }">
                  <span v-if="windDirection(time) !== undefined" class="forecast-direction-icon i-mdi-arrow-up"
                    :style="{ transform: `rotate(${windDirection(time)! + 180}deg)` }" role="img"
                    :aria-label="windDirectionLabel(time)" :title="windDirectionLabel(time)"></span>
                  <span v-else class="forecast-value-missing" aria-label="Wind direction unavailable">—</span>
                </td>
              </tr>
              <tr v-else class="forecast-data-row">
                <th scope="row">{{ row.label }} <small>{{ row.unit }} · {{ row.source }}</small></th>
                <td v-for="time in seriesTimes" :key="time" :class="{ 'forecast-time-current': time === activeSeriesTime }">
                  <span v-if="row.values[time] != null">{{ row.values[time].toFixed(1) }}</span>
                  <span v-else class="forecast-value-missing"
                    :aria-label="row.id === 'rainfall' ? 'No rainfall forecast for the interval starting at this time' : 'Unavailable'">—</span>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <ForecastSeriesChart v-if="seriesTimes.length && forecastView === 'graph'" :rows="chartRows" :times="seriesTimes" :columns="seriesColumns" />
      <div v-if="seriesTimes.length && modelId !== 'glonet'" class="forecast-series-footer">
        <div class="forecast-series-notes">
          <p v-if="weatherOutlooks.some(outlook => outlook.usesGuidance)">
            Outlook uses model data and <a href="https://open-meteo.com/">Open-Meteo guidance</a>.
          </p>
          <p v-else>Outlook uses available model rainfall, wind and temperature.</p>
          <p v-if="rainfallRow">Rainfall is an estimated 3-hour total starting at each displayed time. Each native AIFS interval is split evenly; actual rainfall may vary within it. Rainfall maps use native AIFS intervals.</p>
        </div>
        <button v-if="hasForecastDetails" type="button" class="forecast-series-details" :aria-expanded="forecastDetailsOpen"
          @click="forecastDetailsOpen = !forecastDetailsOpen">
          {{ forecastDetailsOpen ? 'Hide details' : 'Show details' }}
          <span class="forecast-icon" :class="forecastDetailsOpen ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'" aria-hidden="true"></span>
        </button>
      </div>
    </section>
    <footer class="forecast-credit">
      <span>Research forecasts · Consult official agencies for warnings.</span>
      <span>Precipitation © ECMWF · GLONET © Mercator Ocean International</span>
    </footer>
  </main>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, nextTick, ref, shallowRef, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import ForecastModelInfo from './ForecastModelInfo.vue'
import ForecastSeriesChart from './ForecastSeriesChart.vue'
import ForecastLayerPicker from './ForecastLayerPicker.vue'
import ForecastLegend from './ForecastLegend.vue'
import ForecastMapTools from './ForecastMapTools.vue'
import ForecastTimeline from './ForecastTimeline.vue'
import ForecastRainWindow from './ForecastRainWindow.vue'
import ForecastFlowVectors from './ForecastFlowVectors.vue'
import ForecastStations from './ForecastStations.vue'
import ForecastHeightContours from './ForecastHeightContours.vue'
import ForecastPressureContours from './ForecastPressureContours.vue'
import ForecastDisplayToggle from './ForecastDisplayToggle.vue'
import type { Map as MapLibreMap, Marker as MapLibreMarker, MapSourceDataEvent } from 'maplibre-gl'
import { loadForecastMap, forecastMapOptions, ensureForecastCoastline, createForecastCameraControls, createForecastProjectionController, type ForecastProjection, defaultForecastOpacity, forecastCamera, type ForecastCamera } from '../lib/forecastMapProvider'
import { addForecastRaster, createForecastRasterCache, forecastPrefetchGraceMs, forecastTileUrls, prefetchForecastTiles, removeForecastRaster } from '../lib/forecastRaster'
import { forecastOutlook, indexHourlyConditions, type HourlyConditions } from '../lib/forecastConditions'
import { splitRainfallIntervals } from '../lib/forecastRainIntervals'
import { forecastLayerSummary } from '../lib/forecastLayerDescriptions'
const props = defineProps<{ mapboxToken?: string; preferredModel?: 'sfno' | 'glonet' }>()
const usesMapbox = computed(() => !!props.mapboxToken?.startsWith('pk.'))
const emit = defineEmits<{ 'select-renewables': []; 'select-model': [model: string] }>()
type Layer = { id:string; label:string; unit:string; min:number; max:number; palette:string; color_stops?: { position: number; color: string }[]; description?:string; leads?:number[]; lead_versions?:Record<number, number>; lead_revisions?:Record<number, string>; interval_starts?:number[]; accumulation_windows?:boolean; wind_vectors?:boolean; current_vectors?:boolean; height_contours?:boolean; pressure_contours?:boolean; pressure_hpa?:number; tile_max_zoom?:number; source_run?:string; source_version?:string; initialized_utc?:string; sourceModel?:string; sourceField?:string; sourceVersion?:string }
type Model = { convective_diagnostics?:boolean; convective_map_status?:'ready'|'pending'; version?:string; id:string; run:string; leads:number[]; layers:Layer[]; initialized_utc:string|null; depths_m?:number[] }
type Catalog = { run:string|null; models:Model[]; message:string|null; tile_version?:number; tile_format?: 'png' | 'webp' }
const sfnoOverlayModel = shallowRef<Model>()
const models = [{id:'sfno',label:'Atmosphere'}, {id:'glonet',label:'Ocean'}]
const icons: Record<string, string> = {
  wind: 'i-mdi-weather-windy',
  height500: 'i-mdi-chart-line-variant',
  temperature: 'i-mdi-thermometer',
  pressure: 'i-mdi-gauge',
  surfacepressure: 'i-mdi-gauge',
  water: 'i-mdi-water-outline',
  rainfall: 'i-mdi-weather-rainy',
  precipitation: 'i-mdi-weather-pouring',
  humidity: 'i-mdi-water-percent',
  heatindex: 'i-mdi-sun-thermometer-outline',
  cape: 'i-mdi-weather-lightning',
  cin: 'i-mdi-weather-cloudy',
  dewpoint: 'i-mdi-water-opacity',
  current: 'i-mdi-waves-arrow-right',
  salinity: 'i-mdi-water-outline',
  height: 'i-mdi-arrow-expand-vertical',
}
const layerPicker = ref<InstanceType<typeof ForecastLayerPicker>>()
const mapReady = ref(false)
const projection = ref<ForecastProjection>('mercator')
const projectionController = createForecastProjectionController()
const styleLoaded = ref(false)
const overlayVisible = ref(true)
const overlayOpacity = ref(defaultForecastOpacity)
const rasterOpacity = computed(() => overlayVisible.value ? overlayOpacity.value / 100 : 0)
const mapContainer=ref<HTMLElement|null>(null), catalog=shallowRef<Catalog|null>(null), modelId=ref('sfno'), layerId=ref(''), leadIndex=ref(0), depthIndex=ref(0), coordinates=ref(''), error=ref(''), mapError=ref(''), loading=ref(true), playing=ref(false), frameLoading=ref(false), contextLost=ref(false), renderedLead=ref<number|null>(null)
let styleReady=false, sequence=0, selectionInitialized=false
let catalogAbort: AbortController | undefined
const clockNow = ref(Date.now())
let followCurrentTime = true
let map:MapLibreMap|undefined, marker:MapLibreMarker|undefined, timer:ReturnType<typeof setTimeout>|undefined, prefetchAbort:AbortController|undefined, catalogTimer:ReturnType<typeof setInterval>|undefined, catalogRetry:ReturnType<typeof setTimeout>|undefined
let savedCamera: ForecastCamera | undefined
let mapGeneration = 0
const renderedLayer = shallowRef<Layer>()
const renderedOcean = shallowRef<{ depthLabel?: string }>()
type RainWindow = { start: number; end: number }
type DatedRainWindow = RainWindow & { initialization?: string | null }
const rainPreference = shallowRef<RainWindow & { run: string | undefined }>()
const renderedRainWindow = shallowRef<DatedRainWindow>()
const vectorVisibility = useStorage('panahon.forecast-vectors',
 { wind: true, wind925: true, wind500: true, current: true }, undefined, { initOnMounted: true, mergeDefaults: true })
const vectorControlLabel = { wind: 'Wind vectors', wind925: '925 hPa streamlines', wind500: '500 hPa wind vectors', current: 'Current vectors' }
const showStations = ref(false)
const selectedStationId = ref<number | null>(null)
const markerClass = shallowRef<typeof import('maplibre-gl').Marker>()
const showPressureContours = useStorage('panahon.forecast-pressure-contours-v2', true, undefined, { initOnMounted: true })
const pressureContoursUnavailable = ref(false)
const renderedPressureContours = ref<string>()
const showHeightContours = useStorage('panahon.forecast-height-contours', true, undefined, { initOnMounted: true })
const heightContoursUnavailable = ref(false)
const renderedHeightContours = ref<string>()
type VectorPreference = keyof typeof vectorVisibility.value
type VectorKind = 'wind' | 'current'
const vectorsUnavailable = ref(false)
const renderedVectors = shallowRef<{ kind: VectorKind; preference: VectorPreference; url: string }>()
const showRenderedVectors = computed(() => !!renderedVectors.value && vectorVisibility.value[renderedVectors.value.preference])
const rasterCache = createForecastRasterCache()
const cameraControls = createForecastCameraControls()
let displayedId:string|undefined, pendingId:string|undefined, displayedIdentity='', displayedKey=''
let pendingCleanup:(()=>void)|undefined, componentActive=false, viewActive=true
let prefetchHour:number|undefined, prefetchIdentity='', prefetchPromise:Promise<void>|undefined, lastRenderedAt:number|null=null, scrubActive=false, scrubRenderTimer:ReturnType<typeof setTimeout>|undefined, requestedRasterKey=''
const pointLocation=ref<{lat:number;lon:number}|null>(null), pointValue=ref(''), pointDetail=ref('')
let pointAbort:AbortController|undefined
let pointRequestKey = ''
type SeriesRow = {id:string; label:string; unit:string; source:string; values:Record<number,number|null>; directions?:Record<number,number|null>}
const seriesRows = ref<SeriesRow[]>([])
const seriesTimes = ref<number[]>([])
const seriesStatus = ref('')
const forecastDetailsOpen = ref(false)
const forecastView = ref<'table' | 'graph'>('table')
const summaryFields = new Set(['temperature', 'heatindex', 'rainfall', 'wind'])
const selectedHeight = computed(() => layerId.value === 'height500')
const tableRows = computed(() => {
 const rows = seriesRows.value.filter(row =>
  forecastDetailsOpen.value || modelId.value === 'glonet' || row.id === 'height500' || summaryFields.has(row.id),
 )
 if (!forecastDetailsOpen.value || !hasWindDirection.value) return rows
 const heightIndex = rows.findIndex(row => row.id === 'height500')
 const index = heightIndex === -1 ? rows.length : heightIndex
 return [...rows.slice(0, index), 'wind-direction' as const, ...rows.slice(index)]
})
const chartRows = computed(() => seriesRows.value)
const rainfallRow = computed(() => seriesRows.value.find(row => row.id === 'rainfall'))
const windRow = computed(() => seriesRows.value.find(row => row.id === 'wind'))
const temperatureRow = computed(() => seriesRows.value.find(row => row.id === 'temperature'))
const hourlyConditions = shallowRef<ReturnType<typeof indexHourlyConditions>>(new Map())
const weatherOutlooks = computed(() => seriesTimes.value.map(time => ({
 time,
 ...forecastOutlook(hourlyConditions.value.get(time), rainfallRow.value?.values[time], windRow.value?.values[time], temperatureRow.value?.values[time]),
})))
const hasWindDirection = computed(() => seriesTimes.value.some(time => windDirection(time) !== undefined))
const hasForecastDetails = computed(() => hasWindDirection.value || seriesRows.value.some(row => row.id !== 'height500' && !summaryFields.has(row.id)))
function windDirection(time:number) {
 const value = windRow.value?.directions?.[time]
 return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
function windDirectionLabel(time:number) {
 const direction = windDirection(time)
 if (direction === undefined) return 'Wind direction unavailable'
 const compass = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(direction / 22.5) % 16]
 return `Wind from ${compass} (${Math.round(direction) % 360}°); arrow points toward ${['S','SSW','SW','WSW','W','WNW','NW','NNW','N','NNE','NE','ENE','E','ESE','SE','SSE'][Math.round(direction / 22.5) % 16]}`
}
let seriesAbort: AbortController | undefined
const seriesDate = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' })
const seriesClock = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const seriesColumns = computed(() => seriesTimes.value.map(time => ({
 time,
 date: seriesDate.format(time),
 clock: seriesClock.format(time),
 label: `Show forecast for ${formatManila(new Date(time))}`,
 selectable: canSelectSeriesTime(time),
})))
function canSelectSeriesTime(time:number) {
 const init = sourceInitialization.value ? Date.parse(sourceInitialization.value) : NaN
 const hour = (time - init) / 3600000
 const starts = isStepRainfall.value && selectedLayer.value?.interval_starts
 if (starts) return starts.includes(hour)
 const earliestLead = rainWindow.value ? availableLeads.value[1] : firstLead.value
 return Number.isFinite(hour) && hour >= earliestLead && hour <= firstLead.value + leadSpan.value
}
function selectSeriesTime(time:number) {
 if (!canSelectSeriesTime(time)) return
 const init = Date.parse(sourceInitialization.value!)
 const hour = (time - init) / 3600000
 const candidates = rainWindow.value ? availableLeads.value.slice(1) : availableLeads.value
 const starts = isStepRainfall.value && selectedLayer.value?.interval_starts
 const target = starts ? availableLeads.value[starts.indexOf(hour)]
  : modelId.value !== 'glonet' && !isAifsLayer.value ? hour
  : candidates.reduce((best, value) => Math.abs(value-hour) < Math.abs(best-hour) ? value : best)
 pauseForScrub()
 if (rainWindow.value) setRainEnd(target)
 else leadIndex.value = Math.max(0, Math.min(leadSpan.value, target - firstLead.value))
}
const seriesIdentity = computed(() => {
 const model = selectedModel.value
 return JSON.stringify([model?.id, model?.run, model?.version, model?.initialized_utc, depthIndex.value, selectedHeight.value,
  model?.layers.filter(layer => layer.id !== 'cape' && layer.id !== 'cin').map(layer => [layer.id, layer.source_run, layer.source_version, layer.sourceVersion, layer.initialized_utc])])
})
async function loadHourlyConditions(location: {lat:number; lon:number}, signal: AbortSignal) {
 const query = new URLSearchParams({lat:location.lat.toFixed(3), lon:location.lon.toFixed(3)})
 try {
  const response = await fetch(`/api/ai-models/conditions?${query}`, {signal})
  if (!response.ok || signal.aborted) return
  const result: HourlyConditions = await response.json()
  if (!signal.aborted) hourlyConditions.value = indexHourlyConditions(result)
 } catch {
  // The model readings can still supply an outlook if hourly guidance is unavailable.
 }
}
function updateSeriesTimes(firstTime:number, ocean:boolean) {
 const times = new Set(seriesRows.value.flatMap(row => Object.keys(row.values).map(Number)))
 if (!ocean && times.size && Number.isFinite(firstTime)) times.add(firstTime)
 seriesTimes.value = [...times].sort((a, b) => a - b)
}
async function updateSeries() {
 seriesAbort?.abort()
 seriesRows.value = []; seriesTimes.value = []
 hourlyConditions.value = new Map()
 const location = pointLocation.value, model = selectedModel.value
 if (!location || !model || !viewActive) { seriesStatus.value = ''; return }
 const controller = new AbortController(); seriesAbort = controller
 seriesStatus.value = 'Loading location forecast…'
 const ocean = model.id === 'glonet'
 if (!ocean) {
  void loadHourlyConditions(location, controller.signal)
 }
 const wanted = ocean ? ['temperature','current','salinity','height'] : ['temperature','heatindex','rainfall','wind','humidity','pressure']
 if (selectedHeight.value) wanted.push('height500')
 const layers = wanted.map(id => model.layers.find(layer => layer.id === id)).filter((layer): layer is Layer => !!layer)
 const stepMs = (ocean ? 24 : 3) * 3600000
 const initializedAt = Date.parse(model.initialized_utc ?? '')
 const firstTime = initializedAt + (ocean ? (model.leads[0] ?? 0) * 3600000 : 0)
 const params = new URLSearchParams({lat:String(location.lat), lon:String(location.lon)})
 const results = await Promise.all(layers.map(async layer => {
  const run = layer.source_run ?? model.run, source = layer.sourceModel ?? model.id
  const depth = model.id === 'glonet' && layer.id !== 'height' ? depthIndex.value : 0
  const query = new URLSearchParams(params); query.set('depth', String(depth))
  if (!ocean && layer.id !== 'rainfall') query.set('step', '3')
  try {
   const response = await fetch(`/api/ai-models/series/${run}/${source}/${layer.sourceField ?? layer.id}?${query}`, {signal:controller.signal, cache:'no-store'})
   if (!response.ok) throw new Error('Forecast unavailable')
   const result = await response.json()
   const init = Date.parse(layer.initialized_utc ?? model.initialized_utc ?? '')
   if (!Number.isFinite(init) || !Array.isArray(result.points)) throw new Error('Invalid forecast')
   const leads = layer.leads ?? model.leads
   const values:Record<number,number|null> = {}, directions:Record<number,number|null> = {}
   if (layer.id === 'rainfall') {
    const starts = new Map(leads.map((end, index) => [end, layer.interval_starts?.[index]]))
    for (const point of splitRainfallIntervals(starts, result.points)) {
     const time = init + point.start * 3600000
     if (!Number.isFinite(firstTime) || (time >= firstTime && (time - firstTime) % stepMs === 0)) values[time] = point.value
    }
   } else {
    for (const point of result.points) {
     if (typeof point.lead !== 'number' || !leads.length || point.lead < leads[0] || point.lead > leads[leads.length - 1]) continue
     const time = init + point.lead * 3600000
     if (Number.isFinite(firstTime) && (time < firstTime || (time - firstTime) % stepMs !== 0)) continue
     values[time] = point.value
     if (layer.id === 'wind') directions[time] = point.direction_degrees
    }
   }
   return {id:layer.id, label:layer.label, unit:result.unit, directions, source:layer.id === 'rainfall' ? 'AIFS' : source.toUpperCase(), values} as SeriesRow
  } catch { return null }
 }))
 if (controller.signal.aborted) return
 const standardRows = results.filter((row): row is SeriesRow => row !== null)
 seriesRows.value = standardRows
 updateSeriesTimes(firstTime, ocean)
 seriesStatus.value = !standardRows.some(row => Object.keys(row.values).length) ? 'Standard forecast measurements are unavailable for this point.'
  : standardRows.length < layers.length ? 'Some forecast measurements are unavailable.' : ''
}

const PLAYBACK_FRAME_MS=1000, PLAYBACK_FRAME_STEP_HOURS=1, RASTER_STEP_HOURS=3, FRAME_TILE_TIMEOUT_MS=10000
const SCRUB_RENDER_INTERVAL_MS=200
function rasterIdentity() { return `${catalog.value?.tile_version}:${catalog.value?.tile_format}:${sourceRun.value}:${selectedLayer.value?.sourceVersion ?? selectedModel.value?.version}:${sourceModel.value}:${layerId.value}:${hasOceanDepth.value ? depthIndex.value : 0}:${rainWindow.value?.start ?? ''}` }
function rasterRevision(hour: number) {
 const digest = selectedLayer.value?.lead_revisions?.[hour]
 if (digest) return `f${digest}`
 const version = selectedLayer.value?.lead_versions?.[hour]
 return version === undefined ? '' : `c${version}`
}
function rasterFrameKey(hour: number) {
 return `${rasterIdentity()}:${hour}:${rasterRevision(hour)}`
}
const selectedModel=computed(() => catalog.value?.models.find(m=>m.id===modelId.value))
const pendingConvectiveLayers = computed(() => selectedModel.value?.convective_map_status === 'pending'
 ? ['cape', 'cin'].filter(id => !selectedModel.value?.layers.some(layer => layer.id === id)) : [])
const convectiveFramesPending = computed(() => {
 const model = selectedModel.value
 return model?.convective_map_status === 'pending' ||
  (model?.convective_map_status === 'ready' && (model.layers.find(layer => layer.id === 'cape')?.leads?.length ?? 0) < model.leads.length)
})
const selectedLayer=computed(() => selectedModel.value?.layers.find(l=>l.id===layerId.value))
const sourceRun = computed(() => selectedLayer.value?.source_run ?? selectedModel.value?.run)
const sourceInitialization = computed(() => selectedLayer.value?.initialized_utc ?? selectedModel.value?.initialized_utc)
const legendLayer = computed(() => renderedLayer.value ?? selectedLayer.value)
const pressureOverlayAvailable = computed(() => modelId.value === 'sfno' && selectedLayer.value?.id !== 'height500' &&
 !!sfnoOverlayModel.value?.layers.find(layer => layer.id === 'pressure' && layer.pressure_contours))
const selectedVectorPreference = computed(() => vectorPreference(selectedLayer.value))
function vectorPreference(layer?: Layer): VectorPreference | undefined {
  if (layer?.current_vectors) return 'current'
  if (layer?.id === 'wind925') return layer.wind_vectors ? 'wind925' : undefined
  if (layer?.id === 'height500') return layer.wind_vectors ? 'wind500' : undefined
  if (modelId.value === 'sfno' && layer && sfnoOverlayModel.value?.layers.some(item => item.id === 'wind' && item.wind_vectors)) return 'wind'
  if (layer?.wind_vectors) return 'wind'
}
const sourceModel=computed(() => selectedLayer.value?.sourceModel ?? modelId.value)
const sourceField=computed(() => selectedLayer.value?.sourceField ?? layerId.value)
const rasterMaxZoom = computed(() => selectedLayer.value?.tile_max_zoom ?? (sourceModel.value === 'sfno' ? 6 : 7))
const hasOceanDepth=computed(() => modelId.value==='glonet' && layerId.value!=='height' && (selectedModel.value?.depths_m?.length ?? 0)>0)
const selectedOcean = computed(() => {
  if (modelId.value !== 'glonet' || !selectedLayer.value) return
  const depth = hasOceanDepth.value ? selectedModel.value?.depths_m?.[depthIndex.value] : undefined
  const depthLabel = depth === undefined ? undefined : `${depthIndex.value === 0 ? depth.toFixed(1) : Math.round(depth)} m depth`
  return { depthLabel }
})
const legendOcean = computed(() => renderedLayer.value ? renderedOcean.value : selectedOcean.value)
const legendContext = computed(() => {
  const layer = legendLayer.value
  if (!layer) return
  if (legendOcean.value) {
    const depth = legendOcean.value.depthLabel
    return depth ? `GLONET forecast · ${depth}` : 'GLONET forecast'
  }
  if (layer.palette === 'rainfall') return 'AIFS forecast · Logarithmic scale'
  if (layer.id === 'height500') return 'SFNO forecast · Includes below-terrain model values'
  return layer.sourceModel === 'convnext' ? 'ConvNeXt forecast' : 'SFNO forecast'
})
const isStepRainfall = computed(() => layerId.value === 'rainfall')
const isAifsLayer = computed(() => isStepRainfall.value || layerId.value === 'precipitation')
const isConvectiveLayer = computed(() => layerId.value === 'cape' || layerId.value === 'cin')
const sourceLabel=computed(() => isAifsLayer.value ? 'ECMWF' : sourceModel.value==='convnext' ? 'ConvNeXt · SFNO' : sourceModel.value==='sfno' ? 'SFNO' : 'GLONET')
const availableLeads=computed(() => selectedLayer.value?.leads ?? selectedModel.value?.leads ?? [])
const rainWindow = computed<RainWindow | undefined>(() => {
  const leads = availableLeads.value
  if (layerId.value !== 'precipitation' || !selectedLayer.value?.accumulation_windows || leads.length < 2) return
  const choice = rainPreference.value
  if (choice && choice.run === sourceRun.value && leads.includes(choice.start) && leads.includes(choice.end)) return choice
  const start = leads[0]
  const end = leads.findLast(hour => hour > start && hour <= start + 24) ?? leads[1]
  return { start, end }
})
function setRainPeriod(start: number, end: number) {
  const current = rainWindow.value
  if (!current || current.start === start && current.end === end) return
  const leads = availableLeads.value
  if (start < end && leads.includes(start) && leads.includes(end)) rainPreference.value = { run: sourceRun.value, start, end }
}
function setRainEnd(end: number) {
  if (!rainWindow.value) return
  const start = rainWindow.value.start < end ? rainWindow.value.start : availableLeads.value.findLast(hour => hour < end)
  if (start !== undefined) setRainPeriod(start, end)
}
const firstLead=computed(() => availableLeads.value[0] ?? 0)
const leadSpan=computed(() => { const v=availableLeads.value; return v.length ? v[v.length-1]-v[0] : 0 })
const nativeLeadStep=computed(() => { const v=availableLeads.value; return v.length>1 ? v[1]-v[0] : 1 })
const leadSliderStep=computed(() => modelId.value==='glonet' || isStepRainfall.value ? nativeLeadStep.value : PLAYBACK_FRAME_STEP_HOURS)
const lead=computed(() => rainWindow.value?.end ?? firstLead.value+leadIndex.value)
const currentHourLead = computed(() => {
 const init = Date.parse(sourceInitialization.value ?? '')
 return Number.isFinite(init) ? (Math.floor(clockNow.value / 3600000) * 3600000 - init) / 3600000 : undefined
})
const nowPosition = computed(() => {
 const hour = currentHourLead.value
 return hour !== undefined && leadSpan.value > 0 && hour >= firstLead.value && hour <= firstLead.value + leadSpan.value
  ? hour - firstLead.value : undefined
})
function syncCurrentForecast() {
 const hour = currentHourLead.value
 if (!followCurrentTime || hour === undefined || !availableLeads.value.length || rainWindow.value) return
 const step = leadSliderStep.value
 const index = Math.floor((hour - firstLead.value) / step) * step
 leadIndex.value = Math.max(0, Math.min(leadSpan.value, index))
}
function updateClock() { clockNow.value = Date.now(); syncCurrentForecast() }
function returnToCurrent() { playing.value = false; followCurrentTime = true; updateClock() }
function togglePlayback() { followCurrentTime = false; playing.value = !playing.value }
const activeSeriesTime = computed(() => {
 const time = Date.parse(sourceInitialization.value ?? '') + (intervalStart.value ?? lead.value) * 3600000
 return seriesTimes.value.findLast(columnTime => columnTime <= time)
})
const rasterForLead=(hour:number) => modelId.value==='glonet' ? hour : isAifsLayer.value || isConvectiveLayer.value ? (availableLeads.value.filter(value=>value<=hour).at(-1) ?? firstLead.value) : firstLead.value + Math.floor((hour-firstLead.value)/RASTER_STEP_HOURS)*RASTER_STEP_HOURS
const rasterLead=computed(() => rasterForLead(lead.value))
const modelDescription=computed(() => ({sfno:'SFNO forecast with ConvNeXt surface fields and accumulated precipitation when available.',glonet:'Global ocean conditions initialized from Copernicus Marine.'}[modelId.value]))
const manilaTime = new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const rainTime = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function rainTimeAt(hour: number, initialization = sourceInitialization.value) {
  const initializedAt = Date.parse(initialization ?? '')
  return Number.isFinite(initializedAt) ? rainTime.format(initializedAt + hour * 3600000) : `+${hour}h`
}
function rainDateAt(hour: number) {
  const initializedAt = Date.parse(sourceInitialization.value ?? '')
  return Number.isFinite(initializedAt) ? seriesDate.format(initializedAt + hour * 3600000) : `+${hour}h`
}
function rainPeriodLabel(period: DatedRainWindow) {
  const initialization = period.initialization ?? null
  const times = `${rainTimeAt(period.start, initialization)} – ${rainTimeAt(period.end, initialization)}`
  return initialization ? `${times} PHT` : times
}
const rainWindowStatus = computed(() => {
  if (!rainWindow.value || rasterOpacity.value <= 0) return ''
  if (!frameLoading.value && !error.value) return ''
  const period = renderedRainWindow.value
  const displayed = period ? `Showing ${rainPeriodLabel(period)}` : renderedLayer.value ? 'Showing the previous map' : ''
  return [frameLoading.value ? 'Updating map…' : '', displayed].filter(Boolean).join(' · ')
})
const formatManila=(date:Date) => manilaTime.format(date)+' PHT'
const initLabel=computed(() => sourceInitialization.value ? `Initialized ${formatManila(new Date(sourceInitialization.value))}` : 'Initialization unavailable')
const intervalStart = computed(() => {
  if (!isStepRainfall.value) return undefined
  const index = availableLeads.value.indexOf(rasterLead.value)
  return selectedLayer.value?.interval_starts?.[index]
})
const validTime = computed(() => {
  const init = sourceInitialization.value
  if (!init) return 'Select an available forecast'
  const initializedAt = new Date(init).getTime()
  const timeAt = (hour: number) => formatManila(new Date(initializedAt + hour * 3600000))
  const start = intervalStart.value
  return start === undefined ? timeAt(lead.value) : `${timeAt(start)} – ${timeAt(rasterLead.value)}`
})
const compactValidTime = computed(() => {
  const initializedAt = Date.parse(sourceInitialization.value ?? '')
  if (!Number.isFinite(initializedAt)) return validTime.value
  const end = initializedAt + (intervalStart.value === undefined ? lead.value : rasterLead.value) * 3600000
  const endDate = seriesDate.format(end)
  const endTime = seriesClock.format(end)
  if (intervalStart.value === undefined) return `${endDate}, ${endTime} PHT`
  const start = initializedAt + intervalStart.value * 3600000
  const startDate = seriesDate.format(start)
  return `${startDate}, ${seriesClock.format(start)} – ${startDate === endDate ? '' : `${endDate}, `}${endTime} PHT`
})
function timelineTimeAt(position: number) {
 const initializedAt = Date.parse(sourceInitialization.value ?? '')
 if (!Number.isFinite(initializedAt)) return ''
 const hour = firstLead.value + position
 const timeAt = (value: number) => formatManila(new Date(initializedAt + value * 3600000))
 const start = isStepRainfall.value ? selectedLayer.value?.interval_starts?.[availableLeads.value.indexOf(hour)] : undefined
 return start === undefined ? timeAt(hour) : `${timeAt(start)} – ${timeAt(hour)}`
}
const frameStatus = computed(() => {
  if (!selectedLayer.value || !overlayVisible.value) return ''
  const displayed = renderedLead.value === null ? '' : renderedLayer.value?.id === selectedLayer.value.id
    ? `On map +${renderedLead.value}h`
    : `On map ${renderedLayer.value?.label} · +${renderedLead.value}h`
  if (!frameLoading.value) return displayed
  const depth = selectedOcean.value?.depthLabel
  const pendingFrame = depth && depth !== renderedOcean.value?.depthLabel ? depth : `+${rasterLead.value}h`
  return [`Loading ${pendingFrame}`, displayed].filter(Boolean).join(' · ')
})
const frameCadence = computed(() => {
  if (!selectedLayer.value) return ''
  if (modelId.value === 'glonet') return lead.value > 240 ? 'Daily frames · Experimental' : 'Daily frames'
  if (isStepRainfall.value) {
    return intervalStart.value === undefined ? 'Native AIFS steps' : `${rasterLead.value - intervalStart.value}-hour rainfall total`
  }
  if (isConvectiveLayer.value) return 'Native forecast map frames'
  return isAifsLayer.value ? 'Total since initialization · 6-hour map frames' : '3-hour map frames'
})
function stepForecast(direction: -1 | 1) {
  pauseForScrub()
  leadIndex.value = Math.max(0, Math.min(leadSpan.value, leadIndex.value + direction * leadSliderStep.value))
}
function selectModel(id:string) { if (id === modelId.value && layerId.value) return; modelId.value=id; layerId.value=selectedModel.value?.layers[0]?.id || ''; leadIndex.value=0; depthIndex.value=0; playing.value=false; followCurrentTime=true; syncCurrentForecast() }
function chooseModel(id: string) {
 selectModel(id)
 emit('select-model', id)
}
function chooseLayer(layer:Layer) {
 layerPicker.value?.selectionMade()
 if (layer.id === layerId.value) return
 const previousLead = lead.value
 layerId.value = layer.id
 if (rainWindow.value) playing.value = false
 let targetLead = previousLead
 if (isAifsLayer.value) {
  const leads = availableLeads.value
  targetLead = previousLead === 0 && layer.id === 'precipitation'
    ? leads[1] ?? firstLead.value
    : leads.findLast(hour => hour <= previousLead) ?? firstLead.value
 }
 leadIndex.value = Math.max(0, Math.min(leadSpan.value, targetLead - firstLead.value))
}
function cancelPointRequest() {
 if (!pointAbort) return
 pointAbort.abort()
 pointAbort=undefined
 pointRequestKey=''
}
function selectStation(station: { id: number; lat: number; lon: number }) {
 selectedStationId.value = station.id
 coordinates.value = `${station.lat.toFixed(3)}°, ${station.lon.toFixed(3)}°`
 pointLocation.value = { lat: station.lat, lon: station.lon }
 if (map && markerClass.value) {
  if (marker) marker.setLngLat([station.lon, station.lat])
  else marker = new markerClass.value({ color: '#39d4c5' }).setLngLat([station.lon, station.lat]).addTo(map)
 }
}
function clearLocation() {
 cancelPointRequest()
 pointRequestKey=''
 pointLocation.value=null
 selectedStationId.value=null
 marker?.remove()
 marker=undefined
 coordinates.value=''
 pointValue.value=''
 pointDetail.value=''
}
async function updatePoint() {
 const location=pointLocation.value, run=sourceRun.value
 if (!location || !viewActive) return

 const identity=rasterIdentity()
 const waitingForLayer=renderedLayer.value && displayedIdentity !== identity
 if (!run || !selectedLayer.value || waitingForLayer) {
  cancelPointRequest()
  pointRequestKey=''
  pointValue.value=waitingForLayer ? 'Waiting for the selected forecast layer…' : 'Loading…'
  pointDetail.value=''
  return
 }

 const hour=renderedLead.value ?? rasterLead.value
 const params=new URLSearchParams({lat:String(location.lat),lon:String(location.lon),depth:String(hasOceanDepth.value ? depthIndex.value : 0)})
 if (rainWindow.value) params.set('start', String(rainWindow.value.start))
 const url=`/api/ai-models/point/${run}/${sourceModel.value}/${sourceField.value}/${hour}?${params}`
 const key=`${rasterFrameKey(hour)}:${url}`
 if (pointRequestKey===key) return
 cancelPointRequest()
 const controller=new AbortController()
 pointAbort=controller
 pointRequestKey=key
 pointValue.value='Loading…'
 pointDetail.value=''
 const noDataLabel = selectedOcean.value?.depthLabel ? 'No forecast at this depth' : 'No forecast data'
 try {
  const response=await fetch(url,{signal:controller.signal,cache:'no-store'})
  if(!response.ok) {
   const detail=await response.json().catch(()=>null)
   throw Error(detail?.detail || `HTTP ${response.status}`)
  }
  const result=await response.json()
  if(!controller.signal.aborted) {
   if (result.availability === 'below-terrain') {
    pointValue.value = 'Pressure level below terrain'
    if (typeof result.surface_pressure_hpa === 'number') pointDetail.value = `Model surface · ${result.surface_pressure_hpa.toFixed(0)} hPa`
    return
   }
   pointValue.value=typeof result.value==='number' ? `${result.value.toFixed(2)} ${result.unit}` : noDataLabel
   if (result.availability === 'model-below-terrain') pointDetail.value = 'Model value below terrain'
   const t=result.inputs?.temperature_c, rh=result.inputs?.relative_humidity_percent
   if(typeof t==='number' && typeof rh==='number') pointDetail.value=`Air ${t.toFixed(1)} °C · Humidity ${rh.toFixed(0)}%`
  }
 } catch(e) { if(!controller.signal.aborted) pointValue.value=e instanceof Error ? `Value unavailable (${e.message})` : 'Value unavailable' }
 finally { if(pointAbort===controller) pointAbort=undefined }
}
function pauseForScrub() { followCurrentTime=false; if (playing.value) playing.value=false }
function beginScrub() {
 if(!scrubActive) {
  scrubActive=true
  // Stop obsolete playback and pending tile requests before a drag begins.
  if(timer) clearTimeout(timer)
  cancelPrefetch()
  if(pendingId) { sequence++; cancelPending(); requestedRasterKey='' }
 }
 pauseForScrub()
}
function requestScrubRender() {
 if (!scrubActive) { updateRaster(); return }
 // Wait for a pause in the drag, rather than rendering every position passed.
 // Releasing the slider bypasses this delay in endScrub().
 if(scrubRenderTimer) clearTimeout(scrubRenderTimer)
 scrubRenderTimer=setTimeout(()=>{
  scrubRenderTimer=undefined
  if(!scrubActive) return
  updateRaster()
 },SCRUB_RENDER_INTERVAL_MS)
}
function endScrub() {
 if(!scrubActive) return
 scrubActive=false
 if(scrubRenderTimer) clearTimeout(scrubRenderTimer)
 scrubRenderTimer=undefined
 updateRaster()
}
function nextPlaybackIndex() {
 const next=lead.value+leadSliderStep.value
 return next>firstLead.value+leadSpan.value ? 0 : next-firstLead.value
}
function waitForTiles(promise:Promise<void>, maxWait:number) {
 return new Promise<void>(resolve=>{
  const timeout=setTimeout(resolve,maxWait)
  promise.then(()=>{clearTimeout(timeout);resolve()},()=>{clearTimeout(timeout);resolve()})
 })
}
function tileVersion(hour?:number) {
 const version = `${catalog.value?.tile_version ?? 1}-${selectedLayer.value?.sourceVersion ?? selectedModel.value?.version ?? 'unknown'}`
 const revision = hour === undefined ? '' : rasterRevision(hour)
 return revision ? `${version}-${revision}` : version
}
function tileUrl(hour:number) {
 const depthPath=hasOceanDepth.value ? `/depth/${depthIndex.value}` : ''
 const format=catalog.value?.tile_format === 'webp' ? '&format=webp' : ''
 const start=rainWindow.value ? `&start=${rainWindow.value.start}` : ''
 return `${window.location.origin}/api/ai-models/tiles/${sourceRun.value}/${sourceModel.value}/${sourceField.value}/${hour}${depthPath}/{z}/{x}/{y}.png?v=${tileVersion(hour)}${format}${start}`
}
function sfnoOverlayLead(hour: number): number | undefined {
 const model = sfnoOverlayModel.value
 if (!model || !model.leads.length) return
 const selectedInit = Date.parse(sourceInitialization.value ?? '')
 const sfnoInit = Date.parse(model.initialized_utc ?? '')
 const lead = Number.isFinite(selectedInit) && Number.isFinite(sfnoInit) ? hour + (selectedInit - sfnoInit) / 3600000 : hour
 return Number.isInteger(lead) && lead >= model.leads[0] && lead <= model.leads[model.leads.length - 1] ? lead : undefined
}
function sfnoOverlayVersion() { return `${catalog.value?.tile_version ?? 1}-${sfnoOverlayModel.value?.version ?? 'unknown'}` }
function vectorFrame(layer: Layer, hour: number) {
 const preference = vectorPreference(layer)
 if (!preference) return
 const kind = preference === 'current' ? 'current' : 'wind'
 if (preference === 'wind' && modelId.value === 'sfno') {
  const lead = sfnoOverlayLead(hour), model = sfnoOverlayModel.value
  if (lead === undefined || !model) return
  return { kind, preference, url: `/api/ai-models/wind-vectors/${model.run}/sfno/${lead}/{z}/{x}/{y}.json?v=${sfnoOverlayVersion()}` } as const
 }
 const route = preference === 'wind500' || preference === 'wind925' ? 'pressure-wind-vectors' : `${kind}-vectors`
 const leadPath = kind === 'current'
  ? `${hour}/depth/${hasOceanDepth.value ? depthIndex.value : 0}`
  : `${preference === 'wind500' ? 'wind500' : preference === 'wind925' ? 'wind925' : sourceModel.value}/${hour}`
 const url = `/api/ai-models/${route}/${sourceRun.value}/${leadPath}/{z}/{x}/{y}.json?v=${tileVersion()}`
 return { kind, preference, url } as const
}
function removeRaster(id?:string) {
 if (!map || !id) return
 removeForecastRaster(map, id)
}
function cancelPending() {
 pendingCleanup?.(); pendingCleanup=undefined
 removeRaster(pendingId); pendingId=undefined; frameLoading.value=false
}
function cancelPrefetch() {
 prefetchAbort?.abort(); prefetchAbort=undefined; prefetchHour=undefined; prefetchIdentity=''; prefetchPromise=undefined
}
function cancelPlaybackTimer() {
 if (timer !== undefined) clearTimeout(timer)
 timer=undefined
}
function updateRaster() {
 if (!map || !styleReady || !viewActive) return
 if (!selectedModel.value || !selectedLayer.value) {
  cancelPending()
  removeRaster(displayedId)
  rasterCache.clear(map)
  displayedId=undefined; displayedKey=''; displayedIdentity=''; requestedRasterKey=''
  renderedLead.value=null; renderedLayer.value=undefined; renderedOcean.value=undefined
  renderedRainWindow.value=undefined; renderedVectors.value=undefined; renderedHeightContours.value=undefined; renderedPressureContours.value=undefined
  return
 }

 const layer=selectedLayer.value
 const ocean=selectedOcean.value
 const accumulation=rainWindow.value && { ...rainWindow.value, initialization: sourceInitialization.value }
 const hour=rasterLead.value, identity=rasterIdentity(), requestKey=rasterFrameKey(hour)
 const vectors=vectorFrame(layer, hour)
 const pressureLead = sfnoOverlayLead(hour)
 const pressureContours = pressureOverlayAvailable.value && pressureLead !== undefined && sfnoOverlayModel.value
  ? `/api/ai-models/pressure-contours/${sfnoOverlayModel.value.run}/${pressureLead}/{z}/{x}/{y}.json?v=${sfnoOverlayVersion()}`
  : undefined
 const heightContours = layer.height_contours
  ? `/api/ai-models/height-contours/${sourceRun.value}/${hour}/{z}/{x}/{y}.json?v=${tileVersion()}`
  : undefined
 if (displayedId && displayedKey === requestKey) {
  if (pendingId) { sequence++; cancelPending() }
  requestedRasterKey=requestKey
  if (playing.value) schedulePlayback()
  return
 }
 if (requestedRasterKey === requestKey && pendingId) return
 requestedRasterKey=requestKey
 sequence++; cancelPlaybackTimer()
 if(prefetchHour!==undefined && (prefetchIdentity!==rasterFrameKey(prefetchHour) || (!playing.value && prefetchHour!==hour))) cancelPrefetch()
 cancelPending()

 const current=map
 const cached=rasterCache.take(current,requestKey)
 const id=cached ?? `forecast-${sequence}`
 pendingId=id; frameLoading.value=true
 const revealWhenReady=() => {
  if(pendingId!==id || !current.getSource(id) || !current.isSourceLoaded(id)) return
  pendingCleanup?.(); pendingCleanup=undefined
  current.setPaintProperty(id,'raster-opacity',rasterOpacity.value)
  if (displayedId && (displayedIdentity!==identity || isConvectiveLayer.value)) rasterCache.retain(current,displayedKey,displayedId)
  else removeRaster(displayedId)
  displayedId=id; displayedIdentity=identity; displayedKey=requestKey; pendingId=undefined
  renderedLayer.value=layer; renderedOcean.value=ocean; renderedLead.value=hour; frameLoading.value=false; lastRenderedAt=performance.now(); error.value=''
  renderedRainWindow.value=accumulation
  renderedVectors.value=vectors
  vectorsUnavailable.value=false
  renderedPressureContours.value=pressureContours
  pressureContoursUnavailable.value=false
  renderedHeightContours.value=heightContours
  heightContoursUnavailable.value=false
  if (playing.value) schedulePlayback()
 }
 if (cached) { revealWhenReady(); return }

 const onData=(event:MapSourceDataEvent) => { if(event.sourceId===id) revealWhenReady() }
 const onIdle=() => revealWhenReady()
 const timeout=setTimeout(()=>{
  if(pendingId!==id) return
  cancelPending(); requestedRasterKey=''; error.value='The forecast layer took too long to load. Try selecting the time or layer again.'
  if(playing.value) leadIndex.value=nextPlaybackIndex()
 },FRAME_TILE_TIMEOUT_MS)
 pendingCleanup=()=>{current.off('sourcedata',onData);current.off('idle',onIdle);clearTimeout(timeout)}
 current.on('sourcedata',onData)
 current.on('idle',onIdle)
 addForecastRaster(current,id,tileUrl(hour),rasterMaxZoom.value,layer.palette==='heat-risk')
}
function schedulePlayback() {
 cancelPlaybackTimer()
 if(!playing.value || rainWindow.value || !selectedModel.value || frameLoading.value || map?.isMoving()) return
 const snapshot=sequence
 const nextIndex=nextPlaybackIndex()
 const nextHour=firstLead.value+nextIndex
 const upcomingRaster=firstLead.value+(Math.floor(leadIndex.value/RASTER_STEP_HOURS)+1)*RASTER_STEP_HOURS
 const nextSlideHour=modelId.value==='glonet' ? nextHour : isAifsLayer.value || isConvectiveLayer.value ? (availableLeads.value.find(value=>value>rasterLead.value) ?? firstLead.value) : upcomingRaster>firstLead.value+leadSpan.value ? firstLead.value : upcomingRaster
 const nextFrameKey=rasterFrameKey(nextSlideHour)
 if(prefetchHour!==nextSlideHour || prefetchIdentity!==nextFrameKey || !prefetchPromise) {
  cancelPrefetch()
  const controller=new AbortController(); prefetchAbort=controller
  prefetchHour=nextSlideHour; prefetchIdentity=nextFrameKey
  const urls = map ? forecastTileUrls(map, tileUrl(nextSlideHour), rasterMaxZoom.value) : []
  prefetchPromise=prefetchForecastTiles(urls,controller.signal)
 }
 // Warm the next map view first. Hold the displayed frame for at least
 // one second, then wait for its visible tiles before advancing.
 const nextTilesReady=prefetchPromise ?? Promise.resolve()
 const holdMs=Math.max(0,PLAYBACK_FRAME_MS-(lastRenderedAt !== null ? performance.now()-lastRenderedAt : PLAYBACK_FRAME_MS))
 const scheduled=setTimeout(async()=>{
  if(!playing.value || snapshot!==sequence || frameLoading.value) return
  if(rasterForLead(nextHour)!==renderedLead.value) await waitForTiles(nextTilesReady,forecastPrefetchGraceMs)
  if(timer===scheduled && playing.value && snapshot===sequence && !frameLoading.value) {
   leadIndex.value=nextIndex
   if(modelId.value!=='glonet' && rasterLead.value===renderedLead.value) { lastRenderedAt=performance.now(); schedulePlayback() }
  }
 },holdMs)
 timer=scheduled
}

watch([sourceInitialization, layerId], syncCurrentForecast)
watch([modelId,layerId,rasterLead,depthIndex,leadSpan],()=>{ if(leadIndex.value>leadSpan.value) leadIndex.value=leadSpan.value; requestScrubRender() })
watch([pointLocation, renderedLayer, renderedLead, renderedRainWindow, rasterIdentity], () => { void updatePoint() })
watch([pointLocation, seriesIdentity], () => { void updateSeries() })
watch(() => rasterFrameKey(rasterLead.value), requestScrubRender)
watch(rainWindow, (period) => { if (period) playing.value = false })
watch(showStations, enabled => { if (!enabled) selectedStationId.value = null })
watch(showPressureContours, () => { pressureContoursUnavailable.value = false })
watch(showHeightContours, () => { heightContoursUnavailable.value = false })
watch(showRenderedVectors, () => { vectorsUnavailable.value = false })
watch(() => props.preferredModel, (model) => {
 if (model && selectionInitialized) selectModel(model)
})
watch(rasterOpacity, (opacity) => {
  if (displayedId && map?.getLayer(displayedId)) map.setPaintProperty(displayedId, 'raster-opacity', opacity)
})
watch(playing,(active)=>{ if(active) schedulePlayback(); else { cancelPlaybackTimer(); cancelPrefetch() } })
function combineAtmosphere(input:Catalog):Catalog {
 const sfno=input.models.find(m=>m.id==='sfno')
 sfnoOverlayModel.value = sfno
 const conv=input.models.find(m=>m.id==='convnext')
 if (!sfno) return {...input,models:input.models.filter(m=>m.id!=='convnext')}
 // Never combine products from different initializations or archives.
 const matching=conv && conv.run===sfno.run && conv.initialized_utc===sfno.initialized_utc ? conv : undefined
 const preferred=new Set(['wind','temperature','humidity','heatindex'])
 const sourceLayer=(layer:Layer, model:Model, id=layer.id):Layer => ({
  ...layer,id,sourceModel:model.id,sourceField:layer.id,sourceVersion:layer.source_version ?? model.version,
  leads:layer.leads ?? model.leads,
  label: layer.id === 'precipitation' ? 'Accumulated precipitation' : layer.id === 'rainfall' ? 'Rainfall' : layer.label,
  description: layer.id === 'precipitation'
    ? layer.accumulation_windows ? 'Total rainfall between the selected AIFS forecast times.' : 'Total rainfall since initialization. The color scale is logarithmic.'
    : layer.id === 'rainfall'
      ? 'Rainfall during each native AIFS forecast interval. The color scale is logarithmic.'
      : `Source: ${model.id === 'convnext' ? 'ConvNeXt downscaled from SFNO' : 'SFNO'}. ${layer.description ?? ''}`.trim(),
 })
 const layers=sfno.layers.filter(layer => !layer.pressure_hpa).map(layer=>{
  const replacement=preferred.has(layer.id) ? matching?.layers.find(item=>item.id===layer.id) : undefined
  return replacement && matching ? sourceLayer(replacement,matching) : sourceLayer(layer,sfno)
 })
 if(matching) for(const layer of matching.layers) {
  if (layer.pressure_hpa) continue
  if(layer.id==='pressure') layers.push(sourceLayer(layer,matching,'surfacepressure'))
  else if(!['precipitation', 'rainfall'].includes(layer.id) && !layers.some(item=>item.id===layer.id)) layers.push(sourceLayer(layer,matching))
 }
 const pressureLayers = sfno.layers.filter(layer => layer.pressure_hpa && layer.id === 'height500')
 layers.splice(3, 0, ...pressureLayers.map(layer => sourceLayer(layer, sfno)))
 return {...input,models:input.models.filter(m=>m.id!=='convnext').map(m=>m.id==='sfno' ? {...m,layers} : m)}
}
async function refreshCatalog() {
 if (catalogAbort || !viewActive || document.visibilityState === 'hidden') return
 const controller = new AbortController()
 catalogAbort = controller
 try {
  const response=await fetch('/api/ai-models/catalog',{cache:'no-store',signal:controller.signal})
  if(!response.ok) throw Error('Forecast service is unavailable.')
  const raw=await response.json() as Catalog
  if (controller.signal.aborted) return
  if (!Array.isArray(raw.models)) throw Error('Forecast catalog is invalid.')
  const next=combineAtmosphere(raw)
  const previousLayer = selectedLayer.value
  const previousRun = sourceRun.value
  const previousLead = lead.value
  catalog.value=next
  if (!followCurrentTime && previousLayer && selectedLayer.value?.id === previousLayer.id && sourceRun.value === previousRun) {
   await nextTick() // Update the range maximum before assigning its new relative value.
   if (controller.signal.aborted) return
   leadIndex.value = Math.max(0, Math.min(leadSpan.value, previousLead - firstLead.value))
  }
  if(catalogRetry) { clearTimeout(catalogRetry); catalogRetry=undefined }
  error.value=''
  if (!selectionInitialized && next.models.length) {
   const requestedParam=props.preferredModel ?? new URLSearchParams(window.location.search).get('model')
   const requested=requestedParam==='convnext' ? 'sfno' : requestedParam
   const initial=next.models.find(m=>m.id===requested)?.id ?? next.models.find(m=>m.id===modelId.value)?.id ?? next.models[0].id
   selectionInitialized=true
   selectModel(initial)
  } else if (next.models.length && !selectedModel.value) {
   selectModel(next.models[0].id)
  } else if (selectedModel.value && !selectedLayer.value && selectedModel.value.layers.length) {
   layerId.value=selectedModel.value.layers[0].id
  }
  syncCurrentForecast()
  if (selectedModel.value?.depths_m?.length && depthIndex.value >= selectedModel.value.depths_m.length) depthIndex.value=0
  if (!next.models.length) error.value=next.message || 'No completed forecast is available.'
 } catch(e) {
  if (!controller.signal.aborted && !catalog.value) {
   error.value=e instanceof Error ? e.message : 'Forecast service is unavailable.'
   if(!catalogRetry && componentActive) catalogRetry=setTimeout(()=>{catalogRetry=undefined;void refreshCatalog()},3000)
  }
 } finally {
  if (catalogAbort === controller) {
   loading.value=false
   catalogAbort=undefined
  }
 }
}
function handleCatalogFocus() { updateClock(); void refreshCatalog() }
function changeProjection(next: ForecastProjection) {
 if (!map || !mapContainer.value || !styleReady || next === projection.value) return
 projectionController.change(map, mapContainer.value, usesMapbox.value, next)
 projection.value = next
}
function mountMap() {
 const generation = ++mapGeneration
 return loadForecastMap(props.mapboxToken).then(({library:gl,isMapbox})=>{
  if (generation !== mapGeneration || !componentActive || !viewActive || !mapContainer.value) return
  const minimumZoom=projection.value === 'globe' ? 0 : Math.max(0,Math.min(12,Math.log2(mapContainer.value.clientWidth/512)))
  markerClass.value = gl.Marker
  map=new gl.Map(forecastMapOptions(mapContainer.value,props.mapboxToken,minimumZoom,savedCamera))
  mapReady.value=true
  if (pointLocation.value) {
   const { lat, lon } = pointLocation.value
   marker=new gl.Marker({color:'#39d4c5'}).setLngLat([lon,lat]).addTo(map)
  }
  // The style is ready before every basemap tile has finished loading. Start
  // forecast requests at that point instead of serializing them behind OSM.
  map.on('resize',()=>{if(map && mapContainer.value) {
   rasterCache.clear(map)
   map.setMinZoom(projection.value === 'globe' ? 0 : Math.max(0,Math.min(12,Math.log2(mapContainer.value.clientWidth/512))))
  }})
  map.on('error',()=>{if(isMapbox && !styleReady) mapError.value='The Mapbox basemap could not load. Check the configured public token and connection.'})
  map.on('style.load',()=>{if(map) projectionController.restore(map,isMapbox,projection.value);if(isMapbox && map) ensureForecastCoastline(map);styleReady=true;styleLoaded.value=true;mapError.value='';updateRaster()})
  map.on('webglcontextlost',()=>{contextLost.value=true;mapReady.value=false;playing.value=false})
  map.on('webglcontextrestored',()=>{contextLost.value=false;mapReady.value=true;updateRaster()})
  map.on('movestart',()=>{cancelPlaybackTimer(); cancelPrefetch(); if(map) rasterCache.clear(map)})
  map.on('moveend',()=>{cameraControls.clear(); if(playing.value) schedulePlayback()})
  map.on('click', (event) => {
   selectedStationId.value = null
   const { lng, lat } = event.lngLat.wrap()
   if (pointLocation.value?.lat === lat && pointLocation.value.lon === lng) return
   coordinates.value=`${lat.toFixed(3)}°, ${lng.toFixed(3)}°`
   pointLocation.value={lat,lon:lng}
   if (marker) marker.setLngLat([lng,lat])
   else marker=new gl.Marker({color:'#39d4c5'}).setLngLat([lng,lat]).addTo(map!)
  })
 }).catch(()=>{if(componentActive && generation === mapGeneration) mapError.value='The interactive map could not be loaded. Refresh the page to try again.'})
}
function releaseMap() {
 mapGeneration++
 catalogAbort?.abort()
 catalogAbort=undefined
 cameraControls.clear()
 cancelPlaybackTimer()
 if (scrubRenderTimer) clearTimeout(scrubRenderTimer)
 scrubRenderTimer=undefined
 scrubActive=false
 cancelPrefetch()
 cancelPending()
 cancelPointRequest()
 seriesAbort?.abort()
 if (map) {
  savedCamera=forecastCamera(map)
  rasterCache.clear(map)
  marker?.remove()
  map.remove()
 }
 map=undefined; marker=undefined
 mapReady.value=false; styleReady=false; styleLoaded.value=false; contextLost.value=false
 mapError.value=''
 displayedId=undefined; displayedKey=''; displayedIdentity=''; requestedRasterKey=''
 renderedLead.value=null; renderedLayer.value=undefined; renderedOcean.value=undefined; lastRenderedAt=null
 renderedRainWindow.value=undefined; renderedVectors.value=undefined; vectorsUnavailable.value=false
 renderedHeightContours.value=undefined; heightContoursUnavailable.value=false
 renderedPressureContours.value=undefined; pressureContoursUnavailable.value=false
}
onMounted(()=>{
 componentActive=true
 if (viewActive) void mountMap()
 window.addEventListener('focus',handleCatalogFocus)
 document.addEventListener('visibilitychange',handleCatalogFocus)
 void refreshCatalog()
 catalogTimer=setInterval(()=>{updateClock(); void refreshCatalog()},30000)
})
watch(convectiveFramesPending, (pending, _previous, onCleanup) => {
 if (!pending) return
 const timer = setInterval(() => { void refreshCatalog() }, 5000)
 onCleanup(() => clearInterval(timer))
})
onActivated(() => {
 if (viewActive) return
 viewActive=true
 void mountMap()
 void refreshCatalog()
 void updateSeries()
})
onDeactivated(() => {
 viewActive=false
 playing.value=false
 releaseMap()
})
onBeforeUnmount(()=>{
 componentActive=false
 viewActive=false
 if(catalogTimer) clearInterval(catalogTimer)
 if(catalogRetry) clearTimeout(catalogRetry)
 window.removeEventListener('focus',handleCatalogFocus)
 document.removeEventListener('visibilitychange',handleCatalogFocus)
 releaseMap()
})
</script>

