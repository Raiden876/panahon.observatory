<template>
  <div class="model-info" @keydown.esc="close">
    <button ref="trigger" class="forecast-icon-button info-button" type="button" aria-label="About the forecast models" title="About the forecast models"
      :aria-expanded="open" aria-controls="forecast-model-info" @click="open = !open">
      <span class="forecast-icon i-mdi-information-outline" aria-hidden="true"></span>
    </button>
    <section v-if="open" id="forecast-model-info" class="forecast-surface info-card" aria-label="About the forecast models">
      <div class="info-heading">
        <strong>About these forecasts</strong>
        <button class="forecast-icon-button" type="button" aria-label="Close model information" title="Close model information" @click="close">
          <span class="forecast-icon i-mdi-close" aria-hidden="true"></span>
        </button>
      </div>
      <p>These models use machine learning to produce forecasts from atmospheric and ocean data.</p>
      <p><b>SFNO</b> forecasts global atmospheric conditions from GFS initial data.</p>
      <p><b>ConvNeXt</b> downscales selected SFNO surface fields to a finer grid.</p>
      <p><b>ECMWF AIFS</b> provides rainfall for each forecast step and the total accumulated since initialization.</p>
      <p><b>GLONET</b> forecasts ocean conditions from Copernicus Marine data.</p>
      <p>Humidity and heat index are calculated from forecast fields. Heat index describes shaded conditions.</p>
      <small>Research forecasts. Consult official agencies for warnings.</small>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const open = ref(false)
const trigger = ref<HTMLButtonElement>()

function close() {
  if (!open.value) return
  open.value = false
  trigger.value?.focus()
}
</script>

