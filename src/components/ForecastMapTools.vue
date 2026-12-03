<template>
  <div class="map-tools" role="group" aria-label="Map controls">
    <div class="map-tool-group">
      <button class="forecast-icon-button" type="button" aria-label="Zoom in" title="Zoom in" :disabled="!ready" @click="emit('zoom-in')">
        <span class="forecast-icon i-mdi-plus" aria-hidden="true"></span>
      </button>
      <button class="forecast-icon-button" type="button" aria-label="Zoom out" title="Zoom out" :disabled="!ready" @click="emit('zoom-out')">
        <span class="forecast-icon i-mdi-minus" aria-hidden="true"></span>
      </button>
      <button class="forecast-icon-button" type="button" aria-label="Center on the Philippines" title="Center on the Philippines" :disabled="!ready" @click="emit('reset-view')">
        <span class="forecast-icon i-mdi-crosshairs-gps" aria-hidden="true"></span>
      </button>
      <button v-if="showCurrent" class="forecast-icon-button forecast-current-control" type="button" aria-label="Return to current forecast time"
        title="Return to current forecast time" :disabled="!canReturnCurrent" @click="emit('return-current')">
        <span class="forecast-icon i-mdi-clock-fast" aria-hidden="true"></span>
      </button>
    </div>
    <div class="map-tool-group map-display" @keydown.esc.stop="closeDisplay">
      <button ref="displayButton" class="forecast-icon-button" type="button" aria-label="Forecast overlay settings" title="Forecast overlay settings"
        :aria-expanded="displayOpen" aria-controls="forecast-display-controls" @click="displayOpen = !displayOpen">
        <span class="forecast-icon i-mdi-tune-variant" aria-hidden="true"></span>
      </button>
      <div v-if="displayOpen" id="forecast-display-controls" class="forecast-surface display-controls">
        <ForecastDisplayToggle v-model="overlayVisible" class="forecast-overlay-visibility" label="Show forecast overlay" />
        <label class="opacity-heading" for="forecast-opacity">Overlay opacity <output>{{ opacity }}%</output></label>
        <input id="forecast-opacity" v-model.number="opacity" class="forecast-range" type="range" min="0" max="100" step="5"
          :disabled="!overlayVisible" :aria-valuetext="`${opacity}%`" :style="{ '--range-progress': `${opacity}%` }" />
        <fieldset class="forecast-projection" :disabled="!ready">
          <legend>Map view</legend>
          <div>
            <button type="button" :aria-pressed="projection === 'mercator'" @click="emit('projection', 'mercator')">2D map</button>
            <button type="button" :aria-pressed="projection === 'globe'" @click="emit('projection', 'globe')">3D globe</button>
          </div>
        </fieldset>
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import ForecastDisplayToggle from './ForecastDisplayToggle.vue'

defineProps<{ ready: boolean; showCurrent?: boolean; canReturnCurrent?: boolean; projection: 'mercator' | 'globe' }>()
const emit = defineEmits<{ 'zoom-in': []; 'zoom-out': []; 'reset-view': []; 'return-current': []; projection: [value: 'mercator' | 'globe'] }>()
const overlayVisible = defineModel<boolean>('visible', { required: true })
const opacity = defineModel<number>('opacity', { required: true })
const displayOpen = ref(false)
const displayButton = ref<HTMLButtonElement>()

function closeDisplay() {
  if (!displayOpen.value) return
  displayOpen.value = false
  displayButton.value?.focus()
}
</script>
