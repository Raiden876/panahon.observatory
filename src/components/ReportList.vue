<template>
  <div class="relative h-full overflow-y-scroll">
    <div v-if="userSession.data" class="absolute bottom-12 md:bottom-14 right-0 w-12 md:w-14 md:m-2">
      <TooltipProvider :delay-duration="0" :disable-hoverable-content="true">
        <TooltipRoot :open="coachVisible">
          <TooltipTrigger as-child>
            <button
              :class="[
                'fixed z-40 w-10 md:w-12 h-10 md:h-12 flex items-center justify-center bg-blue-600 text-white rounded-full hover:bg-blue-700 active:shadow-2xl shadow-xl transition ease-in duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-navbar-Active',
                coachVisible ? 'ring-4 ring-navbar-Active ring-offset-2 ring-offset-black/40' : 'z-20',
              ]"
              aria-label="Upload a new report"
              @click.prevent="handleFABClick"
            >
              <span class="i-fa6-solid-plus w-5 h-5 md:w-6 md:h-6" />
            </button>
          </TooltipTrigger>

          <TooltipPortal>
            <TooltipContent
              :side="'top'"
              :side-offset="10"
              :avoid-collisions="true"
              class="z-50 max-w-xs rounded-xl bg-white text-mo-Blue px-4 py-3 shadow-2xl"
            >
              <p class="font-semibold">Add a report</p>
              <p class="text-sm text-gray-600">Tap here to upload a new tropical cyclone report.</p>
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
      aria-label="New: upload a report"
      @click="dismissCoach"
      @keydown.esc="dismissCoach"
    />

    <div class="grid grid-cols-2 md:grid-cols-5 gap-2 md:gap-4">
      <ReportCard
        v-for="(report, idx) in reports"
        :key="report.id"
        :data="report"
        :class="[
          idx === 0
            ? featuredImgPos === 'landscape'
              ? 'col-span-2 row-span-2 md:col-span-3 md:row-span-3'
              : 'col-span-2 row-span-3'
            : 'col-span-1 row-span-1',
        ]"
        class="group relative flex justify-center overflow-hidden rounded-lg"
        @load="handleImgLoad($event, idx)"
      />
    </div>
    <div ref="sentinel" class="h-px w-full" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
  import { useInfiniteQuery } from '@tanstack/vue-query'
  import axios from 'axios'
  import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick, useTemplateRef } from 'vue'
  import { TooltipArrow, TooltipContent, TooltipPortal, TooltipProvider, TooltipRoot, TooltipTrigger } from 'reka-ui'

  import { useSession } from '@/lib/auth-client'
  import { useFirstVisit } from '@/composables/useFirstVisit'

  import { Report } from '@/schemas/report'

  import ReportCard from '@/components/ReportCard.vue'

  const userSession = useSession()

  const { isFirstVisit, markSeen } = useFirstVisit('reports-upload-fab-seen')

  const coachVisible = ref(false)

  const dismissCoach = () => {
    coachVisible.value = false
    markSeen()
  }

  watch(
    () => Boolean(userSession.value?.data),
    async (isLoggedIn) => {
      if (!isLoggedIn || !isFirstVisit.value) return
      await nextTick()
      coachVisible.value = true
    },
    { immediate: true },
  )

  const featuredImgPos = ref('landscape')

  const PAGE_SIZE = 5

  const fetchReports = async ({ pageParam = 0 }) => {
    const url = `/api/reports?take=${PAGE_SIZE}&skip=${pageParam}`
    const { data } = await axios.get(url)
    return Report.array().parse(data)
  }

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['reports'],
    queryFn: fetchReports,
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => (lastPage.length < PAGE_SIZE ? undefined : allPages.flat(1).length),
  })

  const reports = computed(() => {
    return data.value?.pages.flat(1)
  })

  const handleImgLoad = (ev: Event, idx: number) => {
    if (idx == 0) {
      const featImg = ev.target as HTMLImageElement
      if (featImg.height > featImg.width) featuredImgPos.value = 'portrait'
    }
  }

  const handleFABClick = () => {
    location.href = '/reports/upload'
  }

  // IntersectionObserver sentinel: works regardless of which ancestor
  // actually scrolls, unlike useScroll on the component root.
  const sentinel = useTemplateRef('sentinel')
  const sentinelVisible = ref(false)
  let observer: IntersectionObserver | undefined

  const maybeFetch = () => {
    if (sentinelVisible.value && hasNextPage.value && !isFetchingNextPage.value) {
      fetchNextPage()
    }
  }

  onMounted(() => {
    observer = new IntersectionObserver(
      ([entry]) => {
        sentinelVisible.value = entry.isIntersecting
        if (entry.isIntersecting) maybeFetch()
      },
      { rootMargin: '300px' },
    )
    if (sentinel.value) observer.observe(sentinel.value)
  })

  onBeforeUnmount(() => observer?.disconnect())

  // Re-check after each page settles: keeps loading while the sentinel is
  // still in view (short pages), and stops once hasNextPage is false.
  watch([sentinelVisible, () => reports.value?.length, isFetchingNextPage], maybeFetch)
</script>
