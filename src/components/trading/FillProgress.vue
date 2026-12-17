<script setup>
import { computed } from 'vue'
const props = defineProps({ value: Number })
const percent = computed(() => props.value == null ? null : Math.round(props.value * 100))
</script>

<template>
  <span v-if="percent != null" class="order-fill-progress" role="progressbar" aria-label="成交进度"
    aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent">
    <svg class="order-fill-progress-ring" viewBox="0 0 24 24" aria-hidden="true">
      <circle class="order-fill-progress-track" cx="12" cy="12" r="9" />
      <circle class="order-fill-progress-value" cx="12" cy="12" r="9" pathLength="100" :stroke-dasharray="percent + ' 100'" />
    </svg>
    {{ percent }}%
  </span>
  <span v-else>--</span>
</template>

<style>
.variants-app .orders-table .order-fill-progress{display:inline-flex;align-items:center;gap:6px;vertical-align:middle;white-space:nowrap;font-variant-numeric:tabular-nums}
.variants-app .orders-table .order-fill-progress-ring{width:20px;height:20px;flex:none;transform:rotate(-90deg)}
.variants-app .orders-table .order-fill-progress-ring circle{fill:none;stroke-width:2.5}
.variants-app .orders-table .order-fill-progress-track{stroke:#41464e}
.variants-app .orders-table .order-fill-progress-value{stroke:#bb984a;stroke-linecap:round}
</style>
