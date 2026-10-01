<template>
  <div class="relative h-full overflow-y-scroll">
    <div
      v-if="report?.code && (report?.reportCount ?? 0) > 1"
      class="absolute bottom-12 md:bottom-14 right-0 w-12 md:w-14 md:m-2"
    >
      <TooltipProvider :delay-duration="0" :disable-hoverable-content="true">
        <TooltipRoot :open="coachVisible">
          <TooltipTrigger as-child>
            <a
              :href="`/reports/c/${encodeURIComponent(report.code)}`"
              :class="[
                'fab-in fixed z-40 w-10 md:w-12 h-10 md:h-12 flex items-center justify-center bg-blue-600 rounded-full hover:bg-blue-700 active:shadow-2xl shadow-xl transition ease-in duration-200 focus:outline-none',
                coachVisible ? 'ring-4 ring-navbar-Active ring-offset-2 ring-offset-black/40' : 'z-20',
              ]"
              title="Show all reports for this code"
              :aria-label="`Show all ${report.reportCount} reports for ${report.code}`"
              @click="dismissCoach"
            >
              <span class="i-fa6-solid-list-ul w-5 h-5 md:w-6 md:h-6 text-white" />
            </a>
          </TooltipTrigger>

          <TooltipPortal>
            <TooltipContent
              :side="'top'"
              :side-offset="10"
              :avoid-collisions="true"
              class="z-50 max-w-xs rounded-xl bg-white text-mo-Blue px-4 py-3 shadow-2xl"
            >
              <p class="font-semibold">More reports here</p>
              <p class="text-sm text-gray-600">
                This code has {{ report?.reportCount }} reports. Tap the button to browse them all.
              </p>
              <TooltipArrow class="fill-white" :width="12" :height="6" />
            </TooltipContent>
          </TooltipPortal>
        </TooltipRoot>
      </TooltipProvider>
    </div>

    <!-- First-visit coach mark backdrop (dismisses on click/Esc) -->
    <div
      v-if="coachVisible"
      class="fixed inset-0 z-30 bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label="New: browse all reports for this code"
      @click="dismissCoach"
      @keydown.esc="dismissCoach"
    />

    <div class="flex flex-col gap-y-2 md:gap-y-4">
      <div class="flex justify-center">
        <img :src="imgs[0]" class="border border-black shadow-md rounded-2xl" @load="handleImgLoad" />
      </div>

      <Lazy
        v-for="img in imgs.slice(1)"
        :key="img"
        :class="[showLazyItems ? 'flex justify-center' : 'h-screen']"
        :style="elStyle"
      >
        <img :src="img" class="border border-black shadow-md rounded-2xl" />
      </Lazy>

      <h1
        v-if="sImgs.length > 0"
        class="mx-2 md:mx-0 p-1 md:p-3 text-xl md:text-5xl font-bold border-black shadow-md rounded-xl md:rounded-2xl bg-white"
      >
        Additional Information
      </h1>

      <Lazy
        v-for="img in sImgs"
        :key="img"
        :class="[showLazyItems ? 'flex justify-center' : 'h-screen']"
        :style="elStyle"
      >
        <img :src="img" class="border border-black shadow-md rounded-2xl" />
      </Lazy>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch, nextTick } from 'vue'
  import { useQuery } from '@tanstack/vue-query'
  import axios from 'axios'
  import { TooltipArrow, TooltipContent, TooltipPortal, TooltipProvider, TooltipRoot, TooltipTrigger } from 'reka-ui'

  import { ReportImages } from '@/schemas/report'
  import { useFirstVisit } from '@/composables/useFirstVisit'

  import Lazy from '@/components/Lazy.vue'

  const props = withDefaults(
    defineProps<{
      mode?: string
    }>(),
    { mode: 'latest' },
  )

  const { data: report } = useQuery({
    queryKey: ['reports', props.mode],
    queryFn: async () => {
      const url = `/api/reports/${props.mode}`
      const { data } = await axios.get(url)
      return ReportImages.parse(data)
    },
  })

  const { isFirstVisit, markSeen } = useFirstVisit('reports-fab-seen')

  const coachVisible = ref(false)

  const dismissCoach = () => {
    coachVisible.value = false
    markSeen()
  }

  // Offer the coach mark only on the first visit and only when the FAB
  // actually exists (i.e. the code has more than one report).
  watch(
    () => (report.value?.code && (report.value?.reportCount ?? 0) > 1 ? report.value.reportCount : 0),
    async (count) => {
      if (!count || !isFirstVisit.value) return
      await nextTick()
      coachVisible.value = true
    },
    { immediate: true },
  )

  const showLazyItems = ref(false)
  const elStyle = ref({})

  const imgs = computed(() => report.value?.files ?? [])
  const sImgs = computed(() => report.value?.staticFiles ?? [])

  const handleImgLoad = (ev: Event) => {
    const { clientHeight, clientWidth } = (ev.target as HTMLImageElement)?.parentElement ?? {
      clientHeight: 0,
      clientWidth: 0,
    }
    elStyle.value = {
      height: `${clientHeight}px`,
      width: `${clientWidth}px`,
    }
    showLazyItems.value = true
  }
</script>

<style scoped>
  .fab-in {
    animation:
      fabIn 0.5s cubic-bezier(0.22, 1, 0.36, 1) both,
      fabPulse 1.2s ease-out 1s 3;
  }

  @keyframes fabIn {
    0% {
      opacity: 0;
      transform: translateY(14px) scale(0.8);
    }
    60% {
      opacity: 1;
      transform: translateY(0) scale(1.08);
    }
    100% {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @keyframes fabPulse {
    0%,
    100% {
      box-shadow: 0 0 0 0 rgba(255, 212, 121, 0.75);
    }
    50% {
      box-shadow: 0 0 0 14px rgba(255, 212, 121, 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fab-in {
      animation: none;
    }
  }
</style>
