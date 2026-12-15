<script setup>
import { computed } from 'vue'
import { InfoFilled } from '@element-plus/icons-vue'
import { withoutShareUnit } from '../../../utils/tableQuantity.js'
import ColumnConfigPopover from '../../../components/trading/ColumnConfigPopover.vue'
import OrderStatusTag from '../../../components/trading/OrderStatusTag.vue'
import SortHeader from '../../../components/trading/SortHeader.vue'
import TradingTable from '../../../components/trading/TradingTable.vue'
import { nextInstructionSort, sortInstructionRows } from '../instructionTableSort.js'
import { fitNumericColumns, sharesWithUnit } from '../tradingPresentation.js'

const { rows, columns, emptyText, shown, statusVisual, formatQuantity } = defineProps({
  actionWidth: { type: Number, default: 72 },
  rows: Array,
  columns: Array,
  emptyText: String,
  shown: Function,
  statusVisual: Function,
  formatQuantity: Function,
})
const preferences = defineModel({ type: Object, default: () => ({}) })
const numericColumns = new Set(['index', 'price', 'quantity', 'filledPrice', 'filledQuantity', 'filledAmount', 'canceledQuantity'])
const columnOptions = computed(() => columns.map(([key, label]) => [key, label]))
const columnLabels = computed(() => Object.fromEntries(columnOptions.value))
const defaultKeys = computed(() => columnOptions.value.map(([key]) => key))
const visibleKeys = computed({
  get: () => preferences.value.columns ?? defaultKeys.value,
  set: keys => { preferences.value = { ...preferences.value, columns: keys } },
})
const visibleColumns = computed(() => {
  const byKey = new Map(columns.map(column => [column[0], column]))
  const visible = visibleKeys.value.map(key => byKey.get(key)).filter(Boolean)
  return fitNumericColumns(visible, rows, numericColumns, cellValue)
})
const sortState = computed(() => preferences.value.sort ?? {})
const sortedRows = computed(() => sortInstructionRows(rows, sortState.value, numericValue))

function numericValue(row, key) {
  const raw = key === 'filledAmount'
    ? (row.filledAmount ?? (row.filledQuantity && row.filledPrice != null ? row.filledQuantity * row.filledPrice : null))
    : ['filledQuantity', 'canceledQuantity'].includes(key) ? row[key] ?? 0 : row[key]
  return raw == null || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw)
}
function toggleSort(key) {
  preferences.value = { ...preferences.value, sort: nextInstructionSort(sortState.value, key) }
}
function align(key) {
  if (key === 'status') return 'center'
  if (key === 'index') return 'left'
  return numericColumns.has(key) ? 'right' : 'left'
}
function cellValue(row, key) {
  if (key === 'quantity') {
    if (formatQuantity) return formatQuantity(row)
    return row.quantity == null ? '--' : withoutShareUnit(sharesWithUnit(row.quantity))
  }
  const value = shown(row, key)
  return key === 'filledAmount' ? value.replace(/\s(?:CNY|HKD|USD)$/, '') : value
}
</script>

<template>
  <TradingTable class="instruction-grid instruction-detail-table orders-table original-fields" :data="sortedRows" height="100%"
    :fit="false" copyable-identifiers :empty-text="emptyText">
    <el-table-column v-for="[key, label, width] in visibleColumns" :key="key" :prop="key"
      :fixed="['index', 'code', 'name'].includes(key) ? 'left' : false" :label="label" :width="width"
      :align="align(key)" :header-align="align(key)" :class-name="key === 'status' ? 'order-status-column' : ''"
      :label-class-name="key === 'status' ? 'order-status-column' : ''" show-overflow-tooltip>
      <template v-if="numericColumns.has(key)" #header>
        <SortHeader :label="label" :numeric="key !== 'index'" :direction="sortState.key === key ? sortState.direction : null"
          @sort="toggleSort(key)" />
      </template>
      <template v-else-if="key === 'externalInfo'" #header>
        <span class="detail-external-heading">{{ label }}
          <el-tooltip content="原外部信息" placement="top" popper-class="order-help-popper" :trigger="['hover', 'focus']">
            <button type="button" class="detail-external-hint" aria-label="上手方备注说明"><el-icon><InfoFilled /></el-icon></button>
          </el-tooltip>
        </span>
      </template>
      <template #default="{ row }">
        <OrderStatusTag v-if="key === 'status'" :label="shown(row, key)" :visual="statusVisual(shown(row, key))" />
        <span v-else-if="key === 'side'" class="instruction-side" :class="`is-${row.side}`">{{ shown(row, key) }}</span>
        <slot v-else :name="key" :row="row"><span :class="{ 'instruction-number': numericColumns.has(key) }">{{ cellValue(row, key) }}</span></slot>
      </template>
    </el-table-column>
    <el-table-column :width="$slots.action ? actionWidth : 28" fixed="right" align="center" header-align="center"
      :class-name="$slots.action ? 'operation-column' : 'column-config-column'"
      :label-class-name="$slots.action ? 'operation-column' : 'column-config-column'" :resizable="false">
      <template #header>
        <span :class="{ 'operation-column-header': $slots.action }">
          <span v-if="$slots.action">操作</span>
          <ColumnConfigPopover v-model="visibleKeys" :options="columnOptions" :defaults="defaultKeys" :label-overrides="columnLabels" />
        </span>
      </template>
      <template v-if="$slots.action" #default="{ row }"><slot name="action" :row="row" /></template>
    </el-table-column>
  </TradingTable>
</template>

<style>
.instruction-grid .instruction-number { display: block; white-space: normal; overflow-wrap: anywhere; line-height: 16px; }
.detail-external-heading { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.detail-external-hint { display: inline-flex; padding: 0; border: 0; background: transparent; color: var(--el-text-color-secondary); cursor: help; }
.instruction-detail-table {
  --instruction-detail-inset: 12px;
  margin-inline-start: 0;
  inline-size: 100%;
}

.variants-app .instruction-detail-table .el-table__cell.is-left:first-child > .cell {
  padding-inline-start: var(--instruction-detail-inset);
}
</style>
