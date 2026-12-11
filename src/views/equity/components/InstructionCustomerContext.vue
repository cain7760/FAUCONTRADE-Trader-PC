<script setup>
import { computed, ref } from 'vue'
import { money, price as formatPrice } from '../variantData'
import { currencyFor, customerFrameworkFor, sharesWithUnit } from '../tradingPresentation'
import { claimedHtOrders, demoHtOrders, demoHtExceptionOrders, placedTrsOrders, poolOrders, traderHtOrders } from '../trsOrderStore'
import TrsCustomerOrderInfo from './TrsCustomerOrderInfo.vue'

const { order, accountLabel } = defineProps({
  order: { type: Object, required: true },
  accountLabel: String,
})
const chosenCustomer = ref('')
const htOrders = computed(() => [
  ...claimedHtOrders.value, ...(demoHtOrders.value ?? []),
  ...demoHtExceptionOrders.value, ...poolOrders.value, ...traderHtOrders.value,
])
const sourceOrder = computed(() => {
  const sourceId = order.sourceHtOrderId ?? placedTrsOrders.value.find(item => item.order.id === order.id)?.sourceOrderId
  return htOrders.value.find(item => item.id === sourceId || item.sourceOrderId === order.id)
})
const allocations = computed(() => order.customerDealRecords ?? [])
const customerCodes = computed(() => [...new Set(allocations.value.map(record => record.customerCode).filter(Boolean))])
const customerCode = computed(() => customerCodes.value.includes(chosenCustomer.value) ? chosenCustomer.value
  : customerCodes.value[0] || sourceOrder.value?.customerCode || '')
const matchingSource = computed(() => sourceOrder.value?.customerCode === customerCode.value ? sourceOrder.value : null)
const customer = computed(() => matchingSource.value || htOrders.value.find(item => item.customerCode === customerCode.value))
const customerSummary = computed(() => customer.value
  ?? (!customerCode.value && !sourceOrder.value ? order.demoAllocationCustomer : null))
const currencyValue = value => value?.replace(/\s*CNY$/, '')
const customerFields = computed(() => [
  ['客户名', customerSummary.value?.customer],
  ['客户编号', customerCode.value || customerSummary.value?.customerCode],
  ['客户框架', customerFrameworkFor(customerSummary.value, accountLabel)],
  ['交易账户', customerSummary.value?.account || accountLabel],
  ['当前总资产(CNY)', currencyValue(customerSummary.value?.assets), true],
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
    <section class="trs-customer-summary" aria-label="客户信息">
      <header>
        <h3>客户及下单信息</h3>
        <el-select v-if="customerCodes.length > 1" :model-value="customerCode" class="allocation-customer-select" size="small"
          aria-label="查看分配客户" @change="chosenCustomer = $event">
          <el-option v-for="code in customerCodes" :key="code" :label="code" :value="code" />
        </el-select>
      </header>
    </section>

    <div class="trs-summary-panels">
      <section class="trs-summary-panel" aria-label="客户下单信息">
        <div class="trs-description-scroll">
          <TrsCustomerOrderInfo :active-order="customerOrder" :split-input-label="amountOrder ? '订单金额' : '订单数量'" :is-amount-order="amountOrder">
            <template #before-order>
              <tbody aria-label="客户字段">
                <tr v-for="row in Math.ceil(customerFields.length / 2)" :key="row">
                  <template v-for="[label, value, numeric] in customerFields.slice((row - 1) * 2, row * 2)" :key="label">
                    <th>{{ label }}</th>
                    <td :class="{ 'trs-numeric': numeric }">{{ value || '--' }}</td>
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
.trs-description-scroll :deep(table) { table-layout: fixed; }
.trs-description-scroll :deep(th) { width: 18%; }
.trs-description-scroll :deep(th),
.trs-description-scroll :deep(td) {
  box-sizing: border-box;
  height: 34px;
  padding-block: 4px;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
</style>
