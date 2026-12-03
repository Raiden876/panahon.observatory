<template>
  <KeepAlive>
    <RenewablesMap v-if="selected === 'renewables'" :mapbox-token="mapboxToken" @select-model="select" />
    <AIModelsMap v-else :mapbox-token="mapboxToken" :preferred-model="selected"
      @select-model="select" @select-renewables="select('renewables')" />
  </KeepAlive>
</template>

<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue'
import AIModelsMap from './AIModelsMap.vue'
import '../styles/ai-models.uno.css'

const RenewablesMap = defineAsyncComponent(() => import('./RenewablesMap.vue'))

defineProps<{ mapboxToken?: string }>()

function normalizeModel(model: string | null) {
  if (model === 'glonet' || model === 'renewables') return model
  return 'sfno'
}

const selected = ref(normalizeModel(typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('model')))

function select(model: string) {
  const url = new URL(window.location.href)
  url.searchParams.set('model', model)
  window.history.replaceState(null, '', url)
  selected.value = normalizeModel(model)
}
</script>
