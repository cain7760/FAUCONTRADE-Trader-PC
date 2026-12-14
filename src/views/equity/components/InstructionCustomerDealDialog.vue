<script setup>
import { computed, nextTick, ref } from 'vue'
import BaseDialog from '../../../components/BaseDialog.vue'
import CancelOrderIcon from '../../../components/trading/CancelOrderIcon.vue'
import InstructionCustomerContext from './InstructionCustomerContext.vue'
import { number, price as formatPrice } from '../variantData'

const props = defineProps({
  order: { type: Object, required: true },
  accountLabel: String,
  fillProgress: { type: Number, default: null },
})
const emit = defineEmits(['close', 'save', 'cancel-trade'])
const cancelVisible = ref(false)
let nextId = 0
function entry(record = {}) {
  return {
    id: ++nextId,
    customerCode: record.customerCode ?? props.order.demoAllocationCustomer?.customerCode ?? '',
    dealNo: record.dealNo || '',
    price: record.price ?? (props.order.filledPrice == null ? '' : formatPrice(props.order.filledPrice, props.order.market).replaceAll(',', '')),
    quantity: record.quantity ?? '',
  }
}
const records = ref(props.order.customerDealRecords?.length ? props.order.customerDealRecords.map(entry) : [entry()])
const error = ref('')
const recordList = ref(null)
const execution = computed(() => props.order.instructionExecution ?? props.order)
const fillPercent = computed(() => props.fillProgress == null ? null : Math.round(props.fillProgress * 100))
async function addRecord() {
  records.value.push(entry())
  await nextTick()
  if (recordList.value) recordList.value.scrollTop = recordList.value.scrollHeight
}
function save() {
  error.value = ''
  const values = records.value.map(({ customerCode, dealNo, price, quantity }) => ({
    customerCode: customerCode.trim(), dealNo: dealNo.trim(), price: Number(price),
    quantity: String(quantity ?? '').trim() === '' ? null : Number(quantity),
  }))
  if (values.some(row => !Number.isSafeInteger(row.quantity) || row.quantity < 0)) {
    error.value = '请填写成交数量（0 或正整数股数）。'
    return
  }
  const fills = values.filter(row => row.quantity > 0)
  if (!fills.length) {
    cancelVisible.value = true
    return
  }
  if (fills.some(row => !row.customerCode || !Number.isFinite(row.price) || row.price <= 0)) {
    error.value = '请填写客户编号和有效价格。'
    return
  }
  const limit = Number(execution.value.filledQuantity || props.order.quantity || 0)
  if (fills.reduce((total, row) => total + row.quantity, 0) > limit) {
    error.value = '分配数量合计不能超过该指令可分配的股数。'
    return
  }
  emit('save', fills)
}
function confirmCancel() {
  const customerCode = props.order.customerDealRecords?.[0]?.customerCode
    || records.value.find(row => row.customerCode.trim())?.customerCode.trim() || ''
  emit('cancel-trade', customerCode)
}
</script>

<template>
  <BaseDialog :model-value="true" title="录入客户成交" width="min(680px, calc(100vw - 32px))"
    top="var(--ft-dialog-top)" class="trs-action-dialog instruction-deal-dialog" append-to-body :close-on-press-escape="!cancelVisible"
    @update:model-value="visible => { if (!visible) emit('close') }">
    <form id="instruction-deal-form" class="trs-action-dialog-body" @submit.prevent="save">
      <div class="instruction-deal-context">
        <strong class="instruction-deal-id">{{ order.name }} · {{ order.orderNo }}</strong>
        <div class="instruction-deal-fill">
          <span>已成交 {{ number(execution.filledQuantity || 0) }} 股</span>
          <span class="instruction-deal-progress">
            成交进度
            <el-progress v-if="fillPercent != null" type="circle" :width="18" :stroke-width="2" :percentage="fillPercent"
              color="var(--el-color-primary)" :show-text="false" aria-label="成交进度" />
            {{ fillPercent == null ? '--' : `${fillPercent}%` }}
          </span>
        </div>
      </div>
      <InstructionCustomerContext class="instruction-deal-customer-context" :order="order" :account-label="accountLabel" />
      <div class="instruction-deal-entry-heading">
        <h3>录入成交</h3>
        <div class="instruction-deal-entry-actions">
          <button type="button" class="instruction-cancel-trade" @click="cancelVisible = true">
            <CancelOrderIcon />取消交易
          </button>
          <button type="button" class="trs-deal-add-record" @click="addRecord">新增成交记录</button>
        </div>
      </div>
      <div class="trs-customer-deal-editor">
        <div ref="recordList" class="instruction-deal-record-list">
          <div class="trs-customer-deal-editor-head" aria-hidden="true">
            <span>客户编号<i>*</i></span><span>成交价格<i>*</i></span><span>成交数量（股）<i>*</i></span><span></span>
          </div>
          <div v-for="(row, index) in records" :key="row.id" class="trs-customer-deal-editor-row instruction-deal-row">
            <el-input v-model="row.customerCode" aria-label="客户编号" placeholder="请输入" />
            <el-input v-model="row.price" aria-label="成交价格" placeholder="请输入" inputmode="decimal" />
            <el-input v-model="row.quantity" aria-label="成交数量" placeholder="请输入" inputmode="numeric" />
            <button type="button" class="trs-deal-record-remove" :disabled="records.length === 1"
              :aria-label="`删除第 ${index + 1} 笔成交`" @click="records.splice(index, 1)">删除</button>
          </div>
        </div>
        <p v-if="error" class="trs-action-validation is-error" role="alert">{{ error }}</p>
      </div>
    </form>
    <template #footer>
      <el-button @click="emit('close')">关闭</el-button>
      <el-button type="primary" native-type="submit" form="instruction-deal-form">反馈客户</el-button>
    </template>
  </BaseDialog>
  <BaseDialog v-model="cancelVisible" title="取消交易" width="min(460px, calc(100vw - 32px))"
    class="trs-action-dialog instruction-cancel-confirm" align-center append-to-body :close-on-click-modal="false">
    <p class="trs-action-dialog-body">是否取消此账户交易信息（已成交部分若不关联至其他客户将簿记在中间账户）</p>
    <template #footer>
      <el-button @click="cancelVisible = false">否</el-button>
      <el-button type="danger" @click="confirmCancel">是</el-button>
    </template>
  </BaseDialog>
</template>

<style>
.instruction-deal-dialog.el-dialog {
  padding: 0;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - var(--ft-dialog-top) - 16px);
}
.instruction-deal-dialog .el-dialog__header,
.instruction-deal-dialog .el-dialog__footer { flex: none; }
.instruction-deal-dialog.trs-action-dialog .el-dialog__body {
  min-height: 0;
  overflow: auto;
  padding: 0 !important;
}
</style>

<style scoped>
.instruction-deal-context {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
  font-size: 12px;
}
.instruction-deal-id {
  color: var(--el-color-primary, #bb984a);
  font-size: 14px;
  font-weight: 700;
}
.instruction-deal-fill,
.instruction-deal-progress {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.instruction-deal-fill {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px 12px;
  margin-left: auto;
}
.instruction-deal-customer-context { margin-bottom: 12px; }
.instruction-deal-entry-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.instruction-deal-entry-heading h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
}
.trs-customer-deal-editor {
  padding: 12px 0 0;
}
.instruction-deal-entry-actions {
  display: flex;
  align-items: center;
  gap: 16px;
}
.instruction-cancel-trade {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #e2767c;
  font: inherit;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}
.instruction-cancel-trade svg { width: 13px; height: 13px; }
.instruction-cancel-trade:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}
.instruction-deal-record-list {
  --entry-heading-height: 18px;
  --entry-row-height: 32px;
  --entry-row-gap: 8px;
  display: grid;
  align-content: start;
  gap: var(--entry-row-gap);
  max-height: calc(var(--entry-heading-height) + 3 * (var(--entry-row-height) + var(--entry-row-gap)));
  overflow-y: auto;
}
.instruction-deal-record-list .trs-customer-deal-editor-head {
  position: sticky;
  z-index: 1;
  top: 0;
  height: var(--entry-heading-height);
  background: #202226;
}
.instruction-deal-record-list .instruction-deal-row { height: var(--entry-row-height); }
.trs-customer-deal-editor-head,
.trs-customer-deal-editor-row {
  grid-template-columns: repeat(3, minmax(0, 1fr)) 28px;
  font-size: 12px;
}
</style>
