<script setup>
import CancelOrderIcon from './CancelOrderIcon.vue'

defineProps({
  label: { type: String, required: true },
  visual: { type: Object, required: true },
})
</script>

<template>
  <span class="order-status" :class="`is-${visual.tone}`">
    <CancelOrderIcon v-if="visual.icon === 'cancel'" class="order-status-icon" />
    <svg v-else-if="visual.path" class="order-status-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path :d="visual.path" /></svg>{{ label }}
  </span>
</template>
