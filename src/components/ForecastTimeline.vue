<template>
  <section class="forecast-surface forecast-timeline" aria-label="Forecast timeline">
    <div class="forecast-transport" role="group" aria-label="Forecast playback">
      <button class="forecast-icon-button forecast-skip" type="button" aria-label="Previous forecast time" title="Previous forecast time"
        :disabled="disabled || position <= 0" @click="emit('step', -1)">
        <span class="forecast-icon i-mdi-skip-previous" aria-hidden="true"></span>
      </button>
      <button class="forecast-icon-button forecast-play" type="button" :disabled="disabled || max <= 0"
        :aria-label="playing ? 'Pause forecast' : 'Play forecast'" :title="playing ? 'Pause forecast' : 'Play forecast'" @click="emit('toggle-play')">
        <span class="forecast-icon" :class="playing ? 'i-mdi-pause' : 'i-mdi-play'" aria-hidden="true"></span>
      </button>
      <button class="forecast-icon-button forecast-skip" type="button" aria-label="Next forecast time" title="Next forecast time"
        :disabled="disabled || position >= max" @click="emit('step', 1)">
        <span class="forecast-icon i-mdi-skip-next" aria-hidden="true"></span>
      </button>
    </div>
    <div class="forecast-time-heading">
      <strong :title="validTime" :aria-label="validTime">
        <span class="forecast-full-time" aria-hidden="true">{{ validTime }}</span>
        <span class="forecast-compact-time" aria-hidden="true">{{ compactValidTime || validTime }}</span>
      </strong>
      <span v-if="loading" class="forecast-time-loading" role="status" aria-label="Loading forecast frame"></span>
    </div>
    <div class="forecast-timeline-range" @pointermove="previewAtPointer" @pointerleave="previewPosition = undefined" @pointerdown="previewPosition = undefined">
      <span v-if="previewPosition !== undefined && previewTime" class="forecast-hover-preview" :style="previewStyle" aria-hidden="true">{{ previewTime }}</span>
      <span v-if="nowPosition !== undefined && max > 0" class="forecast-now-marker" :style="{ left: nowProgress }" title="Current hour" role="img" aria-label="Current hour"></span>
    <input v-model.number="position" class="forecast-range" type="range" min="0" :max="max" :step="step"
      :disabled="disabled || max <= 0" aria-label="Forecast time" :aria-valuetext="validTime" :style="{ '--range-progress': progress }"
      @pointerdown="emit('begin-scrub')" @pointerup="emit('end-scrub')" @pointercancel="emit('end-scrub')"
      @keydown="handleRangeKey" @keyup="emit('end-scrub')" @blur="emit('end-scrub')" @input="emit('scrub')" @change="emit('end-scrub')" />
    </div>
    <ForecastDockDetails label="Forecast time details" icon="i-mdi-clock-outline">
      <div class="legend-heading">
        <strong>{{ validTime }}</strong>
        <span v-if="frameLabel">{{ frameLabel }}</span>
      </div>
      <div v-if="startLabel || endLabel" class="forecast-time-bounds" aria-hidden="true"><span>{{ startLabel }}</span><span>{{ endLabel }}</span></div>
      <div v-if="status || cadence" class="forecast-time-caption">
        <span v-if="status">{{ status }}</span>
        <span v-if="cadence">{{ cadence }}</span>
      </div>
      <div v-if="max > 0" class="forecast-mobile-steps" role="group" aria-label="Step through forecast">
        <button type="button" :disabled="disabled || position <= 0" @click="emit('step', -1)">Previous step</button>
        <button type="button" :disabled="disabled || position >= max" @click="emit('step', 1)">Next step</button>
      </div>
    </ForecastDockDetails>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ForecastDockDetails from './ForecastDockDetails.vue'

const props = withDefaults(defineProps<{
  max: number
  nowPosition?: number
  step?: number
  playing: boolean
  disabled?: boolean
  loading?: boolean
  validTime: string
  compactValidTime?: string
  timeAtPosition?: (position: number) => string
  frameLabel?: string
  startLabel?: string
  endLabel?: string
  status?: string
  cadence?: string
}>(), { step: 1 })
const position = defineModel<number>({ required: true })
const emit = defineEmits<{
  'toggle-play': []
  step: [direction: -1 | 1]
  'begin-scrub': []
  scrub: []
  'end-scrub': []
}>()
const previewPosition = ref<number>()
const previewTime = computed(() => previewPosition.value === undefined ? '' : props.timeAtPosition?.(previewPosition.value))
const previewStyle = computed(() => {
  const ratio = (previewPosition.value ?? 0) / props.max
  return { left: `calc(8px + (100% - 16px) * ${ratio})`, transform: `translateX(-${ratio * 100}%)` }
})
function previewAtPointer(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || event.buttons || props.disabled || props.max <= 0 || !props.timeAtPosition) {
    previewPosition.value = undefined
    return
  }
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (bounds.width <= 16) return
  const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left - 8) / (bounds.width - 16)))
  previewPosition.value = Math.max(0, Math.min(props.max, Math.round(ratio * props.max / props.step) * props.step))
}
const nowProgress = computed(() => `calc(8px + (100% - 16px) * ${(props.nowPosition ?? 0) / props.max})`)
const progress = computed(() => props.max > 0 ? `${100 * position.value / props.max}%` : '0%')
const rangeKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'])

function handleRangeKey(event: KeyboardEvent) {
  if (rangeKeys.has(event.key)) emit('begin-scrub')
}
</script>
