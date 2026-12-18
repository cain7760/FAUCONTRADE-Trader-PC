<script setup>
import { computed, ref } from 'vue'
import { money, price as formatPrice } from '../variantData'
import { currencyFor, sharesWithUnit } from '../tradingPresentation'
import { findInstructionSourceOrder, instructionCustomerOrders } from '../trsOrderStore'
import TrsCustomerOrderInfo from './TrsCustomerOrderInfo.vue'

const { order, accountLabel } = defineProps({
  order: { type: Object, required: true },
  accountLabel: String,
})
const tabs = ['下单信息', '成交明细']
const activeTab = ref(tabs[0])
const showDeals = computed(() => activeTab.value === tabs[1])
const chosenCustomer = defineModel('allocationCustomer', { type: String, default: '' })
function switchTab(event) {
  activeTab.value = showDeals.value ? tabs[0] : tabs[1]
  const button = event.currentTarget
  const next = button.nextElementSibling || button.previousElementSibling
  next.focus()
}
const htOrders = computed(instructionCustomerOrders)
const sourceOrder = computed(() => findInstructionSourceOrder(order, htOrders.value))
const allocations = computed(() => order.customerDealRecords ?? [])
const customerCodes = computed(() => [...new Set(allocations.value.map(record => record.customerCode).filter(Boolean))])
const customerCode = computed(() => customerCodes.value.includes(chosenCustomer.value) ? chosenCustomer.value
  : customerCodes.value[0] || order.customerCode || sourceOrder.value?.customerCode || order.demoAllocationCustomer?.customerCode || '')
const matchingSource = computed(() => sourceOrder.value?.customerCode === customerCode.value ? sourceOrder.value : null)
function customerForCode(code) {
  if (!code) return null
  if (sourceOrder.value?.customerCode === code) return sourceOrder.value
  if (order.demoAllocationCustomer?.customerCode === code) return order.demoAllocationCustomer
  return htOrders.value.find(item => item.customerCode === code)
}
const customerSummary = computed(() => customerForCode(customerCode.value))
const currencyValue = value => value?.replace(/\s*CNY$/, '')
const customerFields = computed(() => [
  ['客户名', customerSummary.value?.customer],
  ['交易账户', customerSummary.value?.account || accountLabel],
  ['账户可用(CNY)', currencyValue(customerSummary.value?.available), true],
])
const customerOrder = computed(() => matchingSource.value ?? ({
  underlying: order.name,
  code: order.code,
  direction: order.side === 'sell' ? '卖出' : '买入',
  attribute: order.openClose === '平' ? '平仓' : '开仓',
  price: order.price == null ? '市价' : formatPrice(order.price, order.market),
  quantity: order.quantity == null ? '--' : sharesWithUnit(order.quantity),
  amount: order.inputAmount == null && order.estimate == null ? '--' : `${money(order.inputAmount ?? order.estimate)} ${currencyFor(order)}`,
  submittedAt: order.orderTime || '--',
  remark: order.orderRemark || '--',
}))
const amountOrder = computed(() => matchingSource.value ? matchingSource.value.orderValueMode === 'amount' : order.inputAmount != null)
</script>

<template>
  <div class="instruction-customer-context">
    <section class="trs-customer-summary" aria-label="指令信息">
      <header>
        <nav v-if="$slots.deals" class="positions-tabs" role="tablist" aria-label="指令信息">
          <button v-for="tab in tabs" :key="tab" type="button" role="tab"
            :class="{ active: activeTab === tab }" :aria-selected="activeTab === tab"
            :tabindex="activeTab === tab ? 0 : -1" aria-controls="instruction-info-panel"
            @click="activeTab = tab"
            @keydown.left.right.prevent="switchTab">{{ tab }}</button>
        </nav>
        <h3 v-else>下单信息</h3>
        <slot v-if="showDeals" name="deal-summary" />
        <el-select v-else-if="customerCodes.length > 1" :model-value="customerCode" class="allocation-customer-select" size="small"
          aria-label="查看分配客户" @change="chosenCustomer = $event">
          <el-option v-for="(code, index) in customerCodes" :key="code" :label="customerForCode(code)?.customer || `客户 ${index + 1}`" :value="code" />
        </el-select>
      </header>
    </section>

    <div id="instruction-info-panel" class="trs-summary-panels" :role="$slots.deals ? 'tabpanel' : undefined" :aria-label="activeTab">
      <slot v-if="showDeals" name="deals" />
      <section v-else class="trs-summary-panel" aria-label="客户下单信息">
        <div class="trs-description-scroll">
          <TrsCustomerOrderInfo :active-order="customerOrder" :split-input-label="amountOrder ? '订单金额' : '订单数量'" :is-amount-order="amountOrder">
            <template #before-order>
              <tbody aria-label="客户字段">
                <tr v-for="row in Math.ceil(customerFields.length / 2)" :key="row">
                  <template v-for="[label, value, numeric] in customerFields.slice((row - 1) * 2, row * 2)" :key="label">
                    <th>{{ label }}</th>
                    <td :class="{ 'trs-numeric': numeric }"
                      :colspan="row * 2 > customerFields.length ? 3 : undefined">{{ value || '--' }}</td>
                  </template>
                </tr>
              </tbody>
            </template>
          </TrsCustomerOrderInfo>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.trs-numeric { font-family: var(--ft-font-numeric); }
.allocation-customer-select { width: 136px; }
.trs-customer-summary > header {
  height: auto;
  min-height: 38px;
  flex-wrap: wrap;
  gap: 0 16px;
}
.positions-tabs {
  height: 38px;
  gap: 20px;
  padding: 0;
  border: 0;
}
.positions-tabs > button { font: inherit; font-size: 12px; cursor: pointer; }
.trs-summary-panels {
  grid-template-columns: minmax(0, 1fr);
  min-height: 0;
}
.instruction-customer-context {
  overflow: hidden;
  border: 1px solid #303338;
  border-radius: 4px;
  background: #1e2023;
}
.trs-customer-summary,
.trs-summary-panels,
.trs-summary-panel {
  margin: 0;
  border: 0;
  border-radius: 0;
}
.trs-summary-panels :deep(.el-table__inner-wrapper::before) { display: none; }
.trs-description-scroll :deep(table) { table-layout: fixed; }
.trs-description-scroll :deep(th) { width: 18%; }
.trs-description-scroll :deep(tr > :last-child) { border-right: 0; }
.trs-description-scroll :deep(tbody:last-of-type > tr:last-child > *) { border-bottom: 0; }
.trs-description-scroll :deep(th),
.trs-description-scroll :deep(td) {
  box-sizing: border-box;
  height: 34px;
  padding-block: 4px;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
</style>
