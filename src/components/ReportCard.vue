<template>
  <a :href="`/reports/c/${encodeURIComponent(data.name)}`" class="group">
    <img
      :src="`${resourcePath}/reports/${data.coverImg}`"
      alt="image"
      class="max-w-full h-full object-cover ease-in-out duration-500 group-hover:scale-110"
      @load="$emit('load', $event)"
    />
    <div class="absolute bg-black w-full h-full opacity-10 transition-opacity duration-500 group-hover:opacity-50" />
    <p class="absolute bottom-0 p-2 w-full text-gray-700 text-sm rounded-b-lg backdrop-blur-lg backdrop-opacity-75">
      {{ data.title }}
    </p>
    <span
      v-if="data.reportCount && data.reportCount > 1"
      class="absolute top-0 right-0 m-1 px-2 py-0.5 text-xs font-semibold rounded-full bg-black/60 text-white"
    >
      {{ data.reportCount }}
    </span>
  </a>
</template>

<script lang="ts" setup>
  import type { Report } from '@/types/report'

  import { resourcePath } from '@/lib/helper/pages'

  defineProps<{
    data: Report
  }>()

  const emit = defineEmits<{
    (e: 'load', ev: Event): void
  }>()
</script>
