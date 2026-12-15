<script setup>
import { withoutShareUnit } from '../../../utils/tableQuantity.js'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ArrowDownBold, Search } from '@element-plus/icons-vue'
import { fitFilterBar } from '../../../components/trading/fitFilterBar.js'
import { money, number, price as formatPrice } from '../variantData'
import { exceptionInstruction } from '../instructionException.js'
import { channelSourceLabel } from '../channelSource'
import { canRecordInstructionDeal, canTransferInstruction, instructionStatusLabel, instructionStatuses } from '../instructionStatus'
import { currencyFor, fitNumericColumns, moneyWithUnit, sharesWithUnit } from '../tradingPresentation'
import TradingTable from '../../../components/trading/TradingTable.vue'
import OrderStatusTag from '../../../components/trading/OrderStatusTag.vue'
import CancelOrderIcon from '../../../components/trading/CancelOrderIcon.vue'
import InstructionDetailTable from './InstructionDetailTable.vue'
import { nextInstructionSort, sortInstructionRows } from '../instructionTableSort.js'
import ColumnConfigPopover from '../../../components/trading/ColumnConfigPopover.vue'
import SortHeader from '../../../components/trading/SortHeader.vue'

const props = defineProps({ initialId: [String, Number], exceptionView: Boolean, hideDetails: Boolean, orders: { type: Array, default: () => [] }, accounts: { type: Array, default: () => [] }, canChase: Function, canAmend: Function, canCancel: Function, orderStatusVisual: { type: Function, required: true }, actionLabel: Function, detailHeight: { type: Number, default: null } })
const emit = defineEmits(['chase', 'amend', 'cancel', 'record-deal', 'transfer-exception', 'select-instruction', 'bulk-cancel', 'update:detailHeight'])
const processingStatus = row => row.exceptionStage === 'done' ? '已处理' : '待处理'
const columns = [
  ['code', '标的代码', 70], ['name', '标的名称', 74], ['side', '买卖', 44],
  ...(props.exceptionView ? [['exceptionStage', '处理状态', 90]] : []),
  ['price', '订单限价', 80], ['quantity', '订单数量/金额', 108], ['filledQuantity', '成交数量', 80],
  ['progress', '完成进度', 88], ['filledPrice', '成交均价', 80], ['filledAmount', '成交金额', 100],
  ['attribute', '订单属性', 66], ['canceled', '撤单数量/金额', 112],
  ['frozenMargin', '冻结保证金', 112], ['marginRate', '保证金率', 80], ['feedback', '反馈信息', 114],
  ['orderNo', '订单编号', 120], ['orderTime', '下单时间', 132], ['account', '下单账户', 132], ['brokerAccount', '内部上手方账户', 148],
  ['source', '渠道来源', 110], ['orderType', '订单类型', 66], ['market', '市场', 48], ['currency', '币种', 48], ['openClose', '开平', 48],
  ['reportQuantity', '挂单数量', 80], ['status', '指令状态', 90],
]
const columnOptions = columns.map(([key, label]) => [key, label])
const columnDefaults = columns.map(([key]) => key)
const visibleColumnKeys = ref([...columnDefaults])
const visibleColumns = computed(() => {
  const visible = visibleColumnKeys.value.map(key => columns.find(column => column[0] === key)).filter(Boolean)
  return fitNumericColumns(visible, instructions.value, numericColumns, mainShown)
})
const childColumns = [
  ['index', '序号', 60], ['code', '标的代码', 84], ['name', '标的名称', 88], ['side', '买卖', 62],
  ['status', '委托状态', 80], ['price', '委托限价', 82], ['quantity', '委托数量', 94],
  ['filledPrice', '成交均价', 82], ['filledQuantity', '成交数量', 94], ['filledAmount', '成交金额', 112],
  ['canceledQuantity', '撤单数量', 94], ['attribute', '委托属性', 80], ['orderTime', '下单时间', 150],
  ['filledTime', '成交时间', 150], ['orderNo', '订单编号', 138], ['entrustNo', '委托编号', 138],
  ['account', '下单账户', 156], ['market', '市场', 58], ['entrustMethod', '委托方式', 90],
  ['feedback', '反馈信息', 138], ['externalInfo', '上手方备注', 120], ['openClose', '开平', 62],
]
const dealColumns = [
  ['index', '序号', 60], ['code', '标的代码', 84], ['name', '标的名称', 88], ['side', '买卖', 62],
  ['filledPrice', '成交均价', 82], ['filledQuantity', '成交数量', 94], ['filledAmount', '成交金额', 112],
  ['filledTime', '成交时间', 150], ['orderTime', '下单时间', 150], ['orderNo', '订单编号', 138],
  ['tradeNo', '成交编号', 138], ['entrustNo', '委托编号', 138], ['attribute', '委托方式', 80],
  ['tradeDate', '交易日期', 100], ['account', '账户', 156], ['market', '市场', 58],
  ['feedback', '反馈信息', 138], ['openClose', '开平', 62],
]
const selectedId = ref(props.initialId ?? null)
const childTab = ref('entrustments')
const detailPreferences = reactive({})
const sortState = ref({ key: null, direction: null })
const table = ref(null)
const selectedRows = ref([])
const workspace = ref(null)
const filterBar = ref(null)
const bulkCancelButton = ref(null)
const visibleFilterCount = ref(0)
const childPane = ref(null)
const resizeHandle = ref(null)
const availableHeight = ref(0)
const resizingDetail = ref(false)
let resizeStart = null
let resizeObserver = null
function updateAvailableHeight() {
  if (!workspace.value || !resizeHandle.value) return
  availableHeight.value = Math.max(0, workspace.value.clientHeight - filterBar.value.offsetHeight - resizeHandle.value.offsetHeight)
}
function clampDetailHeight(height) {
  const available = availableHeight.value
  const minDetail = Math.min(120, available / 2)
  const minMain = Math.min(160, available - minDetail)
  return Math.max(minDetail, Math.min(available - minMain, height))
}
const displayedDetailHeight = computed(() => props.detailHeight == null || !availableHeight.value ? null : clampDetailHeight(props.detailHeight))
const gridRows = computed(() => {
  if (props.hideDetails) return 'auto minmax(0,1fr)'
  return displayedDetailHeight.value == null ? undefined : `auto minmax(0,1fr) 10px ${displayedDetailHeight.value}px`
})
function resizeMove(event) {
  if (!resizeStart || event.pointerId !== resizeStart.pointerId) return
  emit('update:detailHeight', clampDetailHeight(resizeStart.height + resizeStart.y - event.clientY))
}
function stopResize() {
  resizingDetail.value = false
  resizeStart = null
  window.removeEventListener('pointermove', resizeMove)
  window.removeEventListener('pointerup', stopResize)
  window.removeEventListener('pointercancel', stopResize)
}
function startResize(event) {
  if (event.button !== 0) return
  event.preventDefault()
  updateAvailableHeight()
  resizeStart = { pointerId: event.pointerId, y: event.clientY, height: childPane.value.getBoundingClientRect().height }
  resizingDetail.value = true
  event.currentTarget.setPointerCapture(event.pointerId)
  window.addEventListener('pointermove', resizeMove)
  window.addEventListener('pointerup', stopResize)
  window.addEventListener('pointercancel', stopResize)
}
function adjustDetailHeight(delta) {
  updateAvailableHeight()
  emit('update:detailHeight', clampDetailHeight(childPane.value.getBoundingClientRect().height + delta))
}
onMounted(() => {
  if (props.initialId != null) {
    nextTick(() => workspace.value?.querySelector('.instruction-table tr.current-row')?.scrollIntoView({ block: 'nearest' }))
  }
  resizeObserver = new ResizeObserver(() => {
    visibleFilterCount.value = fitFilterBar(filterBar.value)
    updateAvailableHeight()
  })
  resizeObserver.observe(workspace.value)
  resizeObserver.observe(filterBar.value)
  if (bulkCancelButton.value) resizeObserver.observe(bulkCancelButton.value)
})
onBeforeUnmount(() => { stopResize(); resizeObserver?.disconnect() })
const defaultFilters = () => ({ orderNo: '', symbol: '', side: 'ALL', openClose: 'ALL', status: 'ALL', exceptionStage: 'ALL', orderType: 'ALL' })
const filters = ref(defaultFilters())
const appliedFilters = ref(defaultFilters())
const filterFields = [
  { key: 'orderNo', label: '订单编号', ariaLabel: '筛选订单编号', className: 'order-number-filter' },
  { key: 'symbol', label: '标的物', ariaLabel: '筛选标的物', className: 'instruction-symbol-filter', icon: Search },
  { key: 'side', label: '方向', ariaLabel: '方向筛选', options: [['买', 'buy'], ['卖', 'sell']] },
  { key: 'openClose', label: '开平类型', ariaLabel: '开平类型筛选', options: [['开仓', '开'], ['平仓', '平']] },
  { key: 'status', label: props.exceptionView ? '指令状态' : '状态', ariaLabel: props.exceptionView ? '指令状态筛选' : '状态筛选', className: 'order-status-filter', options: [...instructionStatuses.map(([, label]) => [label, label]), ['取消交易', '取消交易']] },
  ...(props.exceptionView ? [{ key: 'exceptionStage', label: '处理状态', ariaLabel: '处理状态筛选', className: 'order-status-filter', options: [['待处理', '待处理'], ['已处理', '已处理']] }] : []),
  { key: 'orderType', label: '指令类型', ariaLabel: '指令类型筛选', options: [['系统单', '系统单'], ['手工单', '手工单']] },
]
const filteredInstructions = computed(() => instructions.value.filter(row =>
  (!appliedFilters.value.orderNo.trim() || String(row.orderNo || '').toLowerCase().includes(appliedFilters.value.orderNo.trim().toLowerCase()))
  && (!appliedFilters.value.symbol.trim() || `${row.code}${row.name}`.toLowerCase().includes(appliedFilters.value.symbol.trim().toLowerCase()))
  && (appliedFilters.value.side === 'ALL' || row.side === appliedFilters.value.side)
  && (appliedFilters.value.openClose === 'ALL' || row.openClose === appliedFilters.value.openClose)
  && (appliedFilters.value.orderType === 'ALL' || (row.orderType || (row.executionType === 'highTouch' ? '手工单' : '系统单')) === appliedFilters.value.orderType)
  && (appliedFilters.value.status === 'ALL' || instructionStatusLabel(row) === appliedFilters.value.status)
  && (appliedFilters.value.exceptionStage === 'ALL' || processingStatus(row) === appliedFilters.value.exceptionStage)
))
const moreActions = [
  { command: 'cancel', label: '撤单', text: '撤', allowed: row => props.canCancel(row) },
  { command: 'amend', label: '改单', text: '改', allowed: row => props.canAmend(row) },
]
function canChaseInstruction(row) {
  return instructionStatusLabel(row) !== '废单' && props.canChase(row)
}
function actionHint(row, action) {
  const status = instructionStatusLabel(row)
  if (action === '转异常') {
    if (['待改', '待撤'].includes(status) && !(row.reportQuantity > 0)) return status + '指令的报单数量须大于 0 才能转异常'
    return status + '不可转异常'
  }
  const allowed = action === '追单' ? canChaseInstruction(row) : action === '改单' ? props.canAmend(row) : props.canCancel(row)
  if (allowed) return action
  const reason = props.actionLabel(row, action)
  if (row.exceptionStage === 'pending' || reason === '系统已暂停交易' || reason === '订单无可操作数量') return reason
  if (row.exceptionStage === 'done') return '异常指令已处理，不可进行' + action
  return (status === '--' ? '当前指令' : status) + '不可进行' + action
}
const selectedCancelable = computed(() => {
  const visible = new Set(filteredInstructions.value.map(row => row.id))
  return selectedRows.value.filter(row => visible.has(row.id) && props.canCancel(props.orders.find(item => item.id === row.id) || row))
})
function applyFilters() { appliedFilters.value = { ...filters.value } }
function resetFilters() { filters.value = defaultFilters(); appliedFilters.value = defaultFilters() }
defineExpose({ clearSelection: () => { table.value?.clearSelection(); selectedRows.value = [] } })
const accountName = id => { const account = props.accounts.find(item => item.id === id); return account ? `${id} - ${account.name}` : id || '--' }
const amountOrQuantity = row => row.inputAmount != null || row.orderValueMode === 'amount' ? moneyWithUnit(row.orderValueNumber ?? row.inputAmount ?? row.estimate) : sharesWithUnit(row.quantity)
const cancelValue = row => row.canceledAmount ? `${money(row.canceledAmount)} CNY` : row.canceledQuantity ? number(row.canceledQuantity) : '--'
const numericColumns = new Set(['price', 'quantity', 'reportQuantity', 'filledQuantity', 'progress', 'filledPrice', 'filledAmount', 'canceled', 'frozenMargin', 'marginRate'])
const progress = row => row.quantity ? Math.min(100, Math.round((row.filledQuantity || 0) / row.quantity * 100)) : 0
function numericSortValue(row, key) {
  let value
  if (key === 'quantity') value = row.inputAmount != null || row.orderValueMode === 'amount' ? row.orderValueNumber ?? row.inputAmount ?? row.estimate : row.quantity
  else if (key === 'progress') value = progress(row)
  else if (key === 'filledAmount') value = row.filledQuantity && row.filledPrice != null ? row.filledQuantity * row.filledPrice : null
  else if (key === 'canceled') value = row.canceledAmount || row.canceledQuantity || null
  else value = ['reportQuantity', 'filledQuantity', 'frozenMargin', 'marginRate'].includes(key) ? row[key] ?? 0 : row[key]
  return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value)
}
const sortedInstructions = computed(() => sortInstructionRows(filteredInstructions.value, sortState.value, numericSortValue))
function toggleSort(key) { sortState.value = nextInstructionSort(sortState.value, key) }
const shown = (row, key) => {
  switch (key) {
    case 'attribute': return row.type === 'market' ? '市价单' : '限价单'
    case 'openClose': return row.openClose === '开' ? '开仓' : '平仓'
    case 'side': return row.side === 'buy' ? '买' : '卖'
    case 'price': return row.price == null ? '市价' : formatPrice(row.price, row.market)
    case 'quantity': return amountOrQuantity(row)
    case 'reportQuantity': case 'filledQuantity': case 'canceledQuantity': return withoutShareUnit(sharesWithUnit(row[key] || 0))
    case 'filledPrice': return row.filledPrice == null ? '--' : formatPrice(row.filledPrice, row.market)
    case 'canceled': return cancelValue(row)
    case 'frozenMargin': return moneyWithUnit(row.frozenMargin || 0)
    case 'marginRate': return `${row.marginRate || 0}%`
    case 'filledAmount': return row.filledQuantity && row.filledPrice != null ? moneyWithUnit(row.filledQuantity * row.filledPrice) : '--'
    case 'account': return accountName(row.account)
    case 'brokerAccount': return row.brokerAccountLabel || row.brokerAccountId || '--'
    case 'source': return channelSourceLabel(row.source)
    case 'market': return row.market === 'HK' ? '港股' : 'A股'
    case 'currency': return currencyFor(row)
    case 'tradeDate': return row.tradeDate || (row.filledTime ? row.filledTime.slice(0, 10).replaceAll('-', '') : '--')
    case 'tradeNo': return row.tradeNo || row.dealNo || '--'
    case 'index': return row.index
    default: return row[key] || '--'
  }
}
function mainShown(row, key) {
  if (key === 'status') return instructionStatusLabel(row)
  return ['quantity', 'filledAmount', 'canceled', 'frozenMargin'].includes(key)
    ? shown(row, key).replace(/\s(?:CNY|HKD|USD)$/, '')
    : shown(row, key)
}
const statusVisualAliases = { 已成交: '全成', 成交取消: '交易取消', 取消交易: '交易取消', 废单: '拒单', '待改[部成]': '待改', 改单待审核: '待改', 撤单待审核: '待改' }
function statusVisual(status) {
  return props.orderStatusVisual(statusVisualAliases[status] ?? status)
}
const mainColumnClasses = { status: 'order-status-column', exceptionStage: 'order-status-column', progress: 'instruction-progress-column', frozenMargin: 'frozen-margin-column' }
function mainColumnAlign(key) {
  if (key === 'status' || key === 'exceptionStage') return 'center'
  return numericColumns.has(key) && key !== 'progress' ? 'right' : 'left'
}
// 演示数据没有独立委托接口；仅为已经报出的样本生成一条关联委托。
const instructions = computed(() => props.orders.map(row => {
  if (!props.exceptionView && row.exceptionStage && row.exceptionDeals) return exceptionInstruction(row)
  const execution = { ...row, ...row.instructionExecution }
  const entrustments = row.entrustments || (['已报', '部成', '完成', '已撤', '全成'].includes(execution.status)
    ? [{ ...execution, index: 1, entrustNo: row.entrustNo || `${row.orderNo}-01`, filledTime: row.filledTime || '', externalInfo: row.externalInfo || '' }]
    : [])
  return { ...row, entrustments }
}))
watch(filteredInstructions, rows => {
  if (!rows.some(row => row.id === selectedId.value)) selectedId.value = rows[0]?.id ?? null
}, { immediate: true })
const selected = computed(() => filteredInstructions.value.find(row => row.id === selectedId.value))
const submittedDeals = computed(() => {
  const row = selected.value
  if (!row) return []
  if (Array.isArray(row.deals)) return row.deals.filter(deal => deal.status !== '成交取消')
  const execution = row.instructionExecution ?? row
  if (!execution.filledQuantity || execution.filledPrice == null) return []
  return [{ ...row, ...execution, index: 1, entrustNo: row.entrustNo || `${row.orderNo}-01`, filledTime: row.filledTime || '', externalInfo: row.externalInfo || '' }]
})
const details = computed(() => ({
  entrustments: { rows: selected.value?.entrustments ?? [], emptyText: '暂无申报委托' },
  deals: { rows: submittedDeals.value, emptyText: '暂无申报成交' },
})[childTab.value])
const detailColumns = computed(() => childTab.value === 'entrustments' ? childColumns : dealColumns)

</script>

<template>
  <div ref="workspace" class="instruction-workspace" :class="{ 'is-resizing': resizingDetail }" :style="{ gridTemplateRows: gridRows }">
  <div ref="filterBar" class="order-filters compact-order-filters instruction-filters">
    <button v-if="!exceptionView" ref="bulkCancelButton" type="button" class="instruction-bulk-cancel order-filter-required" :disabled="!selectedCancelable.length" @click="emit('bulk-cancel', selectedCancelable.map(row => row.id))"><el-icon aria-hidden="true"><CancelOrderIcon /></el-icon><span>批量撤单<template v-if="selectedCancelable.length"> ({{ selectedCancelable.length }})</template></span></button>
    <template v-for="(field, index) in filterFields" :key="field.key">
      <el-input v-if="!field.options" v-show="index < visibleFilterCount" v-model="filters[field.key]"
        class="order-filter-optional" :class="field.className" :prefix-icon="field.icon"
        :aria-label="field.ariaLabel" :placeholder="field.label" clearable @keyup.enter="applyFilters" />
      <el-select v-else v-show="index < visibleFilterCount" v-model="filters[field.key]"
        class="order-filter-optional" :class="field.className" :aria-label="field.ariaLabel" popper-class="variant-popper" :offset="2">
        <el-option :label="field.key === 'orderType' ? '全部' : field.label" value="ALL" />
        <el-option v-for="[label, value] in field.options" :key="value" :label="label" :value="value" />
      </el-select>
    </template>
    <el-popover trigger="click" placement="bottom-start" :width="260" popper-class="variant-popper order-filter-more-popper">
      <template #reference>
        <el-button v-show="visibleFilterCount < filterFields.length" class="order-filter-more" aria-label="更多筛选条件">
          更多<el-icon><ArrowDownBold /></el-icon>
        </el-button>
      </template>
      <div class="order-filter-more-panel">
        <label v-for="field in filterFields.slice(visibleFilterCount)" :key="field.key">
          {{ field.label }}
          <el-input v-if="!field.options" v-model="filters[field.key]" :prefix-icon="field.icon"
            :aria-label="field.ariaLabel" :placeholder="field.label" clearable @keyup.enter="applyFilters" />
          <el-select v-else v-model="filters[field.key]" :aria-label="field.ariaLabel" popper-class="variant-popper">
            <el-option label="全部" value="ALL" />
            <el-option v-for="[label, value] in field.options" :key="value" :label="label" :value="value" />
          </el-select>
        </label>
      </div>
    </el-popover>
    <el-button class="filter-query" @click="applyFilters">查询</el-button>
    <el-button link @click="resetFilters">重置</el-button>
  </div>
  <TradingTable ref="table" class="instruction-grid instruction-table orders-table original-fields" :data="sortedInstructions" row-key="id" :current-row-key="selectedId" highlight-current-row height="100%" :fit="false" empty-text="暂无指令" copyable-identifiers @row-click="row => emit('select-instruction', row)" @current-change="row => { if (row) selectedId = row.id }" @selection-change="rows => selectedRows = rows">
    <el-table-column v-if="!exceptionView" type="selection" width="40" fixed="left" class-name="instruction-selection-column" label-class-name="instruction-selection-column" :selectable="canCancel" />
    <el-table-column v-for="[key, label, width] in visibleColumns" :key="key" :fixed="['code', 'name'].includes(key) ? 'left' : false" :label="label" :width="width" :align="mainColumnAlign(key)" :header-align="mainColumnAlign(key)" :class-name="mainColumnClasses[key] || ''" :label-class-name="mainColumnClasses[key] || ''" show-overflow-tooltip>
      <template v-if="numericColumns.has(key)" #header><SortHeader :label="label" numeric :direction="sortState.key === key ? sortState.direction : null" @sort="toggleSort(key)" /></template>
      <template #default="{ row }">
        <span v-if="key === 'progress'" class="instruction-progress">
          <svg class="instruction-progress-ring" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="instruction-progress-ring-track" cx="12" cy="12" r="9" />
            <circle class="instruction-progress-ring-value" cx="12" cy="12" r="9" pathLength="100" :stroke-dasharray="`${progress(row)} 100`" />
          </svg>
          <span>{{ progress(row) }}%</span>
        </span>
        <OrderStatusTag v-else-if="key === 'status'" :label="mainShown(row, key)" :visual="statusVisual(mainShown(row, key))" />
        <OrderStatusTag v-else-if="key === 'exceptionStage'" :label="processingStatus(row)" :visual="{ tone: row.exceptionStage === 'done' ? 'success' : 'exception' }" />
        <span v-else-if="key === 'side'" class="instruction-side" :class="`is-${row.side}`">{{ mainShown(row, key) }}</span>
        <span v-else-if="key === 'orderType'" class="order-type-tag" :class="row.orderType === '手工单' ? 'is-manual' : 'is-system'">{{ mainShown(row, key) }}</span>
        <span v-else :class="{ 'instruction-number': numericColumns.has(key) }">{{ mainShown(row, key) }}</span>
      </template>
    </el-table-column>
    <el-table-column v-if="!exceptionView" label="是否转异常" class-name="instruction-transfer-column" label-class-name="instruction-transfer-column" width="84" align="center" header-align="center">
      <template #default="{ row }">
        <el-button v-if="row.exceptionStage" link type="primary" size="small"
          @click.stop="emit('transfer-exception', row)">已转异常</el-button>
        <el-tooltip v-else :disabled="canTransferInstruction(row)" :content="actionHint(row, '转异常')"
          placement="top" :show-after="300" popper-class="variant-popper order-action-popper">
          <span class="operation-tooltip">
            <el-button link type="primary" size="small" :disabled="!canTransferInstruction(row)"
              @click.stop="emit('transfer-exception', row)">转异常</el-button>
          </span>
        </el-tooltip>
      </template>
    </el-table-column>
    <el-table-column label="操作" :width="exceptionView ? 72 : 96" fixed="right" align="center" class-name="operation-column" label-class-name="operation-column">
      <template #header><span class="operation-column-header"><span>操作</span><ColumnConfigPopover v-model="visibleColumnKeys" :options="columnOptions" :defaults="columnDefaults" :label-overrides="{ status: '指令状态', orderTime: '下单时间' }" /></span></template>
      <template #default="{ row }">
        <slot v-if="exceptionView" name="action" :row="row" />
        <div v-else class="order-row-actions">
        <el-tooltip :content="actionHint(row, '追单')" placement="top" :show-after="300" popper-class="variant-popper order-action-popper">
          <span class="operation-tooltip"><button type="button" class="order-chase-action" :aria-label="actionHint(row, '追单')" :disabled="!canChaseInstruction(row)" @click.stop="emit('chase', row)">追</button></span>
        </el-tooltip>
        <span v-if="row.exceptionStage === 'pending'" class="instruction-exception">异常待处理</span>
        <template v-else-if="canRecordInstructionDeal(row)">
          <el-tooltip content="录入客户成交" placement="top" :show-after="300" popper-class="variant-popper order-action-popper">
            <span class="operation-tooltip"><button type="button" class="instruction-record-action" aria-label="录入客户成交" @click.stop="selectedId = row.id; emit('record-deal', row)">录</button></span>
          </el-tooltip>
          <el-dropdown trigger="click" placement="bottom-end" popper-class="variant-popper variant-nav-popper instruction-actions-popper" @command="action => emit(action, row)">
            <button type="button" class="instruction-more-action" aria-label="更多操作" @click.stop></button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="item in moreActions" :key="item.command" :command="item.command" :disabled="!item.allowed(row)">
                  <el-tooltip :content="actionHint(row, item.label)" placement="left"
                    :show-after="300" popper-class="variant-popper order-action-popper">
                    <span class="order-row-actions operation-tooltip">
                      <button type="button" tabindex="-1" :class="'order-' + item.command + '-action'"
                        :aria-label="actionHint(row, item.label)" :disabled="!item.allowed(row)">{{ item.text }}</button>
                    </span>
                  </el-tooltip>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
        <template v-else>
          <el-tooltip :content="actionHint(row, '改单')" placement="top" :show-after="300" popper-class="variant-popper order-action-popper"><span class="operation-tooltip"><button type="button" class="order-amend-action" :aria-label="actionHint(row, '改单')" :disabled="!canAmend(row)" @click.stop="emit('amend', row)">改</button></span></el-tooltip>
        <el-tooltip :content="actionHint(row, '撤单')" placement="top" :show-after="300" popper-class="variant-popper order-action-popper"><span class="operation-tooltip"><button type="button" class="order-cancel-action" :aria-label="actionHint(row, '撤单')" :disabled="!canCancel(row)" @click.stop="emit('cancel', row)">撤</button></span></el-tooltip>
        </template>
      </div></template>
    </el-table-column>
  </TradingTable>
  <button v-if="!hideDetails" ref="resizeHandle" type="button" class="instruction-resize-handle" aria-label="调整申报明细高度" title="拖动调整高度；方向键微调" @pointerdown="startResize" @keydown.up.prevent="adjustDetailHeight(24)" @keydown.down.prevent="adjustDetailHeight(-24)"><span /></button>
  <div v-if="exceptionView && !hideDetails" ref="childPane" class="instruction-exception-details">
    <slot name="details" :selected="selected" :child-columns="childColumns" :deal-columns="dealColumns"
      :shown="shown" :status-visual="statusVisual" />
  </div>
  <section v-else-if="!hideDetails" ref="childPane" class="instruction-child" :aria-label="selected ? `${selected.orderNo}的申报明细` : '申报明细'">
    <header class="instruction-child-tabs">
      <button type="button" :class="{ active: childTab === 'entrustments' }" @click="childTab = 'entrustments'">申报委托<span>({{ selected?.entrustments?.length ?? 0 }})</span></button>
      <button type="button" :class="{ active: childTab === 'deals' }" @click="childTab = 'deals'">申报成交<span>({{ submittedDeals.length }})</span></button>
      <span v-if="selected" class="instruction-selected" :title="`${selected.name} · ${selected.orderNo}　共 ${details.rows.length} 条`">{{ selected.name }} · {{ selected.orderNo }}　共 {{ details.rows.length }} 条</span>
    </header>
    <InstructionDetailTable :key="childTab" v-model="detailPreferences[childTab]" :rows="details.rows" :columns="detailColumns"
      :shown="shown" :status-visual="statusVisual" :empty-text="selected ? details.emptyText : '请选择上方指令'" />
  </section>
  </div>
</template>

<style>
.variants-app .positions-tabs:has(+ .instruction-workspace) .global-account-filter{flex-basis:142px;width:142px}.instruction-workspace{display:grid;grid-template-rows:auto minmax(0,1fr) minmax(0,1fr);flex:1;min-height:0}.instruction-workspace>.el-table,.instruction-child>.el-table{min-height:0!important}.instruction-table .el-table__body tr{cursor:pointer}.variants-app .positions-pane .instruction-table .el-table__body tr.current-row>td.el-table__cell,.variants-app .positions-pane .instruction-table .el-table__body tr.current-row.hover-row>td.el-table__cell{background:#30343c!important;color:#e8eaed}.variants-app .positions-pane .instruction-table .el-table__body tr.current-row>td.el-table__cell:first-child{box-shadow:inset 2px 0 #bb984a}.instruction-table .instruction-progress{display:flex;align-items:center;gap:7px}.instruction-progress-track{width:66px;height:4px;border-radius:3px;background:#41464e}.instruction-progress-track i{display:block;height:100%;border-radius:3px;background:#bb984a}.instruction-exception{color:#db8490}.instruction-child{display:flex;flex-direction:column;min-width:0;min-height:0;border-top:1px solid #3b4048;background:#191c20}.instruction-child-tabs{display:flex;align-items:center;gap:18px;height:38px;padding:0 var(--instruction-detail-inset);border-bottom:1px solid #303338}.instruction-child-tabs button{height:100%;padding:0 2px;border:0;border-bottom:2px solid transparent;background:transparent;color:#969eaa;font-size:12px;cursor:pointer}.instruction-child-tabs button.active{border-bottom-color:#bb984a;color:#e8eaed}.instruction-selected{margin-left:auto;overflow:hidden;color:#8993a1;font-size:11px;text-overflow:ellipsis;white-space:nowrap}.instruction-child .el-table{max-width:100%}
.instruction-child { --instruction-detail-inset: 12px; }
.el-message.exception-message {
  --el-message-bg-color: var(--el-bg-color-overlay);
  --el-message-border-color: var(--el-border-color);
  --el-message-text-color: var(--el-text-color-primary);
}
.instruction-exception-details {
  --min-pane: min(350px, calc(50% - 5px));
  display: grid;
  grid-template-columns: clamp(var(--min-pane), calc(var(--entrust-split, 50%) - 5px), calc(100% - 10px - var(--min-pane))) 10px minmax(0, 1fr);
  min-height: 0;
}
.variants-app .instruction-child > .instruction-detail-table .el-table__cell:first-child > .cell { padding-inline-start: 14px; }
.variants-app .instruction-selected{color:#bb984a}
.variants-app .instruction-child-tabs button{flex:none;white-space:nowrap}
.variants-app .instruction-child-tabs button span{margin-left:3px;color:#bb984a;font-size:12px}
.variants-app .instruction-selected{white-space:nowrap}
.variants-app .instruction-table .instruction-selection-column .el-checkbox{transform:translateX(6px)}
.variants-app .instruction-table .instruction-selection-column .cell{overflow:visible}
.variants-app .positions-pane .instruction-table th.el-table-fixed-column--left{z-index:5}
/* Override the shared positional action colors for these explicit actions. */
.variants-app .instruction-grid .order-row-actions button.instruction-record-action {
  background: #2d5f97 !important;
  color: #f3f6f9 !important;
  box-shadow: inset 0 0 0 1px #4d84bd !important;
}
.variants-app .instruction-table .order-row-actions button.instruction-more-action {
  display: grid;
  place-items: center;
  background: var(--el-fill-color) !important;
  color: var(--el-text-color-primary) !important;
  box-shadow: inset 0 0 0 1px var(--el-border-color) !important;
}
.instruction-more-action::before {
  content: '';
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: -4px 0 currentColor, 4px 0 currentColor;
}
.instruction-actions-popper .el-dropdown-menu__item { justify-content: center; padding: 4px 8px; }
.instruction-actions-popper .operation-tooltip { display: flex; }
.instruction-actions-popper button:disabled { pointer-events: none; }
.instruction-table .instruction-transfer-column .cell { display: flex; justify-content: center; }
.variants-app .instruction-table .instruction-transfer-column .el-button.is-disabled { color: var(--el-disabled-text-color) !important; }
.instruction-table .operation-tooltip > button:disabled { pointer-events: none; }
.instruction-table .operation-tooltip:has(> button:disabled) { cursor: not-allowed; }
.variants-app .positions-pane .instruction-table th.el-table__cell.frozen-margin-column .cell,.variants-app .positions-pane .instruction-table td.el-table__cell.frozen-margin-column .cell{padding-right:8px}
.variants-app .positions-pane .instruction-table th.el-table__cell.instruction-progress-column .cell,.variants-app .positions-pane .instruction-table td.el-table__cell.instruction-progress-column .cell{padding-left:16px}
.variants-app .instruction-table .instruction-progress{display:inline-flex;align-items:center;gap:6px;vertical-align:middle;white-space:nowrap;font-variant-numeric:tabular-nums}
.variants-app .instruction-table .instruction-progress-ring{width:20px;height:20px;flex:none;transform:rotate(-90deg)}
.variants-app .instruction-table .instruction-progress-ring circle{fill:none;stroke-width:2.5}
.variants-app .instruction-table .instruction-progress-ring-track{stroke:#41464e}
.variants-app .instruction-table .instruction-progress-ring-value{stroke:#bb984a;stroke-linecap:round}
.instruction-workspace{container-type:inline-size;grid-template-rows:auto minmax(0,1fr) 10px minmax(0,1fr)}
.instruction-resize-handle{z-index:1;display:grid;place-items:center;width:100%;height:10px;padding:0;border:0;background:transparent;cursor:ns-resize;touch-action:none}
.instruction-resize-handle span{display:block;width:28px;height:3px;border-radius:3px;background:#535961;transition:background .15s ease}
.instruction-resize-handle:hover span,.instruction-resize-handle:focus-visible span,.instruction-workspace.is-resizing .instruction-resize-handle span{background:#c7a655}
.instruction-resize-handle:focus-visible{outline:none}
.instruction-resize-handle:focus-visible span{box-shadow:0 0 0 2px #bb984a66}
.instruction-workspace.is-resizing{user-select:none}
.variants-app .instruction-filters > .instruction-symbol-filter { width: 130px; }
.instruction-filters > .instruction-bulk-cancel {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 7px;
  border: 1px solid #80515a;
  border-radius: 3px;
  background: #282c32;
  color: #e6a6af;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}
.instruction-filters > .instruction-bulk-cancel:not(:disabled):hover { background: #493038; }
.instruction-filters > .instruction-bulk-cancel:disabled { opacity: .45; cursor: not-allowed; }
.instruction-filters > .instruction-bulk-cancel .el-icon { font-size: 13px; }
.variants-app .instruction-grid .instruction-side.is-buy{color:#df929c}
.variants-app .instruction-grid .instruction-side.is-sell{color:#73c3b2}
.bulk-cancel-dialog .el-dialog__footer{display:flex;justify-content:center;gap:8px}.bulk-cancel-dialog .el-dialog__footer .el-button{min-width:112px;margin:0}.bulk-cancel-dialog .el-button--primary{border-color:#8b424d!important;background:#8b424d!important}
</style>
