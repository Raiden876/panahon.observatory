<template>
  <div class="forecast-chart">
    <div class="forecast-chart-heading">
      <div><h3>{{ selected?.label || 'Forecast graph' }}</h3><p v-if="selected">{{ selected.unit }} · {{ selected.source }}</p></div>
      <label>Variable
        <select v-model="selectedId">
          <option v-for="row in rows" :key="row.id" :value="row.id">{{ row.label }}</option>
        </select>
      </label>
    </div>
    <div v-if="points.length" class="forecast-chart-scroll" role="region" tabindex="0" aria-label="Scrollable forecast graph">
      <svg :viewBox="`0 0 ${width} 250`" :width="width" role="group" :aria-label="`${selected?.label} forecast in ${selected?.unit}`">
        <g v-for="tick in ticks" :key="tick.y">
          <line x1="60" :x2="width - 20" :y1="tick.y" :y2="tick.y" class="chart-grid" />
          <text x="50" :y="tick.y + 4" text-anchor="end">{{ tick.value.toFixed(1) }}</text>
        </g>
        <polyline v-for="(segment, i) in segments" :key="i" :points="segment" class="chart-line" />
        <g v-for="point in points" :key="point.time" class="chart-point-control" role="button" tabindex="0"
          :aria-label="`${point.label}: ${point.value.toFixed(1)} ${selected?.unit}`" :aria-pressed="selectedTime === point.time"
          @click="selectedTime = point.time" @keydown.enter.prevent="selectedTime = point.time" @keydown.space.prevent="selectedTime = point.time">
          <circle :cx="point.x" :cy="point.y" r="16" class="chart-hit-area" />
          <circle :cx="point.x" :cy="point.y" :r="selectedTime === point.time ? 6 : 3.5" class="chart-point" />
        </g>
        <text v-for="column in axisLabels" :key="column.time" :x="column.x" y="224" text-anchor="middle"><tspan :x="column.x">{{ column.date }}</tspan><tspan :x="column.x" dy="15">{{ column.clock }}</tspan></text>
      </svg>
    </div>
    <p v-else class="forecast-chart-empty">No values available for this variable.</p>
    <p v-if="selectedPoint" class="forecast-chart-selection" aria-live="polite">
      {{ columns[selectedPoint.index]?.date }} · {{ columns[selectedPoint.index]?.clock }} PHT
      <strong>{{ selectedPoint.value.toFixed(1) }} {{ selected?.unit }}</strong>
    </p>
    <p class="forecast-chart-caption">Forecast time · Philippine time (PHT). Select a point to see its value; scroll horizontally for more times.</p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
const props = defineProps<{ rows: { id:string; label:string; unit:string; source:string; values:Record<number, number|null> }[]; times:number[]; columns:{time:number; date:string; clock:string; label:string}[] }>()
const selectedId = ref('')
const selectedTime = ref<number | null>(null)
watch(selectedId, () => { selectedTime.value = null })
watch(() => props.rows, rows => { if (!rows.some(row => row.id === selectedId.value)) selectedId.value = rows[0]?.id || '' }, { immediate: true })
const selected = computed(() => props.rows.find(row => row.id === selectedId.value))
const width = computed(() => Math.max(700, props.times.length * 65 + 80))
const values = computed(() => props.times.map(time => selected.value?.values[time]).filter((value): value is number => typeof value === 'number' && Number.isFinite(value)))
const range = computed(() => { const min = Math.min(...values.value), max = Math.max(...values.value); const pad = (max - min) * 0.15 || Math.max(Math.abs(max) * 0.1, 1); return { min: min - pad, max: max + pad } })
const x = (index:number) => 60 + index * (width.value - 80) / Math.max(props.times.length - 1, 1)
const points = computed(() => props.times.flatMap((time, index) => { const value = selected.value?.values[time]; return typeof value === 'number' && Number.isFinite(value) ? [{ time, index, value, x: x(index), y: 190 - (value - range.value.min) / (range.value.max - range.value.min) * 160, label: props.columns[index]?.label }] : [] }))
const selectedPoint = computed(() => points.value.find(point => point.time === selectedTime.value))
const segments = computed(() => { const groups: typeof points.value[] = []; for (const point of points.value) { const last = groups[groups.length - 1]; if (!last || last[last.length - 1].index !== point.index - 1) groups.push([point]); else last.push(point) } return groups.map(group => group.map(point => `${point.x},${point.y}`).join(' ')) })
const ticks = computed(() => Array.from({ length: 5 }, (_, i) => ({ y: 30 + i * 40, value: range.value.max - i * (range.value.max - range.value.min) / 4 })))
const axisLabels = computed(() => { const step = 2; return props.columns.flatMap((column, index) => index % step === 0 || index === props.columns.length - 1 ? [{ ...column, x: x(index) }] : []) })
</script>
