<template>
  <section class="forecast-surface forecast-rain-window" aria-label="Rainfall accumulation period">
    <div class="rain-window-heading">
      <div class="rain-range-readout" role="group" :aria-label="`From ${timeAt(start)} to ${timeAt(end)} PHT`">
        <span class="rain-range-period" :title="`From ${timeAt(start)} to ${timeAt(end)} PHT`">
          <strong>{{ timeAt(start) }} – {{ timeAt(end) }}</strong> <small>PHT</small>
        </span>
        <span class="rain-window-duration">{{ end - start }} h</span>
      </div>
      <ForecastDockDetails label="Rainfall presets" icon="i-mdi-clock-outline">
        <div class="rain-window-presets" role="group" aria-label="Rainfall period presets">
          <button v-for="hours in [24, 72]" :key="hours" type="button"
            :disabled="!leads.includes(start + hours)" :aria-pressed="end - start === hours"
            :title="`Set a ${hours}-hour period from the selected start`" @click="emit('change', start, start + hours)">
            {{ hours }} h
          </button>
          <button type="button" :aria-pressed="start === leads[0] && end === leads.at(-1)"
            @click="emit('change', first, last)">Full forecast</button>
        </div>
      </ForecastDockDetails>
    </div>
    <div ref="rail" class="rain-range-rail" :class="{ 'is-dragging': !!drag }"
      @pointerdown="beginDrag" @pointermove="moveDrag" @pointerup="finishDrag"
      @pointercancel="cancelDrag" @lostpointercapture="cancelDrag">
      <div class="rain-range-track" aria-hidden="true"></div>
      <div data-rain-selection class="rain-range-selection" :style="{ left: position(start), right: 100 - percent(end) + '%' }"
        aria-hidden="true" title="Drag to move the selected period"></div>
      <button v-for="handle in handles" :key="handle.name" type="button" role="slider" class="rain-range-thumb"
        :data-rain-handle="handle.name" :style="{ left: position(handle.value) }" :aria-label="handle.label"
        :aria-valuemin="handle.min" :aria-valuemax="handle.max" :aria-valuenow="handle.value"
        :aria-valuetext="`${timeAt(handle.value)} PHT`" @keydown="moveWithKey($event, handle.name)"></button>
    </div>
    <div class="rain-range-ticks" aria-hidden="true">
      <span v-for="tick in ticks" :key="tick" :style="{ left: position(tick) }">{{ dateAt(tick) }}</span>
    </div>
    <p v-if="status" class="rain-window-status" role="status" :title="status">{{ status }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import ForecastDockDetails from './ForecastDockDetails.vue'

const props = defineProps<{
  leads: number[]
  start: number
  end: number
  timeAt: (hour: number) => string
  dateAt: (hour: number) => string
  status: string
}>()
const emit = defineEmits<{ change: [start: number, end: number]; 'begin-scrub': []; 'end-scrub': [] }>()
type Handle = 'start' | 'end'
type RangeDrag = {
  pointerId: number
  target: Handle | 'selection'
  offset: number
  initialStart: number
  initialEnd: number
}

const rail = ref<HTMLDivElement>()
const drag = shallowRef<RangeDrag>()
const first = computed(() => props.leads[0])
const last = computed(() => props.leads[props.leads.length - 1])
const duration = computed(() => last.value - first.value)
const startIndex = computed(() => props.leads.indexOf(props.start))
const endIndex = computed(() => props.leads.indexOf(props.end))
const handles = computed(() => [
  { name: 'start' as const, label: 'Accumulation start', value: props.start, min: first.value, max: props.leads[endIndex.value - 1] },
  { name: 'end' as const, label: 'Accumulation end', value: props.end, min: props.leads[startIndex.value + 1], max: last.value },
])
const ticks = computed(() => [...new Set(
  [0, 0.25, 0.5, 0.75, 1].map(fraction =>
    props.leads[nearestIndex(first.value + duration.value * fraction, 0, props.leads.length - 1)]),
)].filter((tick, index, all) =>
  index === 0 || index === all.length - 1 ||
  (props.dateAt(tick) !== props.dateAt(all[index - 1]) && props.dateAt(tick) !== props.dateAt(last.value)),
))
const percent = (hour: number) => 100 * (hour - first.value) / duration.value
const position = (hour: number) => percent(hour) + '%'

function nearestIndex(hour: number, min: number, max: number) {
  let nearest = min
  for (let index = min + 1; index <= max; index++) {
    if (Math.abs(props.leads[index] - hour) < Math.abs(props.leads[nearest] - hour)) nearest = index
  }
  return nearest
}

function pointerHour(clientX: number) {
  const rect = rail.value!.getBoundingClientRect()
  return first.value + (clientX - rect.left) / (rect.width || 1) * duration.value
}

function beginDrag(event: PointerEvent) {
  if (event.button !== 0 || drag.value) return
  const target = event.target as HTMLElement
  const thumb = target.closest<HTMLButtonElement>('[data-rain-handle]')
  const hour = pointerHour(event.clientX)
  const closest = Math.abs(hour - props.start) <= Math.abs(hour - props.end) ? 'start' : 'end'
  const active = (thumb?.dataset.rainHandle as Handle | undefined)
    ?? (target.closest('[data-rain-selection]') ? 'selection' : closest)
  const anchor = active === 'end' ? props.end : props.start
  const offset = thumb || active === 'selection' ? hour - anchor : 0
  drag.value = { pointerId: event.pointerId, target: active, offset, initialStart: startIndex.value, initialEnd: endIndex.value }
  event.preventDefault()
  thumb?.focus({ preventScroll: true })
  rail.value!.setPointerCapture?.(event.pointerId)
  emit('begin-scrub')
  if (!thumb && active !== 'selection') moveDrag(event)
}

function moveDrag(event: PointerEvent) {
  const active = drag.value
  if (!active || active.pointerId !== event.pointerId) return
  const hour = pointerHour(event.clientX) - active.offset
  const leads = props.leads
  if (active.target === 'selection') {
    const span = active.initialEnd - active.initialStart
    const index = nearestIndex(hour, 0, leads.length - 1 - span)
    emit('change', leads[index], leads[index + span])
  } else if (active.target === 'start') {
    emit('change', leads[nearestIndex(hour, 0, endIndex.value - 1)], props.end)
  } else {
    emit('change', props.start, leads[nearestIndex(hour, startIndex.value + 1, leads.length - 1)])
  }
}

function finishDrag(event: PointerEvent) {
  moveDrag(event)
  cancelDrag(event)
}

function cancelDrag(event: PointerEvent) {
  if (drag.value?.pointerId !== event.pointerId) return
  drag.value = undefined
  emit('end-scrub')
}

function moveWithKey(event: KeyboardEvent, handle: Handle) {
  const from = handle === 'start'
  const min = from ? 0 : startIndex.value + 1
  const max = from ? endIndex.value - 1 : props.leads.length - 1
  const index = from ? startIndex.value : endIndex.value
  let next: number
  switch (event.key) {
    case 'ArrowLeft': case 'ArrowDown': next = index - 1; break
    case 'ArrowRight': case 'ArrowUp': next = index + 1; break
    case 'PageDown': next = index - 4; break
    case 'PageUp': next = index + 4; break
    case 'Home': next = min; break
    case 'End': next = max; break
    default: return
  }
  event.preventDefault()
  const hour = props.leads[Math.max(min, Math.min(max, next))]
  emit('change', from ? hour : props.start, from ? props.end : hour)
}
</script>
