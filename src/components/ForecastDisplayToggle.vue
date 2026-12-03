<template>
  <div class="forecast-display-control">
    <label class="forecast-display-toggle">
      <span>{{ label }}</span>
      <input v-model="enabled" type="checkbox" role="switch">
    </label>
    <p v-if="enabled && unavailable" class="forecast-display-status" role="status">{{ label }} unavailable</p>
  </div>
</template>

<script setup lang="ts">
const enabled = defineModel<boolean>({ required: true })
defineProps<{ label: string; unavailable?: boolean }>()
</script>
