<template>
  <section class="forecast-surface forecast-legend" :aria-label="overlayVisible ? 'Forecast color scale' : 'Forecast information'">
    <span class="forecast-legend-unit" :title="layer.label">{{ legendUnit }}</span>
    <span v-if="!overlayVisible" class="forecast-legend-hidden">Overlay hidden</span>
    <div v-else-if="bands" class="forecast-legend-bands" aria-hidden="true">
      <i v-for="band in bands" :key="band.label" :style="{ backgroundColor: band.color }"></i>
    </div>
    <div v-else class="forecast-legend-scale" :class="{ 'forecast-legend-scale-cape': layer.id === 'cape' }">
      <div class="forecast-color-ramp" :style="{ backgroundImage: gradient }" aria-hidden="true"></div>
      <div class="forecast-scale-ticks">
        <span v-for="tick in ticks" :key="tick.position" :style="{ left: `${tick.position}%` }"
          :class="{ 'forecast-cape-secondary-tick': layer.id === 'cape' && (tick.position === 25 || tick.position === 75) }"
        >{{ tick.label }}</span>
      </div>
    </div>
    <ForecastDockDetails ref="details" label="Forecast and legend details" icon="i-mdi-information-outline">
      <div class="legend-heading">
        <div class="forecast-legend-title">
          <strong>{{ layer.label }}</strong>
          <span>{{ layer.unit }}</span>
        </div>
        <button class="forecast-icon-button forecast-legend-close" type="button" aria-label="Close forecast details"
          title="Close forecast details" @click="details?.close(true)">
          <span class="forecast-icon i-mdi-close" aria-hidden="true"></span>
        </button>
      </div>
      <p class="forecast-legend-summary">{{ summary }}</p>
      <p v-if="description && description !== summary" class="forecast-legend-context">{{ description }}</p>
      <p v-if="!overlayVisible" class="forecast-legend-context">Forecast overlay is hidden.</p>
      <p v-if="context" class="forecast-legend-context">{{ context }}</p>
      <p v-if="layer.palette === 'rainfall' && !context?.includes('Logarithmic')" class="forecast-legend-context">Logarithmic color scale</p>
      <div v-if="bands" class="forecast-risk-scale">
        <div v-for="band in bands" :key="band.label">
          <i :style="{ backgroundColor: band.color }" aria-hidden="true"></i>
          <span>{{ band.label }}</span>
          <span v-if="band.range">{{ band.range }}</span>
        </div>
        <small v-if="layer.palette === 'heat-risk'">PAGASA heat index · shaded conditions</small>
      </div>
      <div class="forecast-coverage-key">
        <i :class="{ 'forecast-water-swatch': ocean }" :style="ocean ? { backgroundColor: forecastWaterColor } : undefined"
          aria-hidden="true"></i>
        <span v-if="layer.pressure_hpa && layer.id !== 'height500'">Unshaded areas · Below terrain or no data</span>
        <span v-else>{{ ocean ? 'Unshaded water' : 'Unshaded areas' }} · {{ depthLabel ? 'No forecast at this depth' : 'No forecast data' }}</span>
      </div>
    </ForecastDockDetails>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ForecastDockDetails from './ForecastDockDetails.vue'
import { forecastWaterColor } from '../lib/forecastMapProvider'

const props = withDefaults(defineProps<{
  layer: {
    id?: string
    label: string
    unit: string
    palette: string
    min: number
    max: number
    pressure_hpa?: number
    color_stops?: { position: number; color: string }[]
  }
  context?: string
  summary: string
  description?: string
  overlayVisible?: boolean
  ocean?: boolean
  depthLabel?: string
}>(), { overlayVisible: true })
const details = ref<InstanceType<typeof ForecastDockDetails>>()
// Colors match the forecast tile renderer's PALETTES in visualization_service/tiles.py.
const colors: Record<string, string[]> = {
  'wind-surface': ['#33215c', '#126f9b', '#82a92c', '#d87820', '#741b59'],
  turbo: ['#30123b', '#3268e7', '#23d2af', '#f9fb0e', '#7a0403'],
  solar: ['#3f291d', '#8b3e13', '#d66b13', '#f4ac2c', '#fff1a8'],
  viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
  temperature: ['#313695', '#4575b4', '#ffffbf', '#f46d43', '#a50026'],
  pressure: ['#313695', '#74add1', '#ffffbf', '#f46d43', '#a50026'],
  precipitation: ['#f7fcf5', '#74c476', '#238b45', '#3182bd', '#08306b'],
  rainfall: ['#f2f7f8', '#a1d8f5', '#3695d7', '#29aa6f', '#fac537', '#b91b2a'],
}

const heatBands = [
  { label: 'Below caution', range: '<27°', color: '#63abc0' },
  { label: 'Caution', range: '27–<33°', color: '#f3d568' },
  { label: 'Extreme caution', range: '33–<42°', color: '#f59241' },
  { label: 'Danger', range: '42–<52°', color: '#dc4d3c' },
  { label: 'Extreme danger', range: '52°+', color: '#832d58' },
]
const bands = computed(() => {
  if (props.layer.palette === 'heat-risk') return heatBands
})
const legendUnit = computed(() => {
  if (props.layer.palette === 'heat-risk') return 'Heat risk'
  return props.layer.unit
})

const rainAmounts = [0, 1, 5, 20, 50, 250]
const rainPosition = (amount: number) => 100 * Math.log1p(amount) / Math.log1p(250)
const linearPositions = [0, 25, 50, 75, 100]
const formatValue = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 })
const ticks = computed(() => {
  const { palette, min, max } = props.layer
  if (palette === 'rainfall') {
    return rainAmounts.map(amount => ({ position: rainPosition(amount), label: amount === 250 ? '250+' : String(amount) }))
  }
  if (palette === 'cin') {
    return [-500, -300, -200, -100, 0].map(amount => ({
      position: 100 * (amount - min) / (max - min),
      label: formatValue.format(amount),
    }))
  }
  return linearPositions.map(position => ({ position, label: formatValue.format(min + (max - min) * position / 100) }))
})
const gradient = computed(() => {
  const { palette, color_stops: publishedStops } = props.layer
  if (publishedStops && publishedStops.length > 1) {
    return `linear-gradient(90deg, ${publishedStops.map(({ color, position }) => `${color} ${100 * position}%`).join(', ')})`
  }
  const stops = palette === 'rainfall' ? rainAmounts.map(rainPosition) : linearPositions
  const ramp = colors[palette] || colors.viridis
  return `linear-gradient(90deg, ${ramp.map((color, index) => `${color} ${stops[index]}%`).join(', ')})`
})
</script>
