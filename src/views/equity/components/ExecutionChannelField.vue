<script setup>
import { executionChannelLabels } from '../executionChannel.js'

defineProps({
  compact: Boolean,
  offlineOnly: Boolean,
  label: { type: String, default: '执行通道' },
})
const channel = defineModel({ type: String, required: true })
const formMenuPosition = {
  placement: 'bottom-end',
  fallbackPlacements: ['top-end'],
  // The select is inset by the form row's 8px padding.
  popperOptions: { modifiers: [{ name: 'offset', options: { offset: [8, 12] } }] },
}
</script>

<template>
  <div :class="compact ? 'execution-channel-cell' : 'order-account-block order-execution-channel'">
    <div v-if="!compact" class="field-caption"><span>执行通道</span></div>
    <el-select v-bind="compact ? {} : formMenuPosition" v-model="channel" :aria-label="label" popper-class="variant-popper execution-channel-popper" :size="compact ? 'small' : 'default'">
      <el-option :label="executionChannelLabels.counterparty" value="counterparty" :disabled="offlineOnly" />
      <el-option :label="executionChannelLabels.offline" value="offline" />
      <el-option :label="executionChannelLabels.qfii" value="qfii" disabled />
    </el-select>
  </div>
</template>

<style scoped>
:global(.execution-channel-popper .el-select-dropdown__item) { font-size: 12px; }

.variants-app .quantity-block > .order-execution-channel {
  min-height: 32px;
  margin: 0 0 8px;
  padding: 0 8px;
  border-radius: 2px;
  background: #26282d;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 8px;
}

.order-execution-channel :deep(.el-select__wrapper) { justify-content: flex-end; }
.order-execution-channel :deep(.el-select__selected-item) { text-align: right; }
</style>
