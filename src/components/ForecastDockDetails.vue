<template>
  <details ref="details" class="forecast-dock-details" @keydown.esc.stop="close(true)">
    <summary ref="trigger" class="forecast-icon-button" :aria-label="label" :title="label">
      <span class="forecast-icon" :class="icon" aria-hidden="true"></span>
    </summary>
    <div class="forecast-surface forecast-dock-popup">
      <slot />
    </div>
  </details>
</template>

<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { ref } from 'vue'

defineProps<{ label: string; icon: string }>()

const details = ref<HTMLDetailsElement>()
const trigger = ref<HTMLElement>()

function close(restoreFocus = false) {
  if (!details.value?.open) return
  details.value.open = false
  if (restoreFocus) trigger.value?.focus()
}

onClickOutside(details, () => close())
defineExpose({ close })
</script>
