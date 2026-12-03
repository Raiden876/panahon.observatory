<template>
  <header>
    <nav id="navbar2" class="relative bg-white shadow-md">
      <div class="flex items-center justify-between h-12 md:h-14 px-2 md:px-6">
        <div class="flex min-w-0 items-center gap-2 md:gap-4">
          <a href="/" class="flex shrink-0 items-center gap-2">
            <img src="/pwa-192x192.png" alt="MO" class="h-8 w-8 md:h-10 md:w-10 shrink-0" />
            <span class="font-trajan text-mo-Blue text-xl md:text-2xl tracking-3px relative top-[0.14em]">Panahon</span>
          </a>

          <div class="manila-clock" aria-label="Current date and time in Manila">
            <strong>{{ manilaTime }}</strong><span>{{ manilaDate }} · PHT</span>
          </div>
        </div>

        <div class="hidden md:flex items-center gap-1">
          <a
            v-for="tab in pages.filter(({ visible }) => visible ?? true)"
            :key="tab.label"
            :href="tab.to"
            :class="[
              'inline-flex h-11 items-center rounded-md px-3 text-sm font-medium transition duration-300',
              isActive(tab.to) ? 'bg-mo-Blue/10 text-mo-Blue' : 'text-gray-600 hover:bg-gray-100 hover:text-mo-Blue',
            ]"
            @click="open = false"
          >
            {{ tab.label }}
          </a>
          <a
            v-if="userSession.data"
            href="#"
            class="inline-flex h-11 items-center rounded-md px-3 text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-mo-Blue transition duration-300"
            @click.prevent="handleLogout"
            >Logout</a
          >
        </div>

        <button
          class="md:hidden flex items-center p-2 rounded-md text-gray-700 hover:bg-gray-100"
          aria-label="Open menu"
          aria-controls="mobile-menu"
          :aria-expanded="open"
          @click="toggle"
        >
          <svg class="h-5 w-5 fill-current" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
            <title>Menu</title>
            <path d="M0 3h20v2H0V3zm0 6h20v2H0V9zm0 6h20v2H0v-2z" />
          </svg>
        </button>
      </div>

      <div
        v-if="open"
        id="mobile-menu"
        class="md:hidden absolute top-full left-0 w-full bg-white border-t border-gray-100 shadow-lg z-50"
      >
        <a
          v-for="tab in pages.filter(({ visible }) => visible ?? true)"
          :key="tab.label"
          :href="tab.to"
          :class="[
            'flex h-11 items-center px-4 text-sm font-medium transition duration-300',
            isActive(tab.to) ? 'bg-mo-Blue/10 text-mo-Blue' : 'text-gray-600 hover:bg-gray-100 hover:text-mo-Blue',
          ]"
          @click="open = false"
        >
          {{ tab.label }}
        </a>
        <a
          v-if="userSession.data"
          href="#"
          class="flex h-11 items-center px-4 text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-mo-Blue transition duration-300"
          @click.prevent="handleLogout"
          >Logout</a
        >
      </div>
    </nav>
  </header>
</template>

<script setup lang="ts">
  import { ref, onMounted, onBeforeUnmount } from 'vue'
  import { useSession, signOut } from '@/lib/auth-client'

  import { pageForPath, pages } from '@/stores/routes'

  const props = withDefaults(
    defineProps<{
      mode?: string
      currentPath?: string
    }>(),
    { mode: 'default', currentPath: '/' },
  )

  const userSession = useSession()

  const manilaTime = ref('--:--:--')
  const manilaDate = ref('Manila')
  let clockTimer: ReturnType<typeof setInterval> | undefined
  const updateClock = () => {
    const now = new Date()
    manilaTime.value = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now)
    manilaDate.value = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(now)
  }
  onMounted(() => { updateClock(); clockTimer = setInterval(updateClock, 1000) })
  onBeforeUnmount(() => { if (clockTimer) clearInterval(clockTimer) })

  const open = ref(false)

  const toggle = () => (open.value = !open.value)

  const handleLogout = async () => {
    open.value = false
    await signOut({
      fetchOptions: {
        onSuccess: () => {
          const page = pageForPath(props.currentPath)
          if (page.auth) location.href = location.origin + `/login?ref=${page.to}`
        },
        onError: (ctx) => {
          console.error('logout error', ctx.error)
        },
      },
    })
  }

  const isActive = (pathName: string) => {
    return pathName === props.currentPath
  }
</script>

<style scoped>
.manila-clock { border-left: 1px solid #cbd9de; padding-left: .8rem; color: #19445a; display: grid; line-height: 1.25; font-variant-numeric: tabular-nums; }
.manila-clock strong { font-size: .85rem; letter-spacing: .04em; }
.manila-clock span { font-size: .61rem; color: #607d88; white-space: nowrap; }
@media (max-width: 480px) { .manila-clock { padding-left: .5rem; } .manila-clock strong { font-size: .7rem; } .manila-clock span { font-size: .54rem; } }
</style>
