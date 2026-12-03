<template>
  <div class="forecast-sidebar" @keydown.esc="closePanel">
    <div class="forecast-sidebar-heading">
      <button ref="panelToggle" class="forecast-panel-toggle forecast-surface" type="button"
        :aria-expanded="panelOpen" :aria-label="label ? `Forecast layers: ${label}` : 'Forecast layers'"
        :title="label ? `Forecast layers: ${label}` : 'Forecast layers'" aria-controls="forecast-layer-panel" @click="togglePanel">
        <span class="forecast-icon i-mdi-layers-outline" aria-hidden="true"></span>
        <span class="forecast-toggle-copy">
          <span class="forecast-toggle-title">Forecast layers</span>
          <span class="forecast-toggle-title-short">Layers</span>
          <small v-if="label">{{ label }}</small>
        </span>
        <span class="forecast-icon" :class="panelOpen ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'" aria-hidden="true"></span>
      </button>
    </div>
    <aside v-show="panelOpen" id="forecast-layer-panel" class="forecast-panel forecast-surface" aria-label="Forecast layers">
      <slot />
    </aside>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { forecastCompactQuery } from '../lib/forecastMapProvider'
defineProps<{ label?: string }>()

const panelOpen = ref(true)
const panelToggle = ref<HTMLButtonElement>()

function togglePanel() {
  panelOpen.value = !panelOpen.value
}
function closePanel() {
  if (!panelOpen.value) return
  panelOpen.value = false
  panelToggle.value?.focus()
}
function selectionMade() {
  if (window.matchMedia(forecastCompactQuery).matches) closePanel()
}

onMounted(() => { panelOpen.value = !window.matchMedia(forecastCompactQuery).matches })
defineExpose({ selectionMade })
</script>
