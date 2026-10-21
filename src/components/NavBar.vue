<template>
  <header>
    <nav id="navbar2" class="relative bg-white shadow-md">
      <div class="flex items-center justify-between h-12 md:h-14 px-2 md:px-6">
        <a href="/" class="flex items-center gap-2">
          <img src="/pwa-192x192.png" alt="MO" class="h-8 w-8 md:h-10 md:w-10 shrink-0" />
          <span class="font-trajan text-mo-Blue text-xl md:text-2xl tracking-3px relative top-[0.14em]">Panahon</span>
        </a>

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
  import { useStore } from '@nanostores/vue'
  import { ref } from 'vue'
  import { useSession, signOut } from '@/lib/auth-client'

  import { $activePage, pages } from '@/stores/routes'

  const userSession = useSession()

  const activeTab = useStore($activePage)

  const open = ref(false)

  const toggle = () => (open.value = !open.value)

  const handleLogout = async () => {
    open.value = false
    await signOut({
      fetchOptions: {
        onSuccess: () => {
          if (activeTab.value.auth) location.href = location.origin + `/login?ref=${activeTab.value.to}`
        },
        onError: (ctx) => {
          console.error('logout error', ctx.error)
        },
      },
    })
  }

  const isActive = (pathName: string) => {
    const activeTabPath = activeTab.value?.to ?? '/'
    return pathName === activeTabPath
  }
</script>
