<script setup>
import { computed, ref, useId } from 'vue'
import { ArrowDownBold, Hide, InfoFilled, View } from '@element-plus/icons-vue'

const props = defineProps({
  assetsVisible: Boolean,
  assetsCollapsed: Boolean,
  metrics: { type: Array, required: true },
  referenceNav: { type: Number, default: null },
  assetAmountParts: { type: Function, required: true },
})
const emit = defineEmits(['toggle-visibility', 'update:collapsed'])
const showRealizedPnl = ref(false)
const realizedPnlId = useId()
const money = value => Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signedMoney = value => `${value > 0 ? '+' : ''}${money(value)}`
const hasRealizedPnl = computed(() => props.metrics.some(metric => metric.key === 'dailyRealizedProfit' && metric.value !== null))
const visibleMetrics = computed(() => {
  const metrics = props.metrics.filter(metric => metric.key !== 'dailyRealizedProfit' || (showRealizedPnl.value && hasRealizedPnl.value))
  const nav = { key: 'referenceNav', label: '参考NAV', value: props.referenceNav }
  return [metrics[0], nav, ...metrics.slice(1)]
})
</script>

<template>
  <section class="compact-assets ticket-assets is-portfolio-summary"
    :class="{ 'is-collapsed': assetsCollapsed, 'shows-realized-pnl': showRealizedPnl && hasRealizedPnl, 'has-asset-summary-footer': !assetsCollapsed && hasRealizedPnl }"
    aria-label="资产账户概要">
    <div class="asset-summary-heading">
      <span>资产账户概要</span>
      <button class="asset-visibility" type="button" :aria-label="assetsVisible ? '隐藏资金数值' : '查看资金数值'" @click="emit('toggle-visibility')">
        <el-icon><View v-if="assetsVisible" /><Hide v-else /></el-icon>
      </button>
      <button class="asset-collapse" type="button" :aria-label="assetsCollapsed ? '展开资产账户概要' : '收起资产账户概要'"
        :aria-expanded="!assetsCollapsed" @click="emit('update:collapsed', !assetsCollapsed)">
        <el-icon><ArrowDownBold /></el-icon>
      </button>
    </div>

    <div v-show="!assetsCollapsed" class="asset-summary-grid">
      <div v-for="metric in visibleMetrics" :id="metric.key === 'dailyRealizedProfit' ? realizedPnlId : undefined"
        :key="metric.key" class="asset-metric" :class="[metric.tone, { 'asset-available': metric.key === 'available' }]">
        <span :class="{ 'reference-nav-label': metric.key === 'referenceNav' }">
          {{ metric.label }}
          <el-tooltip v-if="metric.key === 'referenceNav'" content="此字段仅供参考，参考NAV = 账户资金余额 + 当前持仓浮动盈亏"
            :trigger="['hover', 'focus']" placement="top" popper-class="order-help-popper">
            <button type="button" class="total-help" aria-label="参考NAV说明"><el-icon><InfoFilled /></el-icon></button>
          </el-tooltip>
        </span>
        <el-tooltip v-if="assetsVisible && metric.value !== null" placement="top" popper-class="asset-value-popper">
          <template #content>
            <span class="asset-large-value" :class="metric.tone">
              <template v-for="part in assetAmountParts(metric.value, metric.signed)" :key="`${part.value}${part.unit}`">
                <b>{{ part.value }}</b><i v-if="part.unit">{{ part.unit }}</i>
              </template>
            </span>
          </template>
          <b class="asset-number">{{ metric.signed ? signedMoney(metric.value) : money(metric.value) }}</b>
        </el-tooltip>
        <b v-else class="asset-number">{{ assetsVisible ? '--' : '••••••••' }}</b>
        <small>CNY</small>
      </div>
    </div>

    <footer v-if="!assetsCollapsed && hasRealizedPnl" class="asset-summary-footer">
      <button type="button" class="asset-summary-more" :aria-expanded="showRealizedPnl"
        :aria-controls="showRealizedPnl ? realizedPnlId : undefined" @click="showRealizedPnl = !showRealizedPnl">
        {{ showRealizedPnl ? '收起' : '更多' }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.reference-nav-label { display: inline-flex; align-items: center; gap: 4px; }
.reference-nav-label .total-help { flex: none; }
</style>
