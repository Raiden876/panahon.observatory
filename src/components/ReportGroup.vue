<template>
  <div class="h-full overflow-y-scroll">
    <div class="flex items-center gap-3 mb-4">
      <a
        href="/reports"
        class="px-3 py-1.5 text-sm font-medium rounded-lg bg-white/90 text-mo-Blue hover:bg-white shadow-sm transition ease-in duration-200"
      >
        &larr; Reports
      </a>
      <h1 class="text-xl md:text-2xl font-bold text-white uppercase">{{ code }}</h1>
      <span class="px-2 py-0.5 text-sm font-semibold rounded-full bg-black/40 text-white">{{ reports.length }}</span>
    </div>

    <p v-if="isPending" class="p-4 text-gray-200">Loading…</p>
    <p v-else-if="reports.length === 0" class="p-4 text-gray-200">No reports found.</p>

    <div v-else class="grid grid-cols-2 md:grid-cols-5 gap-2 md:gap-4">
      <a
        v-for="report in reports"
        :key="report.id"
        :href="`/reports/${report.id}`"
        class="group relative col-span-1 row-span-1 flex justify-center overflow-hidden rounded-lg"
      >
        <img
          :src="`${resourcePath}/reports/${report.coverImg}`"
          alt="image"
          class="max-w-full h-full object-cover ease-in-out duration-500 group-hover:scale-110"
        />
        <div
          class="absolute bg-black w-full h-full opacity-10 transition-opacity duration-500 group-hover:opacity-50"
        />
        <p
          class="absolute bottom-0 p-2 w-full text-gray-700 text-sm rounded-b-lg backdrop-blur-lg backdrop-opacity-75"
        >
          #{{ `${report.number}`.padStart(3, '0') }} · {{ report.title }}
        </p>
      </a>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useQuery } from '@tanstack/vue-query'
  import axios from 'axios'

  import { Report } from '@/schemas/report'
  import { resourcePath } from '@/lib/helper/pages'

  const props = defineProps<{ code: string }>()

  const { data, isPending } = useQuery({
    queryKey: ['reports', 'code', props.code],
    queryFn: async () => {
      const { data } = await axios.get(`/api/reports/code/${encodeURIComponent(props.code)}`)
      return Report.array().parse(data)
    },
    enabled: !!props.code,
  })

  const reports = computed(() => data.value ?? [])
</script>
