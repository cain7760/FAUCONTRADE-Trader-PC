<script setup>
import { computed, inject, nextTick, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import BaseDialog from '../../../components/BaseDialog.vue'
import { useDialogShortcuts } from '../../../composables/useDialogShortcuts.js'
import InstructionTable from './InstructionTable.vue'
import InstructionDetailTable from './InstructionDetailTable.vue'
import { accounts } from '../fixtures'
import { tradingContextKey } from '../tradingContext'
import { marketInstruments, number, price as formatPrice } from '../variantData'
import { moneyWithUnit } from '../tradingPresentation'
import { marketClock } from '../../../domain/orders/marketSession.js'
import { exceptionOrderSources, exceptionStageOf, findInstructionSourceOrder, issueBindingDealNo } from '../trsOrderStore'
import { adjustExceptionDeals, canEditExceptionDeal, dealAmount, draftDealAmount, exceptionInstruction, exceptionPriceError, exceptionQuantityError, updateExceptionDraft } from '../instructionException.js'

const emit = defineEmits(['finish-ht'])
const { exceptionTargetId, demoOrders, orderStatusVisual, applyInstructionCustomerFeedback } = inject(tradingContextKey)
const sources = computed(() => exceptionOrderSources(demoOrders.value))
const instructions = computed(() => sources.value.map(source => ({
  ...exceptionInstruction(source),
  exceptionStage: exceptionStageOf(source),
})))
const detailHeight = ref(null)
const splitPercent = ref(50)
const splitDrag = ref(null)

function startSplit(event) {
  if (event.button !== 0 || splitDrag.value) return
  const bar = event.currentTarget
  bar.setPointerCapture(event.pointerId)
  splitDrag.value = { id: event.pointerId, offset: event.clientX - bar.getBoundingClientRect().left }
}
function moveSplit(event) {
  if (splitDrag.value?.id !== event.pointerId) return
  const bar = event.currentTarget
  const bounds = bar.parentElement.getBoundingClientRect()
  const x = event.clientX - bounds.left - splitDrag.value.offset + bar.offsetWidth / 2
  splitPercent.value = Math.min(70, Math.max(30, 100 * x / bounds.width))
}

const entrustPreferences = ref({})
const dealPreferences = ref({})
const selectedLine = ref(null)
const dialog = ref(null)
useDialogShortcuts(computed(() => Boolean(dialog.value)), {
  confirm, cancel: () => { dialog.value = null }, confirmOnInput: true,
})
const error = ref('')
const titles = { modify: '修改申报成交', finish: '转正常' }
const current = computed(() => instructions.value.find(row => row.id === dialog.value?.id))
const quote = computed(() => marketInstruments.find(item => item.code === current.value?.code && item.market === current.value?.market))
const line = computed(() => current.value?.entrustments.find(row => row.entrustNo === dialog.value?.entrustNo))
const editing = computed(() => dialog.value?.action === 'modify')
const priceErrors = computed(() => {
  const errors = new Map()
  for (const row of dialog.value?.rows ?? []) {
    if (!canEditExceptionDeal(row)) continue
    const message = exceptionPriceError(row.draftPrice, quote.value)
    if (message) errors.set(row.index, message)
  }
  return errors
})
const quantityError = computed(() => {
  if (!editing.value || !line.value) return ''
  let total = 0
  for (const row of dialog.value.rows) {
    if (row.status === '成交取消' || row.status === '待取消') continue
    const quantity = Number(row.draftQuantity)
    if (Number.isSafeInteger(quantity) && quantity > 0) total += quantity
  }
  return exceptionQuantityError(current.value, line.value, total)
})
const validationMessage = computed(() => {
  const messages = [...new Set(priceErrors.value.values())]
  if (quantityError.value) messages.push(quantityError.value)
  return messages.join('，') || error.value
})
function quantityExceeded(row) {
  return Boolean(quantityError.value) && Number(row.draftQuantity) > (row.filledQuantity || 0)
}
const pendingCancelCount = computed(() => dialog.value?.rows?.filter(row => row.status === '待取消').length ?? 0)
const editorColumns = [
  ['code', '标的代码', 76], ['name', '标的名称', 80], ['side', '买卖方向', 66],
  ['filledPrice', '成交均价', 82], ['filledQuantity', '成交数量', 90],
  ['filledAmount', '成交金额', 134], ['tradeNo', '成交编号', 118],
]

function recordChange(source, type, content) {
  const { date, time } = marketClock()
  const entry = { operator: '交易员', time: date + ' ' + time, type, content }
  source.exceptionChanges = [entry, ...(source.exceptionChanges ?? [])]
}
function fillLabel(deal) {
  return '成交 ' + (deal.tradeNo || deal.dealNo || '#' + deal.index)
}
function selectedNumber(order) {
  return selectedLine.value?.id === order?.id ? selectedLine.value?.entrustNo : null
}
function selectLine(order, row) {
  selectedLine.value = selectedNumber(order) === row.entrustNo ? null : { id: order.id, entrustNo: row.entrustNo }
}
function visibleDeals(order) {
  if (!order) return []
  const no = selectedNumber(order)
  return no ? order.deals.filter(deal => deal.entrustNo === no) : order.deals
}
function dealColumns(columns) {
  const widths = { side: 42, filledQuantity: 82 }
  const result = columns.map(([key, label, width]) => [key, label, widths[key] ?? width])
  result.splice(3, 0, ['status', '成交状态', 84])
  return result
}
function open(action, order) {
  dialog.value = { action, id: order.id }
  error.value = ''
}
function openEditor(order, entrust, shown, statusVisual) {
  selectedLine.value = { id: order.id, entrustNo: entrust.entrustNo }
  const rows = visibleDeals(order).map(row => ({
    ...row, draftPrice: canEditExceptionDeal(row) ? Number(row.filledPrice.toFixed(6)) : '',
    draftQuantity: row.filledQuantity,
  }))
  error.value = ''
  dialog.value = {
    action: 'modify', id: order.id, entrustNo: entrust.entrustNo, rows, shown, statusVisual,
    nextIndex: Math.max(0, ...order.deals.map(row => row.index)) + 1,
  }
}
const batchTable = ref(null)
async function addDraft() {
  const index = dialog.value.nextIndex++
  const { code, name, side, type, account, orderNo, orderTime, market, openClose, entrustNo, systemOrderId } = line.value
  dialog.value.rows.push({
    code, name, side, type, account, orderNo, orderTime, market, openClose, entrustNo, systemOrderId,
    index, isNew: true, status: '待新增', draftPrice: '', draftQuantity: '',
  })
  error.value = ''
  await nextTick()
  batchTable.value?.querySelector('[data-draft-index="' + index + '"]')?.closest('tr')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function removeDraft(row) {
  dialog.value.rows.splice(dialog.value.rows.indexOf(row), 1)
  error.value = ''
}
function setDealStatus(row, status) {
  row.status = status
  error.value = ''
}
function updateDraft(row, field, value) {
  updateExceptionDraft(row, field, value)
  error.value = ''
}
function fillAmountLabel(row) {
  if (!canEditExceptionDeal(row)) return dialog.value.shown(row, 'filledAmount')
  const amount = draftDealAmount(row)
  return amount === '' ? '- -' : moneyWithUnit(amount)
}
function saveBatch(order, source) {
  const result = adjustExceptionDeals(order, line.value, dialog.value.rows, quote.value)
  if (result.error) {
    error.value = result.error
    return
  }
  if (result.changes.length) {
    const summary = row => number(row.filledQuantity) + ' 股，金额 ' + dealAmount(row)
    for (const { previous, updated } of result.changes) {
      if (!previous) {
        const clock = marketClock()
        updated.tradeNo = issueBindingDealNo(order)
        updated.filledTime = clock.date + ' ' + clock.time
        recordChange(source, '新增成交', fillLabel(updated) + '，' + summary(updated))
      } else if (updated.status === '成交取消') {
        recordChange(source, '取消成交', fillLabel(previous) + '，' + summary(previous) + '，已成交 → 成交取消')
      } else {
        recordChange(source, '修改成交',
          fillLabel(previous) + '，' + summary(previous) + ' → ' + summary(updated))
      }
    }
    source.exceptionDeals = result.deals
    ElMessage.success({ message: '已调整 ' + result.changes.length + ' 笔成交', customClass: 'exception-message', duration: 1600 })
  }
  dialog.value = null
}
function outcomeFor(order) {
  if (!order.filledQuantity) return '撤单'
  return order.filledQuantity < order.quantity ? '部撤' : '全成'
}
function finish(order, source) {
  const customerCode = source.customerCode || findInstructionSourceOrder(order)?.customerCode || order.demoAllocationCustomer?.customerCode
  const records = order.deals.filter(deal => deal.status !== '成交取消').map(deal => ({
    customerCode, price: deal.filledPrice, quantity: deal.filledQuantity, dealNo: deal.tradeNo || deal.dealNo || issueBindingDealNo(order),
    systemOrderId: deal.systemOrderId, entrustNo: deal.entrustNo,
  }))
  const outcome = outcomeFor(order)
  recordChange(source, '转正常', '处理结果为' + outcome + '，有效成交 ' + number(order.filledQuantity) + ' 股')
  if (source.exceptionStage) {
    if (records.length) applyInstructionCustomerFeedback(source, records, customerCode)
    else source.feedback = '已确认未成交，异常处理完成。'
    source.status = outcome
    source.instructionStatusCode = { 全成: '8', 部撤: '5', 撤单: '6' }[outcome]
    source.canceledQuantity = order.quantity - order.filledQuantity
    if (order.inputAmount != null) {
      source.canceledAmount = Math.max(0, order.inputAmount - order.filledQuantity * order.filledPrice)
    }
    source.reportQuantity = 0
    source.frozenMargin = 0
    source.filledQuantity = order.filledQuantity
    source.filledPrice = order.filledPrice
    source.exceptionStage = 'done'
  } else {
    emit('finish-ht', source, records, outcome)
  }
  selectedLine.value = null
  ElMessage.success({ message: '已转正常，处理状态已更新为「已处理」', customClass: 'exception-message', grouping: true, duration: 1600 })
}
function confirm() {
  const order = current.value
  if (!order) return
  const source = sources.value.find(item => item.id === order.id)
  if (!source) return
  if (editing.value) return saveBatch(order, source)
  if (dialog.value.action === 'finish' && order.exceptionStage === 'pending') finish(order, source)
  dialog.value = null
}
</script>

<template>
  <section class="positions-pane exception-orders" aria-label="异常指令处理"
    :style="{ '--entrust-split': splitPercent + '%' }">
    <nav class="positions-tabs workspace-trading-tabs" aria-label="异常指令视图">
      <button type="button" class="workspace-tab-button active" aria-current="page">全部异常指令</button>
    </nav>
    <InstructionTable v-model:detail-height="detailHeight" exception-view :initial-id="exceptionTargetId" :orders="instructions"
      :accounts="accounts" :order-status-visual="orderStatusVisual" @select-instruction="selectedLine = null">
      <template #action="{ row }">
        <span v-if="row.exceptionStage === 'done'">--</span>
        <el-button v-else link type="primary" size="small" @click.stop="open('finish', row)">转正常</el-button>
      </template>
      <template #details="{ selected, childColumns, dealColumns: columns, shown, statusVisual }">
        <section class="instruction-child exception-entrusts" aria-label="委托表">
          <header class="exception-heading">
            <strong>申报委托 <span>({{ selected?.entrustments.length ?? 0 }})</span></strong>
            <span v-if="selected" class="exception-context">{{ selected.name }} · {{ selected.orderNo }}</span>
          </header>
          <InstructionDetailTable v-model="entrustPreferences" :rows="selected?.entrustments ?? []" :columns="childColumns"
            :shown="shown" :status-visual="statusVisual" empty-text="暂无申报委托"
            :row-class-name="({ row }) => row.entrustNo === selectedNumber(selected) ? 'current-row' : ''"
            @row-click="row => selectLine(selected, row)">
            <template #action="{ row }">
              <div class="order-row-actions">
                <button type="button" class="instruction-record-action" @click.stop="openEditor(selected, row, shown, statusVisual)">处理</button>
              </div>
            </template>
          </InstructionDetailTable>
        </section>
        <button type="button" class="instruction-resize-handle exception-width-handle" :class="{ dragging: splitDrag }"
          aria-label="调整申报委托和申报成交宽度" title="左右拖动调整宽度，方向键微调，双击等分"
          @pointerdown="startSplit" @pointermove="moveSplit" @lostpointercapture="splitDrag = null"
          @keydown.left.prevent="splitPercent = Math.max(30, splitPercent - 2)"
          @keydown.right.prevent="splitPercent = Math.min(70, splitPercent + 2)"
          @dblclick="splitPercent = 50"><span /></button>
        <section class="instruction-child exception-deals" aria-label="成交表">
          <header class="exception-heading">
            <strong>申报成交 <span>({{ visibleDeals(selected).length }})</span></strong>
          </header>
          <InstructionDetailTable v-model="dealPreferences" :rows="visibleDeals(selected)" :columns="dealColumns(columns)"
            :shown="shown" :status-visual="statusVisual" empty-text="暂无申报成交" />
        </section>
      </template>
    </InstructionTable>
    <BaseDialog v-if="dialog && current" :model-value="true" :title="titles[dialog.action]" :width="editing ? 'min(760px, calc(100vw - 32px))' : 'min(400px, calc(100vw - 32px))'"
      class="variant-confirm exception-dialog" :class="{ 'exception-editor': editing }" align-center append-to-body :append-to="editing ? '.variants-app' : 'body'"
      :close-on-click-modal="false" @update:model-value="dialog = null">
      <div class="exception-identity">
        <span>{{ current.name }}({{ current.code }}) · {{ current.orderNo }}</span>
        <span v-if="validationMessage" id="exception-deal-error" role="alert">{{ validationMessage }}</span>
      </div>
      <template v-if="editing">
        <div class="exception-order-facts">
          <span>涨停价 <b class="is-buy">{{ quote?.limitUp == null ? '--' : formatPrice(quote.limitUp, current.market) }}</b></span>
          <span>跌停价 <b class="is-sell">{{ quote?.limitDown == null ? '--' : formatPrice(quote.limitDown, current.market) }}</b></span>
          <span>订单属性 <b>{{ dialog.shown(current, 'attribute') }}</b></span>
          <span>订单价格 <b>{{ dialog.shown(current, 'price') }}</b></span>
          <span>方向 <b :class="'is-' + current.side">{{ current.side === 'buy' ? '买入' : '卖出' }}</b></span>
        </div>
        <div class="exception-batch-summary">
          <span>委托编号 {{ line.entrustNo }}　委托数量 {{ number(line.quantity) }} 股</span>
          <span v-if="pendingCancelCount" role="status" class="exception-cancel-notice">提交后将取消 {{ pendingCancelCount }} 笔成交</span>
          <button type="button" class="trs-deal-add-record" @click="addDraft">
            <el-icon aria-hidden="true"><Plus /></el-icon>新增成交
          </button>
        </div>
        <div ref="batchTable" class="exception-batch-table positions-pane">
          <InstructionDetailTable :rows="dialog.rows" :action-width="78" empty-text="暂无申报成交"
            :row-class-name="({ row }) => row.status === '待取消' ? 'fill-pending-cancel' : ''"
            :columns="editorColumns" :shown="dialog.shown" :status-visual="dialog.statusVisual">
            <template #filledPrice="{ row }">
              <el-input v-if="canEditExceptionDeal(row)" :model-value="row.draftPrice" size="small" inputmode="decimal"
                :class="{ 'is-error': priceErrors.has(row.index) }" :aria-invalid="priceErrors.has(row.index)"
                :aria-describedby="priceErrors.has(row.index) ? 'exception-deal-error' : undefined"
                aria-label="成交均价" @update:model-value="updateDraft(row, 'draftPrice', $event)" />
              <span v-else>{{ dialog.shown(row, 'filledPrice') }}</span>
            </template>
            <template #filledQuantity="{ row }">
              <el-input v-if="canEditExceptionDeal(row)" :model-value="row.draftQuantity" size="small" inputmode="numeric"
                :class="{ 'is-error': quantityExceeded(row) }" :aria-invalid="quantityExceeded(row)"
                :aria-describedby="quantityExceeded(row) ? 'exception-deal-error' : undefined"
                aria-label="成交数量" @update:model-value="updateDraft(row, 'draftQuantity', $event)" />
              <span v-else>{{ dialog.shown(row, 'filledQuantity') }}</span>
            </template>
            <template #filledAmount="{ row }">
              <span class="exception-fill-amount">{{ fillAmountLabel(row) }}</span>
            </template>
            <template #action="{ row }">
              <span v-if="row.status === '成交取消'" class="exception-cancelled">成交已取消</span>
              <button v-else-if="row.isNew" :data-draft-index="row.index" type="button" class="exception-cancel-fill" @click="removeDraft(row)">移除</button>
              <span v-else class="exception-fill-switch" role="group" :aria-label="'成交状态 ' + fillLabel(row)">
                <button type="button" :aria-pressed="row.status !== '待取消'" @click="setDealStatus(row, '已成交')">成交</button>
                <button type="button" :aria-pressed="row.status === '待取消'" @click="setDealStatus(row, '待取消')">取消</button>
              </span>
            </template>
          </InstructionDetailTable>
        </div>
      </template>
      <p v-else>有效成交 {{ number(current.filledQuantity) }} 股，确定转正常并按「{{ outcomeFor(current) }}」反馈客户吗？确认后该指令将标记为「已处理」。</p>
      <template #footer>
        <el-button @click="dialog = null">取消[Esc]</el-button>
        <el-button type="primary" @click="confirm">{{ editing ? '提交' : '确定' }}[Enter]</el-button>
      </template>
    </BaseDialog>
  </section>
</template>

<style>
.trader-center-layout > .exception-orders { grid-area: 1 / 2; }
.variants-app .exception-orders .instruction-table .el-table__cell:first-child > .cell { padding-inline-start: 12px; }
.exception-orders .exception-entrusts { border-right: 1px solid #3b4048; }
.exception-orders .exception-deals { border-left: 1px solid #3b4048; }
.exception-orders .instruction-resize-handle.exception-width-handle {
  width: 10px;
  height: 100%;
  border-top: 1px solid #3b4048;
  cursor: ew-resize;
}
.instruction-resize-handle.exception-width-handle span { width: 3px; height: 28px; }
.exception-width-handle.dragging span { background: var(--el-color-primary); }
.exception-orders .exception-heading {
  display: flex;
  align-items: center;
  flex: none;
  gap: 12px;
  height: 38px;
  padding: 0 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 12px;
  white-space: nowrap;
}
.exception-heading strong span, .exception-identity { color: var(--el-color-primary); }
.exception-context { overflow: hidden; text-overflow: ellipsis; color: var(--el-text-color-secondary); }
.el-dialog.exception-dialog.exception-editor { display: flex; flex-direction: column; height: 520px !important; }
.exception-editor .el-dialog__body { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.exception-order-facts { display: flex; flex-wrap: wrap; gap: 6px 24px; margin-bottom: 10px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 16px; }
.exception-order-facts b { margin-left: 4px; color: var(--el-text-color-primary); font-weight: 500; }
.exception-order-facts .is-buy { color: var(--ft-color-up); }
.exception-order-facts .is-sell { color: var(--ft-color-down); }
.exception-batch-summary { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; color: var(--el-text-color-regular); font-size: 12px; }
.exception-batch-summary .trs-deal-add-record { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--el-color-primary); }
.exception-batch-summary .trs-deal-add-record:hover { color: #d6b877; }
.exception-batch-table { flex: 1; min-height: 0; border: 1px solid var(--el-border-color-lighter); }
.exception-batch-table .trading-table th.el-table__cell { height: 30px; padding-block: 0; }
.variants-app .exception-batch-table .trading-table td.el-table__cell { height: 42px !important; padding-block: 0; }
.exception-batch-table .exception-fill-amount { display: block; white-space: normal; overflow-wrap: anywhere; line-height: 16px; }
.exception-editor .exception-identity { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.exception-identity [role="alert"] { margin-left: auto; text-align: right; font-size: 12px; color: var(--el-color-danger); }
.exception-batch-table .el-input.is-error .el-input__wrapper { box-shadow: inset 0 0 0 1px #d84e57; }
.exception-batch-table .el-input { --el-input-height: 28px; }
.exception-batch-table .el-input__inner { text-align: right; font-variant-numeric: tabular-nums; }
.exception-batch-table .exception-cancel-fill {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-color-danger);
  font-size: 12px;
  cursor: pointer;
}
.exception-cancel-notice { color: var(--el-color-danger); }
.exception-cancelled { color: var(--el-text-color-secondary); }
.variants-app .exception-batch-table .trading-table .el-table__body tr.fill-pending-cancel > td.el-table__cell {
  background: #3c282e !important;
}
.exception-fill-switch {
  display: inline-flex;
  vertical-align: middle;
  border-radius: 3px;
  background: var(--el-bg-color);
  box-shadow: inset 0 0 0 1px var(--el-border-color);
}
.exception-fill-switch button {
  width: 34px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--el-text-color-secondary);
  font: inherit;
  line-height: 22px;
  cursor: pointer;
}
.exception-fill-switch button:hover { color: var(--el-text-color-primary); }
.exception-fill-switch button[aria-pressed="true"] {
  color: var(--ft-color-down);
  background: #243d35;
  box-shadow: inset 0 0 0 1px currentColor;
}
.exception-fill-switch button:last-child[aria-pressed="true"] {
  color: var(--el-color-danger);
  background: #4a2c33;
}
.exception-batch-table .exception-cancel-fill:hover { text-decoration: underline; }
.exception-entrusts .instruction-record-action { min-width: 40px; }
.exception-entrusts .el-table__row { cursor: pointer; }
.variants-app .exception-orders .exception-entrusts .el-table__body tr.current-row > td.el-table__cell {
  --el-table-current-row-bg-color: #30343c;
  background: var(--el-table-current-row-bg-color) !important;
}
.exception-orders .exception-entrusts .current-row > td:first-child { box-shadow: inset 2px 0 var(--el-color-primary); }
.exception-dialog .exception-identity { margin-bottom: 12px; }
</style>
