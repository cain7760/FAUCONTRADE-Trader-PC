<script setup>
import { executionChannelFor, executionChannelLabels } from '../executionChannel.js'
import { isValidPovDuration } from '../../../domain/orders/povSchedule.js'
import { computed, inject, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ArrowDownBold, ArrowLeft, Delete, Plus, RefreshRight, Search } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import BaseDialog from '../../../components/BaseDialog.vue'
import { useDialogShortcuts } from '../../../composables/useDialogShortcuts.js'
import TrsExceptionOrders from './TrsExceptionOrders.vue'
import TrsApprovalDialog from './TrsApprovalDialog.vue'
import ColumnConfigPopover from '../../../components/trading/ColumnConfigPopover.vue'
import OrderHistoryDialog from './OrderHistoryDialog.vue'
import TradingTable from '../../../components/trading/TradingTable.vue'
import TrsDoneOrdersTable from './TrsDoneOrdersTable.vue'
import InstructionDetailTable from './InstructionDetailTable.vue'
import TrsSystemOrdersTable from './TrsSystemOrdersTable.vue'
import TrsSplitDraftTable from './TrsSplitDraftTable.vue'
import TrsCustomerOrderInfo from './TrsCustomerOrderInfo.vue'
import { accounts, positions } from '../fixtures'
import { tradingContextKey } from '../tradingContext'
import { customerFrameworkFor } from '../tradingPresentation.js'
import { normalizeOrderType, orderTypeError } from '../orderMarketRules.js'
import { exceptionInstruction } from '../instructionException.js'
import { claimedHtOrders, demoHtOrders, demoHtExceptionOrders, instructionBindingOrders, releasedBindingOrders, requeueCancelledBinding, placedTrsOrders, releaseHtDeal, consumeReleasedHtDeals, issueBindingDealNo } from '../trsOrderStore'

const props = defineProps({
  exceptionsOnly: Boolean,
  bindingOnly: Boolean,
})
const emit = defineEmits(['back-to-pool', 'place-order', 'deal-recorded', 'binding-pending-count'])
const { orderStatusVisual } = inject(tradingContextKey)
const originalTradePreferences = ref({})
const activeView = ref('todo')
const keyword = ref('')
const keywordFocused = ref(false)
const statusFilter = ref([])
const doneFilters = ref({ customer: '', customerCode: '', orderNo: '', underlying: '', status: '' })
const appliedDoneFilters = ref({ ...doneFilters.value })
const donePage = ref(1)
const donePageSize = 10
const selectedDoneOrders = ref([])
const doneColumnOptions = props.bindingOnly ? [
  ['customer', '客户名'], ['customerCode', '客户编号'], ['underlying', '标的物'], ['status', '订单状态'],
  ['account', '交易账户'], ['tradeType', '交易类型'], ['dealNo', '成交编号'],
  ['filledPrice', '成交价格'], ['filledQuantity', '成交数量'], ['orderNo', '订单编号'],
] : [
  ['customerInfo', '客户信息'], ['customerOrder', '客户下单信息'],
  ['traderOrder', '交易员下单信息'], ['dealInfo', '成交信息'],
]
const doneColumnDefaults = doneColumnOptions.map(([key]) => key)
const visibleDoneColumnKeys = ref([...doneColumnDefaults])
const selectedOrderId = ref('trs-001')
const splitVisible = ref(false)
const approvalVisible = ref(false)
const rejectVisible = ref(false)
const lineCancelVisible = ref(false)
const lineToCancel = ref(null)
const editingSystemOrderId = ref(null)
const systemOrderEditDraft = ref(null)
const splitLines = ref([])
const splitAlgorithmPopoverLineId = ref(null)
const splitAlgorithmDraft = ref({ strategy: 'DMA', povHours: 1, povMinutes: 0, participation: 10 })
// Keep the split-order counterparties aligned with the quick-order ticket.
const splitCounterparties = [
  { label: '线下单', value: 'offline' },
  { label: '中金公司', value: '中金公司' },
  { label: '中信证券', value: '中信证券' },
  { label: '国泰君安', value: '国泰君安' },
]
const rejectionReason = ref('')
const splitError = ref('')
const rejectError = ref('')
const customerRefreshing = ref(false)
const customerRefreshTime = ref('账户实时概览')
const heldUnderlyings = positions.map(position => ({
  underlying: position.name,
  code: `${position.code}.${position.market}`,
  price: position.price.toFixed(2),
}))
const customerNames = ['Kevin_292933', 'Olivia_102484', 'Ethan_843701', 'Sophia_591620', 'Liam_308416', 'Ava_774209', 'Noah_663845', 'Emma_420918', 'Lucas_857340', 'Mia_184276', 'Leo_530192', 'Ivy_949601', 'Owen_271860', 'Jade_560281', 'Harper_476910', 'Grace_183607']
const povHourOptions = Array.from({ length: 7 }, (_, hour) => hour)
const povMinuteOptions = computed(() => Array.from({ length: Number(splitAlgorithmDraft.value.povHours) === 6 ? 31 : 60 }, (_, minute) => minute))
watch(() => splitAlgorithmDraft.value.povHours, value => { if (Number(value) === 6 && Number(splitAlgorithmDraft.value.povMinutes) > 30) splitAlgorithmDraft.value.povMinutes = 30 })
function dealQuantityValue(value) {
  const text = String(value ?? '')
  return toNumeric(text) * (text.includes('万') ? 10000 : 1)
}
function calculatedPrincipal(price, quantity) { return toNumeric(price) * dealQuantityValue(quantity) }
function formatPrincipal(price, quantity) {
  const value = calculatedPrincipal(price, quantity)
  return value > 0 ? `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CNY` : ''
}
function dealQuantityLabel(order, price) {
  if (order.orderValueMode !== 'amount') return order.quantity
  const priceValue = toNumeric(price)
  if (!priceValue) return ''
  const quantity = toNumeric(order.amountValue ?? order.amount) / priceValue
  return quantity > 0 ? `${quantity.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 股` : ''
}
const customerFrameworkMarkupRate = 0.05
function completedCustomerDeal(order) {
  const recordedDeals = order?.cancelledBindingRecords ?? order?.dealRecords ?? []
  if (recordedDeals.length) {
    const quantity = recordedDeals.reduce((total, deal) => total + Number(deal.quantity || 0), 0)
    const amount = recordedDeals.reduce((total, deal) => total + Number(deal.price || 0) * Number(deal.quantity || 0), 0)
    if (quantity > 0 && Number.isFinite(amount)) return { price: amount / quantity, quantity }
  }
  if (order?.customerDealReleased) return null
  const completedOrders = filledSystemOrders(order)
  if (!completedOrders.length) return null
  const quantity = completedOrders.reduce((total, line) => total + Number(line.quantity || 0), 0)
  const amount = completedOrders.reduce((total, line) => total + Number(line.price || 0) * Number(line.quantity || 0), 0)
  if (!quantity || !Number.isFinite(amount)) return null
  return {
    price: amount / quantity * (1 + customerFrameworkMarkupRate),
    quantity: quantity * (1 + customerFrameworkMarkupRate),
  }
}
function formatCompletedDealQuantity(value) {
  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 股`
}
function doneOrderInputValue(order) {
  if (order?.orderValueMode === 'amount') return formatSplitValue(order.amountValue ?? toNumeric(order.amount), true)
  return order?.quantity || '--'
}
function doneOrderOutputValue(order) {
  if (order?.orderValueMode === 'amount') return dealQuantityLabel(order, order.price) || '--'
  return order?.amount || '--'
}
function doneSystemOrderValue(order, formatter, separator = '、') {
  const values = (order?.systemOrders || []).map(formatter).filter(value => value !== undefined && value !== null && value !== '')
  return values.length ? values.join(separator) : '--'
}
function doneSystemOrderStatus(order) {
  const statuses = (order?.systemOrders || []).map(line => line.orderStatus).filter(Boolean)
  if (!statuses.length) return '--'
  if (statuses.some(status => ['异常', '撤单失败'].includes(status))) return '异常'
  if (statuses.includes('委托中')) return '委托中'
  if (statuses.every(status => status === '已成交')) return '已成交'
  if (statuses.every(status => status === '已撤单')) return '已撤单'
  return statuses[0]
}
function doneSystemOrderPrice(line) {
  const price = Number(line?.price)
  return Number.isFinite(price) && price > 0 ? price.toFixed(2) : '--'
}
function doneSystemOrderInputValue(line) {
  return line?.orderValueMode === 'amount'
    ? formatSplitValue(line.inputAmount ?? line.amount, true)
    : formatSplitValue(line.quantity, false)
}
function doneSystemOrderDealAmount(line) {
  if (line?.orderStatus !== '已成交') return '--'
  return line.deal?.nominalPrincipal || formatPrincipal(line.price, line.quantity) || '--'
}
function doneSystemOrderDealQuantity(line) {
  if (line?.orderStatus !== '已成交') return '--'
  return line.deal?.counterpartyQuantity || formatCompletedDealQuantity(Number(line.quantity) || 0)
}
function doneDealNo(order) {
  return (order?.cancelledBindingRecords ?? order?.dealRecords)?.map(record => String(record.dealNo || '').trim()).filter(Boolean).join('、') || order?.deal?.dealNo || '--'
}
function doneDealPrice(order) {
  const deal = completedCustomerDeal(order)
  return deal ? deal.price.toFixed(2) : '--'
}
function doneDealQuantity(order) {
  const deal = completedCustomerDeal(order)
  return deal ? formatCompletedDealQuantity(deal.quantity) : '--'
}
function withCalculatedPrincipals(deal) {
  return {
    ...deal,
    nominalPrincipal: formatPrincipal(deal.counterpartyPrice, deal.counterpartyQuantity),
    customerPrincipal: formatPrincipal(deal.customerPrice, deal.customerQuantity),
  }
}

function createDealInfo(order) {
  const isDealAllocationPending = order.status === 'dealAllocationPending'
  const nominalPrincipal = formatPrincipal(order.price, order.quantity)
  return {
    dealNo: '',
    counterpartyPrice: order.status === 'rejected' ? '--' : isDealAllocationPending ? '' : order.price,
    counterpartyQuantity: order.status === 'rejected' ? '--' : isDealAllocationPending ? '' : order.quantity,
    nominalPrincipal: order.status === 'rejected' ? '--' : isDealAllocationPending ? '' : nominalPrincipal,
    pendingAllocatedPrincipal: order.status === 'rejected' ? order.amount : isDealAllocationPending ? '' : '0.00 CNY',
    customerPrice: order.status === 'rejected' ? '--' : isDealAllocationPending ? '' : order.price,
    customerQuantity: order.status === 'rejected' ? '--' : isDealAllocationPending ? '' : order.quantity,
    customerPrincipal: order.status === 'rejected' ? '--' : isDealAllocationPending ? '' : nominalPrincipal,
  }
}

function createManualSplitDealInfo() {
  return {
    dealNo: '',
    counterpartyPrice: '',
    counterpartyQuantity: '',
    nominalPrincipal: '',
    pendingAllocatedPrincipal: '',
    customerPrice: '',
    customerQuantity: '',
    customerPrincipal: '',
  }
}

function createInitialSystemOrders(order) {
  const hasPlacedTraderOrder = ['orderProcessed', 'dealAllocationPending', 'feedbackCompleted'].includes(order.status)
    || (order.status === 'amendCompleted' && order.traderOrderPlaced)
  if (!hasPlacedTraderOrder) return []
  const isAmount = order.orderValueMode === 'amount'
  const sourceValue = isAmount ? order.amountValue ?? order.amount : order.quantityValue ?? order.quantity
  const total = isAmount ? toNumeric(sourceValue) : dealQuantityValue(sourceValue)
  const price = Number(String(order.price || 0).replace(/[^\d.-]/g, '')) || 0
  const isNonstandard = order.standard === '非标'
  const isFilled = ['dealAllocationPending', 'feedbackCompleted'].includes(order.status)
  return [{
    id: `${order.id}-system-1`,
    counterparty: isNonstandard ? null : '中金公司',
    executionChannel: isNonstandard ? 'offline' : 'counterparty',
    account: order.account,
    orderType: 'limit',
    price,
    quantity: isAmount && price > 0 ? Number((total / price).toFixed(2)) : total,
    inputAmount: isAmount ? total : null,
    orderValueMode: isAmount ? 'amount' : 'quantity',
    side: order.direction === '卖出' ? 'sell' : 'buy',
    strategy: 'DMA',
    orderStatus: isFilled ? '已成交' : '委托中',
    deal: isFilled ? { nominalPrincipal: order.amount || formatPrincipal(price, total), counterpartyQuantity: order.quantity || formatCompletedDealQuantity(total) } : undefined,
  }]
}
function createInitialCustomerDealRecords(order) {
  const quantity = order.initialCustomerDealQuantity ?? (order.status === 'feedbackCompleted' ? dealQuantityValue(order.quantity) : 0)
  if (quantity <= 0) return []
  return [{
    id: `${order.id}-customer-deal-1`,
    dealNo: `CJ${String(order.orderNo).replace(/\D/g, '').slice(-8)}`,
    price: toNumeric(order.price),
    quantity,
  }]
}

if (!demoHtOrders.value) demoHtOrders.value = [
  { id: 'trs-001', underlying: '中证500指数收益互换', code: '000905.SH', customer: '华信资产管理', orderNo: 'HT202609220001', standard: '标准', status: 'orderPending', account: 'TRS_T0 - 自营一号', direction: '买入', attribute: '开仓', price: '6,850.00', quantity: '100 万', amount: '10,000,000.00 CNY', submittedAt: '2026-09-22 09:36:12', remark: '请在流动性允许范围内完成建仓。', customerCode: 'CUS-001024', assets: '128,560,000.00 CNY', available: '46,250,000.00 CNY' },
  { id: 'trs-014', underlying: '中国平安', code: '601318.SH', customer: '吴桐资产', orderNo: 'HT202609220013', standard: '标准', status: 'orderPending', account: 'TRS_T1 - 自营二号', direction: '买入', attribute: '开仓', price: '48.60', quantity: '493,827 股', quantityValue: 493827, amount: '24,000,000.00 CNY', amountValue: 24000000, orderValueMode: 'amount', submittedAt: '2026-09-22 10:52:16', remark: '客户按订单金额提交，拆单时按金额分配。', customerCode: 'CUS-003106', assets: '156,900,000.00 CNY', available: '51,680,000.00 CNY' },
  { id: 'trs-002', underlying: '沪深300指数收益互换', code: '000300.SH', customer: '景行私募基金', orderNo: 'HT202609220002', standard: '非标', status: 'orderProcessed', account: 'TRS_T0 - 自营一号', direction: '卖出', attribute: '平仓', price: '3,962.18', quantity: '80 万', amount: '8,000,000.00 CNY', submittedAt: '2026-09-22 09:41:06', remark: '与原合约同日结算。', customerCode: 'CUS-001138', assets: '92,800,000.00 CNY', available: '18,420,000.00 CNY' },
  { id: 'trs-003', underlying: '中证新能源指数收益互换', code: '930997.CSI', customer: '明德投资', orderNo: 'HT202609220003', standard: '标准', status: 'amendCompleted', amendedPrice: 2210, account: 'TRS_T1 - 自营二号', direction: '买入', attribute: '开仓', price: '2,185.30', quantity: '50 万', amount: '5,000,000.00 CNY', submittedAt: '2026-09-22 09:48:24', processedAt: '2026-09-22 09:48:25', remark: '系统已自动完成客户改单。', customerCode: 'CUS-001516', assets: '76,230,000.00 CNY', available: '21,630,000.00 CNY', request: '客户申请将委托价格调整为 2,210.00，系统已自动完成。' },
  { id: 'trs-004', underlying: '中证红利低波指数收益互换', code: 'H30269.CSI', customer: '安和基金', orderNo: 'HT202609220004', standard: '非标', status: 'cancelled', account: 'TRS_T1 - 自营二号', direction: '卖出', attribute: '平仓', price: '9,672.40', quantity: '30 万', amount: '3,000,000.00 CNY', submittedAt: '2026-09-22 09:56:40', processedAt: '2026-09-22 09:56:41', remark: '系统已自动完成客户撤单。', customerCode: 'CUS-001882', assets: '55,800,000.00 CNY', available: '12,410,000.00 CNY', request: '客户申请撤销当前委托，系统已自动完成。' },
  { id: 'trs-006', underlying: '中证银行指数收益互换', code: '399986.SZ', customer: '嘉禾资产', orderNo: 'HT202609220005', standard: '标准', status: 'orderPending', account: 'TRS_T0 - 自营一号', direction: '买入', attribute: '开仓', price: '6,104.72', quantity: '100 万', amount: '12,000,000.00 CNY', submittedAt: '2026-09-22 10:06:18', remark: '优先使用现券对冲风险敞口。', customerCode: 'CUS-002084', assets: '142,680,000.00 CNY', available: '38,990,000.00 CNY' },
  { id: 'trs-007', underlying: '国证2000指数收益互换', code: '399303.SZ', customer: '恒睿资本', orderNo: 'HT202609220006', standard: '非标', status: 'orderProcessed', account: 'TRS_T2 - 自营三号', direction: '卖出', attribute: '平仓', price: '7,326.15', quantity: '45 万', amount: '4,500,000.00 CNY', submittedAt: '2026-09-22 10:12:36', remark: '与客户确认净额结算日期。', customerCode: 'CUS-002249', assets: '63,440,000.00 CNY', available: '15,720,000.00 CNY' },
  { id: 'trs-008', underlying: '中证消费50指数收益互换', code: '931139.CSI', customer: '博远基金', orderNo: 'HT202609220007', standard: '标准', status: 'dealAllocationPending', initialCustomerDealQuantity: 350000, account: 'TRS_T1 - 自营二号', direction: '买入', attribute: '开仓', price: '4,851.63', quantity: '70 万', amount: '7,000,000.00 CNY', submittedAt: '2026-09-22 10:18:04', remark: '上手方已成交，等待成交分配。', customerCode: 'CUS-002376', assets: '108,920,000.00 CNY', available: '27,480,000.00 CNY' },
  { id: 'trs-009', underlying: '中债国开债收益率曲线', code: 'CGBY.CNI', customer: '合瑞投资', orderNo: 'HT202609220008', standard: '非标', status: 'amendCompleted', traderOrderPlaced: true, amendedQuantityValue: 90, account: 'TRS_T2 - 自营三号', direction: '卖出', attribute: '平仓', price: '2.38', quantity: '100 万', amount: '20,000,000.00 CNY', submittedAt: '2026-09-22 10:25:43', processedAt: '2026-09-22 10:25:44', remark: '交易员已下单，系统已自动完成客户改单。', customerCode: 'CUS-002451', assets: '225,600,000.00 CNY', available: '86,210,000.00 CNY', request: '客户申请将订单数量调整为 90 万，系统已自动完成。' },
  { id: 'trs-016', underlying: '国证2000指数收益互换', code: '399303.SZ', customer: '启明资产', orderNo: 'HT202609220015', standard: '标准', status: 'amendFailed', riskTag: 'rejected', amendedQuantityValue: 90, account: 'TRS_T1 - 自营二号', direction: '买入', attribute: '开仓', price: '6,326.15', quantity: '60 万', amount: '6,000,000.00 CNY', submittedAt: '2026-09-22 10:50:42', processedAt: '2026-09-22 10:50:43', remark: '客户申请扩大订单数量，风控校验未通过，改单失败。', customerCode: 'CUS-003461', assets: '102,360,000.00 CNY', available: '29,640,000.00 CNY', request: '风控校验未通过，客户申请将订单数量增加至 90 万，改单自动失败并转入已办。' },
  { id: 'trs-015', underlying: '中证全指证券公司指数', code: '399975.SZ', customer: '远成资产', orderNo: 'HT202609220014', standard: '标准', status: 'approvalPending', approvalResumeStatus: 'orderPending', account: 'TRS_T0 - 自营一号', direction: '买入', attribute: '开仓', price: '1,126.48', quantity: '40 万', amount: '4,000,000.00 CNY', submittedAt: '2026-09-22 10:44:36', remark: '交易员提交大额委托审批。', customerCode: 'CUS-003284', assets: '96,500,000.00 CNY', available: '31,200,000.00 CNY', approval: { chain: '交易员 → 风控负责人 → 交易主管', remark: '单笔委托金额超过审批阈值，等待风控复核。', attachments: ['风险评估说明.pdf'], submittedAt: '2026-09-22 10:45:10' } },
  { id: 'trs-005', underlying: '中证1000指数收益互换', code: '000852.SH', customer: '远航资产', orderNo: 'HT202609210028', standard: '标准', status: 'feedbackCompleted', account: 'TRS_T0 - 自营一号', direction: '买入', attribute: '开仓', price: '6,312.70', quantity: '60 万', amount: '6,000,000.00 CNY', submittedAt: '2026-09-21 15:14:28', remark: '已完成客户成交反馈。', customerCode: 'CUS-000946', assets: '188,400,000.00 CNY', available: '62,150,000.00 CNY' },
  { id: 'trs-010', underlying: '沪深300指数收益互换', code: '000300.SH', customer: '瑞川资产', orderNo: 'HT202609210027', standard: '标准', status: 'cancelled', account: 'TRS_T1 - 自营二号', direction: '卖出', attribute: '平仓', price: '3,948.26', quantity: '90 万', amount: '9,000,000.00 CNY', submittedAt: '2026-09-21 14:48:35', remark: '委托已撤销。', customerCode: 'CUS-001697', assets: '116,200,000.00 CNY', available: '34,580,000.00 CNY' },
  { id: 'trs-011', underlying: '中证红利低波指数收益互换', code: 'H30269.CSI', customer: '铭泰基金', orderNo: 'HT202609210026', standard: '非标', status: 'rejected', account: 'TRS_T0 - 自营一号', direction: '买入', attribute: '开仓', price: '9,588.40', quantity: '35 万', amount: '3,500,000.00 CNY', submittedAt: '2026-09-21 14:22:17', remark: '上手方拒绝该笔委托。', customerCode: 'CUS-001845', assets: '89,670,000.00 CNY', available: '24,960,000.00 CNY' },
  { id: 'trs-012', underlying: '中证新能源指数收益互换', code: '930997.CSI', customer: '鸿远私募', orderNo: 'HT202609210025', standard: '标准', status: 'partialCancelled', account: 'TRS_T2 - 自营三号', direction: '卖出', attribute: '平仓', price: '2,201.08', quantity: '65 万', amount: '6,500,000.00 CNY', submittedAt: '2026-09-21 13:56:40', remark: '部分成交后撤销剩余数量。', customerCode: 'CUS-002011', assets: '134,780,000.00 CNY', available: '40,130,000.00 CNY' },
  { id: 'trs-013', underlying: '中证全指医药指数收益互换', code: '932154.CSI', customer: '同益资产', orderNo: 'HT202609210024', standard: '非标', status: 'feedbackCompleted', account: 'TRS_T1 - 自营二号', direction: '买入', attribute: '开仓', price: '7,842.19', quantity: '28 万', amount: '2,800,000.00 CNY', submittedAt: '2026-09-21 13:18:55', remark: '已同步客户最终成交价格。', customerCode: 'CUS-002196', assets: '72,360,000.00 CNY', available: '19,840,000.00 CNY' },
  { id: 'trs-binding-demo-1', bindingSample: true, underlying: '平安银行', code: '000001.SZ', customer: 'Kevin_292933', customerCode: 'CUS-001024', account: 'TRS_T0 - 自营一号', orderNo: 'HT202609220021', standard: '标准', status: 'dealAllocationPending', direction: '买入', attribute: '开仓', price: '11.78', quantity: '120,000 股', amount: '1,413,600.00 CNY', submittedAt: '2026-09-22 10:20:12', assets: '128,560,000.00 CNY', available: '46,250,000.00 CNY' },
  { id: 'trs-binding-demo-2', bindingSample: true, underlying: '宁德时代', code: '300750.SZ', customer: 'Lucas_857340', customerCode: 'CUS-002451', account: 'TRS_T2 - 自营三号', orderNo: 'HT202609220022', standard: '标准', status: 'dealAllocationPending', direction: '卖出', attribute: '平仓', price: '186.32', quantity: '45,000 股', initialCustomerDealQuantity: 20000, amount: '8,384,400.00 CNY', submittedAt: '2026-09-22 10:22:16', assets: '225,600,000.00 CNY', available: '86,210,000.00 CNY' },
  { id: 'trs-binding-demo-3', bindingSample: true, underlying: '比亚迪', code: '002594.SZ', customer: 'Ava_774209', customerCode: 'CUS-002084', account: 'TRS_T0 - 自营一号', orderNo: 'HT202609220023', standard: '标准', status: 'dealAllocationPending', direction: '买入', attribute: '开仓', price: '245.80', quantity: '32,000 股', initialCustomerDealQuantity: 8000, amount: '7,865,600.00 CNY', submittedAt: '2026-09-22 10:24:28', assets: '142,680,000.00 CNY', available: '38,990,000.00 CNY' },
  { id: 'trs-binding-done-1', bindingSample: true, underlying: '招商银行', code: '600036.SH', customer: 'Kevin_292933', customerCode: 'CUS-001024', account: 'TRS_T0 - 自营一号', orderNo: 'HT202609220024', standard: '标准', status: 'feedbackCompleted', direction: '买入', attribute: '开仓', price: '38.85', quantity: '50,000 股', amount: '1,942,500.00 CNY', submittedAt: '2026-09-22 10:28:16', processedAt: '2026-09-22 10:31:25', assets: '128,560,000.00 CNY', available: '46,250,000.00 CNY' },
  { id: 'trs-binding-done-2', bindingSample: true, underlying: '贵州茅台', code: '600519.SH', customer: 'Emma_420918', customerCode: 'CUS-002376', account: 'TRS_T1 - 自营二号', orderNo: 'HT202609220025', standard: '标准', status: 'feedbackCompleted', direction: '卖出', attribute: '平仓', price: '1456.00', quantity: '3,000 股', amount: '4,368,000.00 CNY', submittedAt: '2026-09-22 10:33:32', processedAt: '2026-09-22 10:37:08', assets: '108,920,000.00 CNY', available: '27,480,000.00 CNY' },
  { id: 'trs-binding-done-3', bindingSample: true, underlying: '长江电力', code: '600900.SH', customer: 'Lucas_857340', customerCode: 'CUS-002451', account: 'TRS_T2 - 自营三号', orderNo: 'HT202609220026', standard: '标准', status: 'feedbackCompleted', direction: '买入', attribute: '开仓', price: '28.34', quantity: '70,000 股', amount: '1,983,800.00 CNY', submittedAt: '2026-09-22 10:37:15', processedAt: '2026-09-22 10:42:10', assets: '225,600,000.00 CNY', available: '86,210,000.00 CNY' },
].map((order, index) => {
  const normalizedOrder = order.bindingSample ? order : {
    ...order,
    customer: customerNames[index],
    ...(order.id === 'trs-004' ? {} : heldUnderlyings[index % heldUnderlyings.length]),
  }
  const dealRecords = createInitialCustomerDealRecords(normalizedOrder)
  const deal = createDealInfo(normalizedOrder)
  const customerQuantity = dealRecords.reduce((total, record) => total + record.quantity, 0)
  const customerAmount = dealRecords.reduce((total, record) => total + record.price * record.quantity, 0)
  return {
    ...normalizedOrder,
    hasDemoCustomerPosition: dealRecords.length > 0,
    traderOrder: {
      standard: normalizedOrder.standard,
      underlying: normalizedOrder.underlying,
      direction: normalizedOrder.direction,
      attribute: normalizedOrder.attribute,
      price: normalizedOrder.price,
      quantity: normalizedOrder.quantity,
      amount: normalizedOrder.amount,
      submittedAt: normalizedOrder.processedAt || '2026-09-22 10:20:08',
    },
    systemOrders: createInitialSystemOrders(normalizedOrder),
    dealRecords,
    deal: dealRecords.length ? withCalculatedPrincipals({ ...deal, dealNo: dealRecords[0].dealNo, customerPrice: Number((customerAmount / customerQuantity).toFixed(4)), customerQuantity: `${customerQuantity.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 股`, pendingAllocatedPrincipal: '0.00 CNY' }) : deal,
    history: normalizedOrder.history || [{ label: '客户下单', at: normalizedOrder.submittedAt, detail: '客户订单已提交。' }],
  }
})

// 交易员中心首次挂载时即准备角标所需的异常订单。
if (!demoHtExceptionOrders.value.length) {
  demoHtExceptionOrders.value = ['trs-008', 'trs-001'].map((sourceId, index) => {
    const source = demoHtOrders.value.find(order => order.id === sourceId)
    const originStatus = index === 0 ? 'dealAllocationPending' : 'orderProcessed'
    const order = {
      ...source,
      id: `trs-exception-demo-${index + 1}`,
      orderNo: `HT2026092200${17 + index}`,
      status: originStatus,
      history: [...source.history.slice(0, 1)],
      dealRecords: [],
    }
    order.systemOrders = index === 0 ? createExceptionDemoFills(order) : splitExceptionSample(order, 4)
    order.deal = createDealInfo(order)
    order.remark = index === 0 ? '上手方已成交，等待成交分配。' : '成交已取消，待核对。'
    moveToCloseException(order)
    order.exceptionDeals = createExceptionDemoDeals(order)
    return order
  })
}

if (props.exceptionsOnly || props.bindingOnly) {
  const existing = new Set(demoHtExceptionOrders.value.map(order => order.orderNo))
  for (const [pending, count] of [[true, 14], [false, 48]]) {
    const date = pending ? '2026-09-22' : '2026-09-21'
    for (let seq = 0; seq < count; seq++) {
      const orderNo = 'HT' + date.replaceAll('-', '') + (1100 + seq)
      if (!existing.has(orderNo)) demoHtExceptionOrders.value.push(createExceptionSample({ pending, seq, date, orderNo }))
    }
  }
}

// 只拆分演示指令，按整手分配已成交与剩余数量，每笔有成交的委托至少分到六手。
function splitExceptionSample(order, count, shares = 0, price) {
  const [base] = createInitialSystemOrders(order)
  const filledCount = Math.min(count, Math.floor(shares / 600))
  const split = (total, parts, i) =>
    (Math.floor((i + 1) * total / parts / 100) - Math.floor(i * total / parts / 100)) * 100
  return Array.from({ length: count }, (_, i) => {
    const filledQuantity = i < filledCount ? split(shares, filledCount, i) : 0
    return {
      ...base, id: order.id + '-system-' + (i + 1),
      quantity: filledQuantity + split(base.quantity - shares, count, i),
      filledQuantity, filledPrice: filledQuantity ? price : null,
      orderStatus: filledQuantity ? '已成交' : base.orderStatus,
    }
  })
}

// 只在初始化样例时拆分回报，切换页面和保存修改时保留原始明细。
function createExceptionDemoDeals(order) {
  let index = 0
  return exceptionInstruction(order).entrustments.flatMap(line => {
    const lots = (line.filledQuantity || line.quantity) / 100
    const count = Math.min(lots, 6 + (line.index - 1) % 3)
    const filledPrice = line.filledPrice ?? line.price
    return Array.from({ length: count }, (_, i) => {
      const filledQuantity = (Math.floor((i + 1) * lots / count) - Math.floor(i * lots / count)) * 100
      index++
      return {
        ...line, index, filledPrice, filledQuantity, filledAmount: Number((filledQuantity * filledPrice).toFixed(2)),
        status: line.filledQuantity ? '已成交' : '成交取消',
        tradeNo: 'CJ' + order.orderNo.slice(-8) + '-' + String(index).padStart(2, '0'),
        filledTime: order.submittedAt.slice(0, 16) + ':' + String(12 + index),
      }
    })
  })
}

function createExceptionSample({ pending, seq, date, orderNo }) {
  const { customer, customerCode, account } = demoHtOrders.value[seq % customerNames.length]
  const instrument = heldUnderlyings[(seq + (pending ? 1 : 0)) % heldUnderlyings.length]
  const buy = (seq + Math.floor(seq / heldUnderlyings.length)) % 2 === 0
  const quantity = (seq + 3) * 1000
  const minute = String(10 + seq).padStart(2, '0')
  const order = {
    ...instrument, customer, customerCode, account, standard: '标准', tradeType: '新单',
    id: 'trs-exception-sample-' + orderNo, orderNo,
    direction: buy ? '买入' : '卖出', attribute: buy ? '开仓' : '平仓',
    quantity: formatCompletedDealQuantity(quantity), quantityValue: quantity, amount: formatPrincipal(instrument.price, quantity),
    submittedAt: date + ' 14:' + minute + ':00', status: 'orderProcessed', dealRecords: [],
  }
  order.deal = createDealInfo(order)
  const ratio = pending ? [0.4, 1, 0, 0.7, 0.5, 0.8][seq % 6] : [1, 0.6, 0, 0.8, 1][seq % 5]
  const shares = Math.round(quantity * ratio)
  const price = Number((toNumeric(order.price) + (buy ? -0.01 : 0.01)).toFixed(2))
  const dealNo = 'CJ' + order.orderNo.slice(-8)
  order.systemOrders = splitExceptionSample(order, 3 + seq % 4, shares, price)
  const [line] = order.systemOrders
  order.exceptionDeals = createExceptionDemoDeals(order)
  if (pending) {
    order.remark = shares ? '成交回报待核对。' : '待确认上手方成交。'
    moveToCloseException(order)
    return order
  }

  const result = shares === 0 ? '撤单' : shares === quantity ? '全成' : '部撤'
  const value = (p, q) => p.toFixed(2) + ' × ' + formatCompletedDealQuantity(q)
  const [type, detail] = [
    ['修改成交', value(line.price, shares) + ' → ' + value(price, shares)],
    ['修改成交', value(price, quantity) + ' → ' + value(price, shares)],
    ['取消成交', value(line.price, quantity) + '，已成交 → 成交取消'],
    ['新增成交', value(price, shares)],
    ['修改成交', value(line.price, quantity / 2) + ' → ' + value(price, shares)],
  ][seq % 5]
  order.status = 'exceptionClosed'
  order.processedAt = date + ' 16:' + minute + ':45'
  order.exceptionOutcome = result
  order.remark = type + '后转正常，' + result
  order.exceptionChanges = [
    { operator: '交易员', time: order.processedAt, type: '转正常', content: '处理结果为' + result + '，有效成交 ' + formatCompletedDealQuantity(shares) },
    { operator: '交易员', time: date + ' 16:' + minute + ':12', type, content: '成交 ' + dealNo + '，' + detail },
  ]
  applyCustomerDealRecords(order, order.exceptionDeals.filter(deal => deal.status === '已成交').map(deal => ({
    customerCode, dealNo: deal.tradeNo, price: deal.filledPrice, quantity: deal.filledQuantity, systemOrderId: deal.systemOrderId,
  })))
  return order
}

function createExceptionDemoFills(order) {
  const fills = [
    { counterparty: '中金公司', quantity: 300_000, discount: 0.05 },
    { counterparty: '中信证券', quantity: 250_000, discount: 0.03 },
    { counterparty: '国泰君安', quantity: 150_000, discount: 0 },
  ]
  const totalQuantity = fills.reduce((total, fill) => total + fill.quantity, 0)
  order.quantity = `${totalQuantity / 10_000} 万`
  order.quantityValue = totalQuantity
  order.amount = formatPrincipal(order.price, totalQuantity)
  const [systemOrder] = createInitialSystemOrders(order)
  return fills.map(({ counterparty, quantity, discount }, index) => {
    const price = Number((systemOrder.price - discount).toFixed(2))
    return {
      ...systemOrder,
      tradeNo: 'CJ' + order.orderNo.slice(-8) + '-' + (index + 1),
      id: `${order.id}-system-${index + 1}`,
      counterparty,
      price,
      quantity,
      deal: {
        nominalPrincipal: formatPrincipal(price, quantity),
        counterpartyQuantity: formatCompletedDealQuantity(quantity),
      },
    }
  })
}

const statusLabel = { orderPending: '下单待处理', orderProcessed: '上手方待反馈', cancelAllocationPending: '撤单待分配', dealAllocationPending: '成交待分配', exceptionPending: '异常待处理' }
const doneStatusLabel = { approvalPending: '审批中', amendCompleted: '改单完成', amendFailed: '改单失败', feedbackCompleted: '已成交', transactionCancelled: '取消交易', exceptionClosed: '异常已办', cancelled: '已撤单', rejected: '已拒绝', partialCancelled: '部成撤单' }
const todoStatusValues = Object.keys(statusLabel)
const doneStatusValues = Object.keys(doneStatusLabel)
const isDoneAlternative = computed(() => activeView.value === 'doneAlternative')
const visibleDoneStatuses = computed(() => {
  if (props.bindingOnly) return { feedbackCompleted: doneStatusLabel.feedbackCompleted, transactionCancelled: doneStatusLabel.transactionCancelled }
  return props.exceptionsOnly ? { exceptionClosed: doneStatusLabel.exceptionClosed } : doneStatusLabel
})
const worklistStatusLabel = computed(() => {
  if (isDoneAlternative.value) return visibleDoneStatuses.value
  return props.exceptionsOnly ? { exceptionPending: statusLabel.exceptionPending } : statusLabel
})
const worklistStatusValues = computed(() => Object.keys(worklistStatusLabel.value))
const allStatusesSelected = computed(() => statusFilter.value.length === worklistStatusValues.value.length)
const statusSelectionIndeterminate = computed(() => statusFilter.value.length > 0 && !allStatusesSelected.value)
function toggleAllStatuses() {
  statusFilter.value = allStatusesSelected.value ? [] : [...worklistStatusValues.value]
}
const allOrders = computed(() => [
  ...demoHtOrders.value.filter(order => props.bindingOnly || !order.bindingSample),
  ...claimedHtOrders.value,
  ...(props.bindingOnly ? [...instructionBindingOrders.value, ...releasedBindingOrders.value] : []),
  ...(props.exceptionsOnly ? demoHtExceptionOrders.value : []),
])
function bindingAccountId(account) { return String(account || '').split(' ')[0].replace(/^TRS_/, 'TZS_') }
function bindingFillQuantity(line) { return Number(line.filledQuantity ?? line.quantity) || 0 }
function bindingTotal(order) {
  return filledSystemOrders(order).reduce((total, line) => total + bindingFillQuantity(line), 0)
}
function bindingAllocated(order) {
  return (order?.dealRecords || []).reduce((total, deal) => total + (Number(deal.quantity) || 0), 0)
}
function bindingComplete(order) {
  const total = bindingTotal(order)
  return total > 0 && total - bindingAllocated(order) <= 1e-8
}
const bindingOrders = computed(() => allOrders.value.filter(order =>
  ['dealAllocationPending', 'feedbackCompleted'].includes(order.status)
  && (order.isInstructionBinding || bindingTotal(order) > 0)))
const todoOrders = computed(() => props.bindingOnly
  ? bindingOrders.value.filter(order => !bindingComplete(order))
  : allOrders.value.filter(order => props.exceptionsOnly ? order.status === 'exceptionPending' : todoStatusValues.includes(order.status)))
if (props.bindingOnly) {
  watch(() => todoOrders.value.length, count => emit('binding-pending-count', count), { immediate: true })
}
const doneOrders = computed(() => props.bindingOnly
  ? allOrders.value.filter(order => order.status === 'transactionCancelled' || (bindingOrders.value.includes(order) && bindingComplete(order)))
  : allOrders.value.filter(order => props.exceptionsOnly ? order.status === 'exceptionClosed' : doneStatusValues.includes(order.status)))
function worklistStatus(order) {
  if (order.status === 'transactionCancelled') return order.status
  return props.bindingOnly ? (bindingComplete(order) ? 'feedbackCompleted' : 'dealAllocationPending') : order.status
}
function filledSystemOrders(order) {
  return (order?.systemOrders || []).filter(line => line.orderStatus === '已成交')
}
function hasCompletedCounterpartyOrder(order) { return filledSystemOrders(order).length > 0 }
function promoteCloseExceptions() {
  const now = new Date()
  const tradingDate = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
  const tradingHour = Number(now.toLocaleTimeString('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Shanghai' }))
  if (tradingHour < 16) return
  allOrders.value.forEach(order => {
    if (order.isInstructionBinding) return
    if (!['orderPending', 'dealAllocationPending'].includes(order.status) || !String(order.submittedAt || '').startsWith(tradingDate)) return
    moveToCloseException(order)
  })
}
function moveToCloseException(order) {
  order.exceptionOriginStatus = order.status
  order.status = 'exceptionPending'
  order.exceptionHasCounterpartyFill = hasCompletedCounterpartyOrder(order)
  order.remark = `${order.remark} 收盘后仍未完成处理，已转为异常待处理。`
  appendHistory(order, '收盘异常', order.exceptionHasCounterpartyFill ? '收盘前成交尚未分配，等待交易员处理。' : '收盘前未完成下单，等待交易员确认未成交。')
}
let closeExceptionTimer
onMounted(() => {
  promoteCloseExceptions()
  closeExceptionTimer = window.setInterval(promoteCloseExceptions, 60_000)
})
onBeforeUnmount(() => window.clearInterval(closeExceptionTimer))
const filteredDoneOrders = computed(() => doneOrders.value.filter(order => {
  const matches = (value, query) => !query || String(value ?? '').toLowerCase().includes(query.trim().toLowerCase())
  return matches(order.customer, appliedDoneFilters.value.customer)
    && matches(order.customerCode, appliedDoneFilters.value.customerCode)
    && matches(order.orderNo, appliedDoneFilters.value.orderNo)
    && matches(`${order.underlying ?? ''} ${order.code ?? ''}`, appliedDoneFilters.value.underlying)
    && (!appliedDoneFilters.value.status || worklistStatus(order) === appliedDoneFilters.value.status)
}))
const doneSort = ref({ key: null, direction: null })
function toggleDoneSort(key) {
  const previous = doneSort.value
  const direction = previous.key !== key || !previous.direction ? 'ascending'
    : previous.direction === 'ascending' ? 'descending' : null
  doneSort.value = { key, direction }
  donePage.value = 1
}
const sortedDoneOrders = computed(() => {
  const { key, direction } = doneSort.value
  if (!props.bindingOnly || !direction) return filteredDoneOrders.value
  const field = key === 'filledPrice' ? 'price' : 'quantity'
  const multiplier = direction === 'ascending' ? 1 : -1
  return [...filteredDoneOrders.value].sort((a, b) => {
    const left = completedCustomerDeal(a)?.[field]
    const right = completedCustomerDeal(b)?.[field]
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    return (left - right) * multiplier
  })
})
const pagedDoneOrders = computed(() => sortedDoneOrders.value.slice((donePage.value - 1) * donePageSize, donePage.value * donePageSize))
watch(filteredDoneOrders, orders => {
  if ((donePage.value - 1) * donePageSize >= orders.length && donePage.value > 1) donePage.value = 1
})
const filteredOrders = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return (activeView.value === 'todo' ? todoOrders.value : doneOrders.value).filter(order => {
    const matchesKeyword = !query || [order.underlying, order.code, order.customer, order.orderNo].some(value => String(value || '').toLowerCase().includes(query))
    return matchesKeyword && (!statusFilter.value.length || statusFilter.value.includes(worklistStatus(order)))
  })
})
const activeOrder = computed(() => filteredOrders.value.find(order => order.id === selectedOrderId.value)
  || filteredOrders.value[0]
  || (props.exceptionsOnly || props.bindingOnly ? null : allOrders.value.find(order => order.id === selectedOrderId.value) || allOrders.value[0]))
const emptyOrderListText = computed(() => activeView.value === 'todo' ? '未找到匹配的待办订单' : '未找到匹配的已办订单')
function appendPlacedSystemOrder(payload) {
  if (!payload?.sourceOrderId || !payload.order) return
  const order = allOrders.value.find(item => item.id === payload.sourceOrderId)
  if (!order || !todoStatusValues.includes(order.status) || order.systemOrders?.length) return
  const placedOrder = payload.order
  order.systemOrders = [{
    id: placedOrder.id,
    counterparty: placedOrder.counterparty || null,
    executionChannel: executionChannelFor(placedOrder),
    account: placedOrder.account,
    orderType: placedOrder.type,
    price: placedOrder.price,
    quantity: placedOrder.quantity,
    inputAmount: placedOrder.inputAmount,
    orderValueMode: placedOrder.inputAmount === null ? 'quantity' : 'amount',
    side: placedOrder.side,
    strategy: placedOrder.algorithm,
    orderStatus: '委托中',
  }]
  order.traderOrderPlaced = true
  order.status = 'orderProcessed'
  order.deal = createDealInfo(order)
  order.remark = `${order.remark} 已新增 1 笔上手方订单。`
  appendHistory(order, '交易员下单', '已通过快速下单新增上手方订单，等待上手方反馈。')
}
watch(placedTrsOrders, orders => orders.forEach(appendPlacedSystemOrder), { deep: true, immediate: true, flush: 'sync' })
const bindingTargets = reactive({})
const customersByBindingAccount = computed(() => {
  const grouped = new Map()
  for (const order of [...demoHtOrders.value, ...claimedHtOrders.value, ...instructionBindingOrders.value]) {
    const customer = order.bindingSourceCustomer || order
    const account = bindingAccountId(customer.account)
    if (!account || !customer.customerCode || !customer.customer || customer.customer === '--') continue
    if (!grouped.has(account)) grouped.set(account, new Map())
    const customers = grouped.get(account)
    if (!customers.has(customer.customerCode)) customers.set(customer.customerCode, customer)
  }
  return grouped
})
const bindingAccountOptions = computed(() => {
  const sourceAccount = bindingAccountId(activeOrder.value?.account)
  return accounts.filter(account => account.id === sourceAccount || customersByBindingAccount.value.has(account.id))
})
function bindingCustomerFor(order) {
  const target = bindingTargets[order?.id]
  if (!target) return order
  const account = accounts.find(item => item.id === target.accountId)
  const customer = customersByBindingAccount.value.get(target.accountId)?.get(target.customerCode)
  return {
    customer: customer?.customer, customerCode: customer?.customerCode, customerFramework: customer?.customerFramework,
    account: account ? `${account.id} - ${account.name}` : target.accountId, assets: customer?.assets, available: customer?.available,
  }
}
const customerSummary = computed(() => props.bindingOnly ? bindingCustomerFor(activeOrder.value) : activeOrder.value)
const selectedBindingAccount = computed(() => {
  const order = activeOrder.value
  const hasCustomer = order?.customerCode && order.customer && order.customer !== '--'
  return bindingTargets[order?.id]?.accountId || (hasCustomer ? bindingAccountId(order.account) : '')
})
function chooseBindingAccount(accountId) {
  const order = activeOrder.value
  const customers = customersByBindingAccount.value.get(accountId)
  const customerCode = customers?.has(order.customerCode) ? order.customerCode : customers?.keys().next().value || ''
  if (accountId === bindingAccountId(order.account) && customerCode === order.customerCode) delete bindingTargets[order.id]
  else bindingTargets[order.id] = { accountId, customerCode }
  customerDealError.value = ''
}

const isApprovalPending = computed(() => activeOrder.value?.status === 'approvalPending')
const isCancelAllocationPending = computed(() => activeOrder.value?.status === 'cancelAllocationPending')
const isDealAllocationPending = computed(() => activeOrder.value?.status === 'dealAllocationPending')
const isExceptionPending = computed(() => activeOrder.value?.status === 'exceptionPending')
const isOrderPlaced = computed(() => activeOrder.value?.status === 'orderProcessed')
const filledAllocationRows = computed(() => filledSystemOrders(activeOrder.value))
const canUpdateCustomerDeal = computed(() => filledAllocationRows.value.length > 0 && (!props.bindingOnly || activeView.value === 'todo'))
const originalBindingQuantity = computed(() => bindingTotal(activeOrder.value))
const allocatedBindingQuantity = computed(() => bindingAllocated(activeOrder.value))
const bindingProgress = computed(() => originalBindingQuantity.value
  ? Math.min(100, Number((100 * allocatedBindingQuantity.value / originalBindingQuantity.value).toFixed(1)))
  : 0)
const showAllocationProgress = computed(() => props.exceptionsOnly && isExceptionPending.value && filledAllocationRows.value.length > 1)
const allocatedRowCount = computed(() => filledAllocationRows.value.filter(row => hasAllocatedDeal(activeOrder.value, row)).length)
const displayedDeal = computed(() => props.bindingOnly && !activeOrder.value?.dealRecords?.length
  ? null
  : completedCustomerDeal(activeOrder.value))
const displayedDealNo = computed(() => activeOrder.value?.dealRecords?.map(record => String(record.dealNo || '').trim()).filter(Boolean).join('、') || activeOrder.value?.deal?.dealNo || '--')
const displayedDealPrice = computed(() => displayedDeal.value ? displayedDeal.value.price.toFixed(2) : '--')
const displayedDealQuantity = computed(() => displayedDeal.value ? formatCompletedDealQuantity(displayedDeal.value.quantity) : '--')
const rejectionDialogTitle = computed(() => '拒绝订单')
const rejectionDialogHint = computed(() => '拒单后该订单将转入已办记录，请确认拒绝原因。')
const rejectionConfirmLabel = computed(() => '确认拒单')
const progressSteps = computed(() => {
  const order = activeOrder.value
  if (!order) return []
  const hasCustomerAmendment = ['amendCompleted', 'amendFailed'].includes(order.status) || order.hasCustomerAmendment
  const amendmentAfterTraderOrder = hasCustomerAmendment && Boolean(order.traderOrderPlaced || order.amendmentAfterTraderOrder || order.systemOrders?.length)
  const steps = [
    { id: 'customer-order', label: '客户已下单', stage: 1 },
    ...(hasCustomerAmendment && !amendmentAfterTraderOrder ? [{ id: 'customer-amend', label: '客户改单', stage: 2 }] : []),
    ...(hasCustomerAmendment && amendmentAfterTraderOrder ? [{ id: 'customer-amend', label: '客户改单', stage: 2 }] : []),
    { id: 'counterparty-pending', label: '上手方待反馈', stage: 4 },
    { id: 'deal-allocation', label: '成交待分配', stage: 5 },
    ...(['exceptionPending', 'exceptionClosed'].includes(order.status) ? [{ id: 'exception', label: order.status === 'exceptionClosed' ? '异常已办' : '异常待处理', stage: 6 }] : []),
    { id: 'completed', label: '客户成交', stage: 7 },
  ]
  const currentStepId = ['exceptionPending', 'exceptionClosed'].includes(order.status) ? 'exception'
    : order.status === 'feedbackCompleted' ? 'completed'
    : order.status === 'dealAllocationPending' ? 'deal-allocation'
      : order.status === 'orderProcessed' ? 'counterparty-pending'
        : ['cancelAllocationPending', 'cancelled', 'partialCancelled'].includes(order.status) ? 'counterparty-pending'
          : ['amendCompleted', 'amendFailed'].includes(order.status) ? 'customer-amend'
            : 'customer-order'
  const currentIndex = steps.findIndex(step => step.id === currentStepId)
  return steps.map((step, index) => ({ ...step, complete: index <= currentIndex }))
})
function selectOrder(id) { selectedOrderId.value = id }
function switchWorklistView(view) {
  activeView.value = view
  keyword.value = ''
  statusFilter.value = []
  splitVisible.value = false
  closeCustomerDealEditor()
}
function searchOrders() {
  const firstMatch = filteredOrders.value[0]
  if (firstMatch) selectedOrderId.value = firstMatch.id
}
function currencyValue(value) { return String(value ?? '').replace(/\s*CNY$/, '') }
const isAmountOrder = computed(() => activeOrder.value?.orderValueMode === 'amount')
const isNonstandardOrder = computed(() => activeOrder.value?.standard === '非标')
const selectableSplitCounterparties = splitCounterparties.filter(item => item.value !== 'offline')
const splitValueLabel = computed(() => isAmountOrder.value ? '金额' : '数量')
const splitInputLabel = computed(() => isAmountOrder.value ? '订单金额' : '订单数量')
const originalTradeColumns = computed(() => [
  ['counterparty', '上手方', 100],
  ['strategy', '算法', 68],
  ['channel', '执行通道', 112],
  ['account', '下单账户', 156],
  ['attribute', '订单属性', 80],
  ['price', '订单价格', 90],
  ['quantity', splitInputLabel.value, 104],
  ['filledAmount', '成交金额', 144],
  ['filledQuantity', '成交数量', 100],
  ['side', '方向', 60],
  ['status', '订单状态', 88],
])
const originalTradeRows = computed(() => filledAllocationRows.value.map(line => {
  const channel = executionChannelFor(line)
  const nominalPrincipal = line.deal?.nominalPrincipal
  const amountOrder = line.orderValueMode === 'amount'
  return {
    counterparty: line.counterparty || (channel === 'offline' ? '线下单' : '--'),
    strategy: line.strategy,
    channel: executionChannelLabels[channel],
    account: line.account,
    attribute: line.orderType === 'market' ? '市价单' : '限价单',
    price: line.orderType === 'market' ? null : Number(line.price || 0),
    quantity: Number((amountOrder ? line.inputAmount : line.quantity) || 0),
    amountOrder,
    filledAmount: nominalPrincipal ? Number(currencyValue(nominalPrincipal).replaceAll(',', '')) : null,
    nominalPrincipal,
    filledQuantity: bindingFillQuantity(line),
    side: line.side === 'sell' ? 'sell' : 'buy',
    status: line.orderStatus,
  }
}))
function showOriginalTradeField(row, key) {
  if (key === 'side') return row.side === 'sell' ? '卖出' : '买入'
  if (key === 'price') return row.price == null ? '--' : row.price.toFixed(2)
  if (key === 'filledAmount') return row.nominalPrincipal || '--'
  if (key === 'filledQuantity') return formatSplitValue(row.filledQuantity, false)
  return row[key] || '--'
}
function formatOriginalTradeQuantity(row) {
  return formatSplitValue(row.quantity, row.amountOrder)
}
function toNumeric(value) { return Number(String(value ?? '').replace(/[^\d.-]/g, '')) || 0 }
function originalOrderValue(order = activeOrder.value) {
  return order?.orderValueMode === 'amount' ? Number(order?.amountValue ?? toNumeric(order?.amount)) : Number(order?.quantityValue ?? toNumeric(order?.quantity))
}
function formatSplitValue(value, mode = isAmountOrder.value) {
  const formatted = Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: mode ? 2 : 0, maximumFractionDigits: 2 })
  return mode ? `${formatted} CNY` : formatted
}
const splitAllocatedDisplay = computed(() => formatSplitValue(splitAllocatedQuantity.value))
const originalSplitValueDisplay = computed(() => isAmountOrder.value ? formatSplitValue(originalOrderValue()) : activeOrder.value?.quantity || '--')
const placedOrderValue = computed(() => Number((activeOrder.value?.systemOrders || []).filter(line => line.orderStatus !== '已撤单').reduce((total, line) => {
  const value = isAmountOrder.value ? line.inputAmount ?? line.amount : line.quantity
  return total + (Number(value) || 0)
}, 0).toFixed(2)))
const remainingOrderValue = computed(() => Math.max(0, Number((originalOrderValue() - placedOrderValue.value).toFixed(2))))
const isOrderFullyPlaced = computed(() => Boolean(activeOrder.value?.systemOrders?.length) || (originalOrderValue() > 0 && remainingOrderValue.value <= 0))
function applyDoneFilters() { appliedDoneFilters.value = { ...doneFilters.value }; donePage.value = 1 }
function resetDoneFilters() {
  doneFilters.value = { customer: '', customerCode: '', orderNo: '', underlying: '', status: '' }
  applyDoneFilters()
}
const doneHistoryVisible = ref(false)
const customerDealEditing = ref(false)
const customerDealEditingOrder = ref(null)
const customerDealSystemOrderId = ref(null)
const allocatedCounterpartyName = computed(() => filledAllocationRows.value.find(row => row.id === customerDealSystemOrderId.value)?.counterparty || '线下单')
const doneCustomerDealEditVisible = ref(false)
const customerDealSaveConfirmVisible = ref(false)
const exceptionTransferPromptVisible = ref(false)
const doneHistoryOrder = ref(null)
const customerDealRecords = ref([])
const customerDealError = ref('')
const reviewingPendingBinding = computed(() => props.bindingOnly && activeView.value === 'todo')
useDialogShortcuts(computed(() => reviewingPendingBinding.value && customerDealSaveConfirmVisible.value), {
  confirm: saveCustomerDealUpdate,
  cancel: () => { customerDealSaveConfirmVisible.value = false },
})
const pendingReviewQuantity = computed(() => customerDealRecords.value.reduce((sum, row) => sum + Number(row.quantity), 0))
const pendingReviewRemainder = computed(() => Math.max(0, bindingTotal(customerDealEditingOrder.value) - pendingReviewQuantity.value))

const dealCancelOrder = ref(null)
const dealToCancelId = ref(null)
const cancellableDealRecords = computed(() => dealCancelOrder.value?.dealRecords ?? [])
const cancellingCompletedBinding = computed(() => props.bindingOnly && activeView.value === 'done'
  && Boolean(dealCancelOrder.value) && bindingComplete(dealCancelOrder.value))
const quantityToRequeue = computed(() => formatCompletedDealQuantity(bindingAllocated(dealCancelOrder.value)))
function canCancelCustomerDeal(order) {
  if (props.exceptionsOnly || !order?.dealRecords?.length) return false
  return props.bindingOnly ? order.status === 'dealAllocationPending' || bindingComplete(order)
    : ['dealAllocationPending', 'feedbackCompleted'].includes(order.status)
}
watch(activeOrder, order => {
  if ((props.exceptionsOnly || props.bindingOnly) && customerDealEditingOrder.value && customerDealEditingOrder.value !== order) {
    customerDealSaveConfirmVisible.value = false
    closeCustomerDealEditor()
  }
})
const historyDialogRecord = computed(() => {
  const order = doneHistoryOrder.value
  if (!order) return null
  const [code, market] = String(order.code || '').split('.')
  const firstSystemOrder = order.systemOrders?.[0]
  return {
    id: order.id,
    orderNo: order.orderNo,
    name: order.underlying,
    code: code || '--',
    market: market || '--',
    side: order.direction === '卖出' ? 'sell' : 'buy',
    openClose: order.attribute === '平仓' ? '平' : '开',
    account: order.account,
    orderType: '系统单',
    algorithm: firstSystemOrder?.strategy || 'DMA',
    type: firstSystemOrder?.orderType || 'limit',
    price: toNumeric(order.price),
    quantity: order.quantityValue ?? toNumeric(order.quantity),
    inputAmount: order.orderValueMode === 'amount' ? order.amountValue ?? toNumeric(order.amount) : null,
    orderTime: order.submittedAt,
    history: order.history,
  }
})
function openOrderHistory(order) {
  if (!order.history?.length) order.history = [{ label: '客户下单', at: order.submittedAt, detail: '客户订单已提交。' }]
  doneHistoryOrder.value = order
  doneHistoryVisible.value = true
}
function appendHistory(order, label, detail, at = '2026-09-22 10:30:00') {
  order.history = [...(order.history || []), { label, detail, at }]
}
const selectedCompletedDoneOrders = computed(() => selectedDoneOrders.value.filter(order => order.status === 'feedbackCompleted'))
function updateDoneSelection(selection) { selectedDoneOrders.value = selection }
function sendDoneEmail(order) {
  if (worklistStatus(order) !== 'feedbackCompleted') return
  ElMessage.success(`已发送成交结果邮件至 ${order.customer}`)
}
function sendSelectedDoneEmails() {
  const recipients = selectedCompletedDoneOrders.value
  if (!recipients.length) return
  ElMessage.success(`已向 ${recipients.length} 位客户发送成交结果邮件`)
}
function createCustomerDealRecord(values = {}) {
  return { id: values.id || `customer-deal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, dealNo: values.dealNo || '', price: values.price ?? '', quantity: values.quantity ?? '', systemOrderId: values.systemOrderId }
}
function closeCustomerDealEditor() {
  customerDealEditing.value = false
  doneCustomerDealEditVisible.value = false
  customerDealEditingOrder.value = null
  customerDealSystemOrderId.value = null
  customerDealError.value = ''
}
function openCustomerDealUpdate(appendRecord = false, targetOrder = activeOrder.value, systemOrder = null) {
  const order = targetOrder
  if (!order) return
  if (!hasCompletedCounterpartyOrder(order)) {
    ElMessage.warning('请先下单且有成交数据才可更新成交信息。')
    return
  }
  const savedRecords = order.dealRecords || []
  const filledOrderCount = filledSystemOrders(order).length
  if (systemOrder && filledOrderCount > 1 && savedRecords.some(record => !record.systemOrderId)) {
    ElMessage.warning('该订单已有整单成交记录，请通过「更新客户成交信息」核对。')
    return
  }

  customerDealEditingOrder.value = order
  customerDealSystemOrderId.value = systemOrder?.id ?? null
  customerDealError.value = ''
  const existingRecords = savedRecords.filter(record =>
    !systemOrder || record.systemOrderId === systemOrder.id || (!record.systemOrderId && filledOrderCount === 1))
  if (existingRecords.length) customerDealRecords.value = existingRecords.map(createCustomerDealRecord)
  else if (systemOrder) {
    const suggestedDeal = completedCustomerDeal({ systemOrders: [systemOrder] })
    customerDealRecords.value = [createCustomerDealRecord({
      price: suggestedDeal?.price.toFixed(2),
      quantity: dealQuantityValue(systemOrder.deal?.counterpartyQuantity) || systemOrder.quantity,
    })]
  } else if (appendRecord) customerDealRecords.value = [createCustomerDealRecord()]
  else {
    const deal = order.deal || createDealInfo(order)
    const calculatedDeal = completedCustomerDeal(order)
    customerDealRecords.value = [createCustomerDealRecord({
      dealNo: props.bindingOnly ? '' : deal.dealNo,
      price: deal.customerPrice && deal.customerPrice !== '--' ? deal.customerPrice : calculatedDeal?.price.toFixed(2),
      quantity: dealQuantityValue(deal.customerQuantity) || calculatedDeal?.quantity || '',
    })]
  }
  customerDealEditing.value = true
}
function openSystemOrderAllocation(row) {
  if (!props.exceptionsOnly || !isExceptionPending.value || row.orderStatus !== '已成交') return
  openCustomerDealUpdate(false, activeOrder.value, row)
}
function openSummaryDealUpdate(appendRecord = false) {
  if (props.bindingOnly && !canUpdateCustomerDeal.value) return
  const order = activeOrder.value
  const hasOrderLevelRecords = order?.dealRecords?.some(record => !record.systemOrderId)
  if (showAllocationProgress.value && !hasOrderLevelRecords) {
    openSystemOrderAllocation(findUnallocatedSystemOrder(order) || filledAllocationRows.value[0])
    return
  }
  openCustomerDealUpdate(appendRecord)
}
function openDoneCustomerDealUpdate(order) {
  openCustomerDealUpdate(false, order)
  if (customerDealEditingOrder.value === order) doneCustomerDealEditVisible.value = true
}
function addCustomerDealRecord() {
  if (!customerDealEditing.value) {
    const appendToExisting = props.bindingOnly && activeOrder.value?.dealRecords?.length
    openSummaryDealUpdate(true)
    if (!appendToExisting || !customerDealEditing.value) return
  }
  customerDealRecords.value.push(createCustomerDealRecord())
}
function removeCustomerDealRecord(id) {
  if (customerDealRecords.value.length <= 1) return
  customerDealRecords.value = customerDealRecords.value.filter(record => record.id !== id)
}
function bindingQuantityError(order, quantity) {
  return props.bindingOnly && quantity - bindingTotal(order) > 1e-8
    ? '客户成交数量合计不能超过原始成交数量。'
    : ''
}
function requestCustomerDealSave() {
  const customer = bindingCustomerFor(customerDealEditingOrder.value)
  if (props.bindingOnly && (!customer?.customerCode || !customer.customer || customer.customer === '--')) {
    customerDealError.value = '请选择已关联客户的下单账户。'
    return
  }
  const invalidRecord = customerDealRecords.value.some(record => {
    const price = Number(record.price)
    const quantity = Number(record.quantity)
    return (!props.bindingOnly && !String(record.dealNo).trim()) || !Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity <= 0
  })
  if (invalidRecord) {
    customerDealError.value = props.bindingOnly
      ? '请完整填写每条成交记录的成交价格和成交数量。'
      : '请完整填写每条成交记录的成交编号、成交价格和成交数量。'
    return
  }
  customerDealError.value = bindingQuantityError(customerDealEditingOrder.value,
    customerDealRecords.value.reduce((total, record) => total + Number(record.quantity), 0))
  if (customerDealError.value) return
  customerDealSaveConfirmVisible.value = true
}
function applyCustomerDealRecords(order, records) {
  const quantity = records.reduce((total, record) => total + record.quantity, 0)
  const amount = records.reduce((total, record) => total + record.price * record.quantity, 0)
  order.dealRecords = records
  order.deal = withCalculatedPrincipals({
    ...(order.deal || createDealInfo(order)),
    dealNo: records[0]?.dealNo || '',
    customerPrice: quantity ? Number((amount / quantity).toFixed(4)) : '',
    customerQuantity: quantity ? formatCompletedDealQuantity(quantity) : '',
    pendingAllocatedPrincipal: '0.00 CNY',
  })
  return quantity
}

function openCustomerDealCancel(order, recordId) {
  if (!canCancelCustomerDeal(order)) return
  dealCancelOrder.value = order
  dealToCancelId.value = recordId ?? (order.dealRecords.length === 1 ? order.dealRecords[0].id : null)
}
function closeCustomerDealCancel() {
  dealCancelOrder.value = null
  dealToCancelId.value = null
}
function confirmCustomerDealCancel() {
  const order = dealCancelOrder.value
  if (!canCancelCustomerDeal(order)) return
  if (cancellingCompletedBinding.value) {
    const timestamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
    if (!requeueCancelledBinding(order, filledSystemOrders(order), timestamp)) return

    const total = completedCustomerDeal(order)
    const releasedQuantity = quantityToRequeue.value
    const dealNo = doneDealNo(order)
    order.cancelledBindingRecords = order.dealRecords
    applyCustomerDealRecords(order, [])
    order.status = 'transactionCancelled'
    order.customerDealReleased = true
    order.processedAt = timestamp
    appendHistory(order, '取消交易', `${releasedQuantity} 已退回待绑定成交。`, timestamp)
    emit('deal-recorded', {
      order, deal: order.deal, quantity: 0, bindingCancelled: true,
      cancelledDeal: { dealNo, price: total.price, quantity: total.quantity },
    })
    closeCustomerDealCancel()
    ElMessage.success(`交易已取消，${releasedQuantity} 已退回待绑定。`)
    return
  }
  const record = order.dealRecords.find(item => item.id === dealToCancelId.value)
  if (!record) return

  if (customerDealEditingOrder.value === order) closeCustomerDealEditor()
  const remaining = order.dealRecords.filter(item => item.id !== record.id)
  const quantity = applyCustomerDealRecords(order, remaining)
  releaseHtDeal(order, record)
  order.customerDealReleased = true
  if (!remaining.length || (props.bindingOnly && !bindingComplete(order))) {
    order.status = 'dealAllocationPending'
    delete order.processedAt
    switchWorklistView('todo')
    selectOrder(order.id)
  }
  const releasedQuantity = formatCompletedDealQuantity(record.quantity)
  appendHistory(order, '取消交易', `成交 ${record.dealNo} 已解除客户绑定，释放 ${releasedQuantity}。`, new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }))
  emit('deal-recorded', { order, deal: order.deal, quantity, bindingCancelled: true, cancelledDeal: record })
  closeCustomerDealCancel()
  ElMessage.success(`已取消客户绑定，释放 ${releasedQuantity}`)
}

function saveCustomerDealUpdate() {
  const order = customerDealEditingOrder.value || activeOrder.value
  if (!order) return
  const fromPending = reviewingPendingBinding.value
  const systemOrderId = customerDealSystemOrderId.value
  const editedRecords = customerDealRecords.value.map(record => ({
    ...record,
    dealNo: String(record.dealNo).trim(),
    price: Number(record.price),
    quantity: Number(record.quantity),
    systemOrderId: systemOrderId ?? record.systemOrderId,
  }))
  const otherRecords = systemOrderId
    ? (order.dealRecords || []).filter(record => record.systemOrderId && record.systemOrderId !== systemOrderId)
    : []
  const records = [...otherRecords, ...editedRecords]
  customerDealError.value = bindingQuantityError(order, records.reduce((total, record) => total + record.quantity, 0))
  if (customerDealError.value) {
    customerDealSaveConfirmVisible.value = false
    return
  }
  if (props.bindingOnly && bindingTargets[order.id]) {
    const customer = bindingCustomerFor(order)
    if (!customer?.customerCode) return
    const { account, customerCode, customerFramework, assets, available } = order
    order.bindingSourceCustomer ??= { account, customer: order.customer, customerCode, customerFramework, assets, available }
    order.bindingTargetAccount = bindingTargets[order.id].accountId
    Object.assign(order, customer)
    delete bindingTargets[order.id]
  }
  if (props.bindingOnly) {
    for (const record of editedRecords) {
      if (!record.dealNo) record.dealNo = issueBindingDealNo(order)
    }
  }
  consumeReleasedHtDeals(order, records, props.bindingOnly)
  const quantity = applyCustomerDealRecords(order, records)
  if (props.bindingOnly) {
    const complete = bindingComplete(order)
    order.status = complete ? 'feedbackCompleted' : 'dealAllocationPending'
    if (complete) order.processedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
    else delete order.processedAt
    appendHistory(order, '客户成交绑定', complete ? '原始成交已全部绑定。' : '已保存部分客户成交绑定。', order.processedAt)
    emit('deal-recorded', { order, deal: order.deal, quantity, keepWorkspace: true })
    if (complete || activeView.value === 'done') {
      switchWorklistView(complete ? 'done' : 'todo')
      selectOrder(order.id)
    }
  } else if (order.status === 'dealAllocationPending') {
    order.status = 'feedbackCompleted'
    order.processedAt = '2026-09-22 10:28:00'
    order.remark = `${order.remark} 已录入 ${records.length} 条客户成交记录。`
    appendHistory(order, '客户成交确认', `已录入 ${records.length} 条客户成交记录并完成订单。`, order.processedAt)
    emit('deal-recorded', { order: { ...order }, deal: { ...order.deal }, quantity })
  } else if (order.status === 'exceptionPending' && (props.exceptionsOnly || order.exceptionOriginStatus === 'dealAllocationPending')) {
    const hasRowAllocations = records.some(record => record.systemOrderId)
    order.exceptionDealRecorded = !hasRowAllocations || !findUnallocatedSystemOrder(order)
    const progress = order.exceptionDealRecorded ? '可转已办' : '待继续分配'
    if (!hasRowAllocations) order.remark = `${order.remark} 已录入 ${records.length} 条客户成交记录，等待转已办。`
    appendHistory(order, '成交信息已录入', `已录入 ${editedRecords.length} 条客户成交记录，${progress}。`)
  } else if (order.status === 'feedbackCompleted') {
    appendHistory(order, '客户成交信息更新', `已更新 ${records.length} 条客户成交记录。`)
    emit('deal-recorded', { order: { ...order }, deal: { ...order.deal }, quantity })
  }
  customerDealSaveConfirmVisible.value = false
  closeCustomerDealEditor()
  ElMessage.success(fromPending
    ? (bindingComplete(order) ? '成交已全部绑定，可在已办查看。' : '部分绑定已保存，订单仍在待办。')
    : '客户成交信息已更新')
}
function hasAllocatedDeal(order, row) {
  return order?.dealRecords?.some(record => record.systemOrderId === row.id) ?? false
}
function findUnallocatedSystemOrder(order) {
  return filledSystemOrders(order).find(row => !hasAllocatedDeal(order, row))
}
function openExceptionDealUpdate() {
  exceptionTransferPromptVisible.value = false
  const order = activeOrder.value
  if (showAllocationProgress.value) {
    openSummaryDealUpdate()
    return
  }
  const pendingLine = props.exceptionsOnly && order && findUnallocatedSystemOrder(order)
  if (pendingLine) openSystemOrderAllocation(pendingLine)
  else openCustomerDealUpdate()
}
function finishHtException(order, records, outcome) {
  order.status = 'exceptionClosed'
  order.processedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
  order.exceptionOutcome = outcome
  const quantity = applyCustomerDealRecords(order, records)
  appendHistory(order, '异常转已办', outcome, order.processedAt)
  if (quantity) emit('deal-recorded', { order, deal: order.deal, quantity, keepWorkspace: true })
}
function transferExceptionToDone() {
  const order = activeOrder.value
  if (!order || order.status !== 'exceptionPending') return
  const hasCounterpartyFill = hasCompletedCounterpartyOrder(order)
  if (hasCounterpartyFill && !order.exceptionDealRecorded) {
    exceptionTransferPromptVisible.value = true
    return
  }
  order.status = 'exceptionClosed'
  order.processedAt = '2026-09-22 16:00:00'
  if (hasCounterpartyFill) {
    const quantity = (order.dealRecords || []).reduce((total, record) => total + Number(record.quantity || 0), 0)
    order.remark = `${order.remark} 异常订单已录入成交信息并转已办。`
    appendHistory(order, '异常转已办', '已录入成交信息，异常订单转入已办。', order.processedAt)
    emit('deal-recorded', { order: { ...order }, deal: { ...order.deal }, quantity })
  } else {
    order.exceptionOutcome = '未成交'
    order.remark = `${order.remark} 异常订单转已办，确认未成交。`
    appendHistory(order, '异常转已办', '收盘前未完成下单，已确认未成交并转入已办。', order.processedAt)
  }
  ElMessage.success(hasCounterpartyFill ? '已更新成交信息并转入已办' : '已确认未成交并转入已办')
}
function placeEquityOrder() {
  const order = activeOrder.value
  if (!order || isApprovalPending.value || isOrderFullyPlaced.value) return
  const amountMode = order.orderValueMode === 'amount'
  const ticketQuantityMode = amountMode && order.orderType !== 'market' ? 'amount' : 'quantity'
  const orderAmount = Number(order.amountValue ?? toNumeric(order.amount))
  const [symbolCode, marketSuffix] = String(order.code || '').split('.')
  const market = ['SH', 'SZ', 'HK'].includes(marketSuffix) ? marketSuffix : 'A'
  const executionType = order.executionType || (order.standard === '非标' ? 'highTouch' : 'lowTouch')
  const algorithm = order.algorithm || 'POV'
  emit('place-order', {
    sourceOrderId: order.id,
    symbol: {
      code: symbolCode,
      name: order.underlying,
      market,
      price: toNumeric(order.price),
      cost: toNumeric(order.price),
      change: 0,
      available: Number.MAX_SAFE_INTEGER,
      lotSize: 100,
    },
    initialOrder: {
      executionType,
      sourceOrderSide: order.direction === '卖出' ? 'sell' : 'buy',
      openClose: order.attribute === '平仓' ? '平' : '开',
      symbolCode,
      accountValue: order.account,
      accountLabel: order.account,
      frameworkName: customerFrameworkFor(order),
      type: order.orderType === 'market' ? 'market' : 'limit',
      price: toNumeric(order.price),
      quantity: ticketQuantityMode === 'amount' ? undefined : toNumeric(order.quantity),
      amount: ticketQuantityMode === 'amount' ? orderAmount : undefined,
      quantityMode: ticketQuantityMode,
      unit: String(order.quantity || '').includes('万') ? 'wan' : 'shares',
      amountUnit: 'yuan',
      algorithm,
      algorithmParams: ['POV', 'TWAP', 'VWAP'].includes(algorithm) ? order.algorithmParams || { hours: 1, minutes: 0, participation: 10 } : undefined,
      skipQuantityLimit: true,
      executionChannel: order.standard === '非标' ? 'offline' : executionChannelFor(order),
      counterparty: order.standard === '非标' ? null : order.counterparty,
      counterparties: order.standard === '非标' ? [{ label: '线下单', value: 'offline' }] : undefined,
      note: order.remark || '',
    },
  })
}

function createSplitLine(value = null) {
  const order = activeOrder.value
  return {
    id: Date.now() + Math.random(),
    executionType: 'highTouch',
    orderStatus: '委托中',
    counterparty: '',
    executionChannel: isNonstandardOrder.value ? 'offline' : 'counterparty',
    account: order?.account || 'TRS_T0 - 自营一号',
    orderType: 'limit',
    price: Number(order?.price?.replace(/,/g, '')) || 0,
    quantity: isAmountOrder.value ? null : value,
    amount: isAmountOrder.value ? value : null,
    side: order?.direction === '卖出' ? 'sell' : 'buy',
    strategy: 'DMA',
    povHours: 1,
    povMinutes: 0,
    participation: 10,
  }
}
function openSplit() {
  if (isApprovalPending.value || isOrderFullyPlaced.value) return
  const orderValue = remainingOrderValue.value
  const firstValue = Number((orderValue / 2).toFixed(2))
  splitLines.value = [createSplitLine(firstValue), createSplitLine(Number((orderValue - firstValue).toFixed(2)))]
  splitError.value = ''
  splitVisible.value = true
}
function addSplitLine() { splitLines.value.push(createSplitLine()) }
function removeSplitLine(index) {
  if (splitLines.value.length === 1) { splitError.value = '至少保留一笔上手方订单。'; return }
  splitLines.value.splice(index, 1)
}
const splitLineValue = line => Number(isAmountOrder.value ? line.amount : line.quantity) || 0
const splitAllocatedQuantity = computed(() => Number(splitLines.value.reduce((sum, line) => sum + splitLineValue(line), 0).toFixed(2)))
const hasInvalidPovSplitLine = line => line.strategy === 'POV' && (!isValidPovDuration(line.povHours, line.povMinutes) || Number(line.participation) <= 0 || Number(line.participation) > 25)
const splitAlgorithmParameterError = computed(() => hasInvalidPovSplitLine(splitAlgorithmDraft.value))
function updateSplitAlgorithmPopover(line, visible) {
  if (!visible) {
    if (splitAlgorithmPopoverLineId.value === line.id) splitAlgorithmPopoverLineId.value = null
    return
  }
  splitAlgorithmDraft.value = { strategy: line.strategy, povHours: line.povHours, povMinutes: line.povMinutes, participation: line.participation }
  splitAlgorithmPopoverLineId.value = line.id
}
function cancelSplitAlgorithmConfig() { splitAlgorithmPopoverLineId.value = null }
function confirmSplitAlgorithmConfig() {
  if (splitAlgorithmParameterError.value) return
  const line = splitLines.value.find(item => item.id === splitAlgorithmPopoverLineId.value)
  if (line) Object.assign(line, splitAlgorithmDraft.value)
  splitAlgorithmPopoverLineId.value = null
}
function confirmSplit() {
  const typeError = splitLines.value.map(line => orderTypeError(line.orderType, activeOrder.value)).find(Boolean)
  if (typeError) { splitError.value = typeError; return }
  if (isApprovalPending.value) return
  if (!splitLines.value.length || splitLines.value.some(line => !line.account || splitLineValue(line) <= 0 || (line.orderType === 'limit' && Number(line.price) <= 0))) { splitError.value = `请补全每笔子单的下单账户、价格和${splitValueLabel.value}。`; return }
  if (splitLines.value.some(line => executionChannelFor(line) === 'counterparty' && !line.counterparty)) {
    splitError.value = '请选择每笔上手发单子单的上手方。'
    return
  }
  if (placedOrderValue.value + splitAllocatedQuantity.value > originalOrderValue()) { splitError.value = `拆分总${splitValueLabel.value}不能超过客户订单${splitValueLabel.value}。`; return }
  if (splitLines.value.some(hasInvalidPovSplitLine)) { splitError.value = 'POV策略运行时间须大于 0 且不超过 6 小时 30 分钟，市场成交占比必须为 1–25%。'; return }
  const submittedOrders = splitLines.value.map(line => {
    const executionChannel = executionChannelFor(line)
    const counterparty = executionChannel === 'counterparty' ? line.counterparty : null
    const amount = isAmountOrder.value ? Number(line.amount) : null
    const quantity = isAmountOrder.value && Number(line.price) > 0 ? Number((amount / Number(line.price)).toFixed(2)) : line.quantity
    return { ...line, quantity, inputAmount: amount, orderValueMode: isAmountOrder.value ? 'amount' : 'quantity', counterparty, executionChannel }
  })
  activeOrder.value.systemOrders = [...(activeOrder.value.systemOrders || []), ...submittedOrders]
  if (isAmountOrder.value) activeOrder.value.remainingAmount = remainingOrderValue.value
  else activeOrder.value.remainingQuantity = remainingOrderValue.value
  activeOrder.value.splitCount = activeOrder.value.systemOrders.length
  activeOrder.value.deal = createDealInfo(activeOrder.value)
  activeOrder.value.status = 'orderProcessed'
  activeOrder.value.remark = `${activeOrder.value.remark} 已拆分为 ${splitLines.value.length} 笔子单。`
  appendHistory(activeOrder.value, '交易员下单', `已提交 ${splitLines.value.length} 笔上手方订单。`)
  splitVisible.value = false
}
function openApproval() { approvalVisible.value = true }
function submitApproval(approval) {
  const order = activeOrder.value
  order.approvalResumeStatus = order.status
  order.status = 'approvalPending'
  order.approval = { ...approval, submittedAt: '2026-09-22 10:30:00' }
  const approvalDetail = [
    order.approval.chain && `审批流：${order.approval.chain}`,
    order.approval.remark && `审批说明：${order.approval.remark}`,
  ].filter(Boolean).join('；')
  appendHistory(order, '发起转审批', approvalDetail || '已提交审批流，等待审批结果。', order.approval.submittedAt)
  splitVisible.value = false
  approvalVisible.value = false
  activeView.value = 'done'
  selectedOrderId.value = order.id
}
function openLineCancel(line) {
  if (line?.orderStatus !== '委托中') return
  lineToCancel.value = line
  lineCancelVisible.value = true
}
const isEditingSystemOrder = line => editingSystemOrderId.value === line.id
function editSystemOrderLine(line) {
  if (line?.orderStatus !== '委托中') return
  editingSystemOrderId.value = line.id
  systemOrderEditDraft.value = { ...line, orderType: normalizeOrderType(line.orderType, activeOrder.value), counterparty: line.counterparty === 'offline' ? '' : line.counterparty || '', executionChannel: executionChannelFor(line) }
}
function cancelSystemOrderEdit() {
  editingSystemOrderId.value = null
  systemOrderEditDraft.value = null
}
function saveSystemOrderEdit(line) {
  const target = activeOrder.value?.systemOrders?.find(item => item.id === line.id)
  const draft = systemOrderEditDraft.value
  if (!target || !draft) return
  const typeError = orderTypeError(draft.orderType, activeOrder.value)
  if (typeError) { ElMessage.error(typeError); return }
  const executionChannel = executionChannelFor(draft)
  if (executionChannel === 'counterparty' && !draft.counterparty) {
    ElMessage.error('请选择上手方。')
    return
  }
  Object.assign(target, {
    executionChannel,
    counterparty: executionChannel === 'counterparty' ? draft.counterparty : null,
    strategy: draft.strategy,
    account: draft.account,
    orderType: draft.orderType,
    price: Number(draft.price) || 0,
    quantity: Number(draft.quantity) || 0,
    inputAmount: draft.orderValueMode === 'amount' ? Number(draft.inputAmount) || 0 : null,
    side: draft.side,
  })
  appendHistory(activeOrder.value, '修改下单明细', `已更新下单明细：${target.counterparty || '线下单'}。`)
  cancelSystemOrderEdit()
  ElMessage.success('下单明细已保存')
}
function confirmLineCancel() {
  const order = activeOrder.value
  const line = order?.systemOrders?.find(item => item.id === lineToCancel.value?.id)
  if (!line || line.orderStatus !== '委托中') { lineCancelVisible.value = false; return }
  line.orderStatus = '已撤单'
  order.remark = `${order.remark} 已撤销 1 笔上手方订单。`
  appendHistory(order, '撤单', '已撤销上手方订单。')
  lineCancelVisible.value = false
  lineToCancel.value = null
  ElMessage.success('上手方订单已撤单')
}
function openReject() { if (isApprovalPending.value) return; rejectionReason.value = ''; rejectError.value = ''; rejectVisible.value = true }
function confirmReject() {
  if (!rejectionReason.value.trim()) { rejectError.value = '请填写拒单原因。'; return }
  const order = activeOrder.value
  order.status = 'rejected'
  order.rejectionReason = rejectionReason.value.trim()
  order.processedAt = '2026-09-22 10:32:00'
  order.remark = `${order.remark} 已拒单：${order.rejectionReason}。`
  appendHistory(order, '拒绝订单', `拒单原因：${order.rejectionReason}`, order.processedAt)
  ElMessage.success('订单已拒绝')
  rejectVisible.value = false
}
async function refreshCustomerAccount() {
  if (customerRefreshing.value) return
  customerRefreshing.value = true
  await new Promise(resolve => window.setTimeout(resolve, 450))
  customerRefreshTime.value = `更新于 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
  customerRefreshing.value = false
}
</script>

<template>
  <TrsExceptionOrders v-if="exceptionsOnly"
    @finish-ht="finishHtException" />
  <section v-else class="trs-my-orders" :class="{ 'trs-binding-workspace': bindingOnly }" :aria-label="bindingOnly ? '待绑定成交工作区' : exceptionsOnly ? '异常指令处理' : '我的HT订单'">
    <header :class="bindingOnly ? 'trs-binding-tabbar' : 'trs-my-orders-tabbar'">
      <nav :class="{ 'positions-tabs workspace-trading-tabs': bindingOnly }" aria-label="订单视图">
        <button type="button" :class="{ 'workspace-tab-button': bindingOnly, active: activeView === 'todo' }"
          :aria-pressed="bindingOnly ? activeView === 'todo' : undefined" @click="switchWorklistView('todo')">待办<span>({{ todoOrders.length }})</span></button>
        <button type="button" :class="{ 'workspace-tab-button': bindingOnly, active: activeView === 'done' }"
          :aria-pressed="bindingOnly ? activeView === 'done' : undefined" @click="switchWorklistView('done')">已办<span>({{ doneOrders.length }})</span></button>
        <button v-if="!bindingOnly" type="button" :class="{ active: activeView === 'doneAlternative' }" @click="switchWorklistView('doneAlternative')">已办（备选）<span>({{ doneOrders.length }})</span></button>
      </nav>
      <button v-if="!bindingOnly" type="button" class="trs-return-pool" @click="emit('back-to-pool')"><el-icon><ArrowLeft /></el-icon>返回订单池</button>
    </header>

    <template v-if="activeView !== 'done'">
      <template v-if="activeOrder || exceptionsOnly || bindingOnly">
      <div class="trs-my-orders-workspace">
        <aside class="trs-order-index" :aria-label="bindingOnly ? '待处理列表' : 'HT订单索引'">
          <header>
            <h2>{{ bindingOnly ? '待处理列表' : '订单列表' }}</h2>
            <el-select v-if="!bindingOnly" v-model="statusFilter" multiple clearable placeholder="全部" aria-label="订单状态筛选" popper-class="variant-popper trs-status-filter-popper">
              <template #tag="{ data }"><span v-if="data.length" class="trs-status-filter-summary">{{ data.length === worklistStatusValues.length ? '全部' : `已选 ${data.length}` }}</span></template>
              <template #header><el-checkbox :model-value="allStatusesSelected" :indeterminate="statusSelectionIndeterminate" @change="toggleAllStatuses">全部状态</el-checkbox></template>
              <el-option v-for="(label, value) in worklistStatusLabel" :key="value" :label="label" :value="value"><el-checkbox :model-value="statusFilter.includes(value)">{{ label }}</el-checkbox></el-option>
            </el-select>
          </header>
          <div class="trs-order-index-filters">
            <el-input v-model="keyword" class="trs-order-keyword" :prefix-icon="keywordFocused ? undefined : Search" :placeholder="bindingOnly && keywordFocused ? '' : '标的/客户名/订单编号'" aria-label="标的/客户名/订单编号" clearable @focus="keywordFocused = true" @blur="keywordFocused = false" @keyup.enter="searchOrders"><template v-if="keywordFocused" #suffix><button type="button" class="trs-order-search-action" aria-label="搜索订单" @mousedown.prevent @click="searchOrders"><el-icon><Search /></el-icon></button></template></el-input>
          </div>
          <nav class="trs-order-index-list" aria-label="选择订单">
            <button v-for="order in filteredOrders" :key="order.id" type="button"
              :class="{ active: order.id === activeOrder?.id, 'trs-binding-order-card': bindingOnly }"
              :aria-current="order.id === activeOrder?.id ? 'true' : undefined" @click="selectOrder(order.id)">
              <template v-if="bindingOnly">
                <span class="trs-binding-order-title">
                  <b :title="order.underlying">{{ order.underlying }}</b>
                  <span class="trs-binding-order-code" :title="order.code">{{ order.code }}</span>
                </span>
                <span class="trs-binding-order-customer" :title="order.customer"><span>客户名</span><b>{{ order.customer }}</b></span>
                <span v-if="bindingTotal(order)" class="trs-binding-order-quantity">
                  <span>待绑定</span><b>{{ formatCompletedDealQuantity(Math.max(0, bindingTotal(order) - bindingAllocated(order))) }}</b>
                </span>
                <span v-else class="trs-status-tag pending-source-label">等待原始成交</span>
              </template>
              <template v-else>
                <span class="trs-index-underlying">
                  <b :title="order.underlying">{{ order.underlying }}</b>
                  <span class="trs-type-tag" :class="order.standard === '非标' ? 'is-nonstandard' : ''">{{ order.standard }}</span>
                </span>
                <span class="trs-status-tag" :class="`is-${worklistStatus(order)}`">{{ worklistStatusLabel[worklistStatus(order)] }}</span>
                <span class="trs-index-meta">
                  <span><b :title="order.code">{{ order.code }}</b></span>
                  <span><i>客户</i><b :title="order.customer">{{ order.customer }}</b></span>
                </span>
                <small class="trs-index-order-no" :title="order.orderNo"><i>订单编号</i><b>{{ order.orderNo }}</b></small>
              </template>
            </button>
            <p v-if="!filteredOrders.length" class="trs-order-index-empty" aria-live="polite">{{ emptyOrderListText }}</p>
          </nav>
          <footer><span>共 {{ filteredOrders.length }} 条</span><el-pagination v-if="!bindingOnly" small background layout="prev, pager, next" :total="filteredOrders.length" :page-size="10" /></footer>
        </aside>

        <main v-if="activeOrder" class="trs-order-workbench" :aria-label="bindingOnly ? '待办订单详情' : undefined">
          <header v-if="!bindingOnly" class="trs-workbench-heading">
            <div><div class="trs-workbench-title"><h1>{{ activeOrder.underlying }}</h1><span class="trs-type-tag" :class="activeOrder.standard === '非标' ? 'is-nonstandard' : ''">{{ activeOrder.standard }}</span><span class="trs-status-tag" :class="`is-${worklistStatus(activeOrder)}`">{{ worklistStatusLabel[worklistStatus(activeOrder)] }}</span></div><p>{{ activeOrder.orderNo }} · {{ activeOrder.account }}</p></div>
            <ol class="trs-order-progress" aria-label="订单处理进度"><li v-for="step in progressSteps" :key="step.id" :class="{ complete: step.complete }">{{ step.label }}</li></ol>
          </header>

          <section v-if="bindingOnly" class="trs-instrument-overview workspace-panel" aria-label="标的概览">
            <div class="trs-instrument-identity">
              <div class="trs-instrument-name"><strong>{{ activeOrder.underlying }}</strong><span>{{ activeOrder.code }}</span></div>
              <div class="trs-instrument-order">
                <span>{{ activeOrder.orderNo }}</span>
                <span class="trs-type-tag" :class="activeOrder.direction === '卖出' ? 'is-sell' : 'is-buy'">{{ activeOrder.direction }}</span>
                <span class="trs-type-tag" :class="{ 'is-open': activeOrder.attribute === '开仓', 'is-close': activeOrder.attribute === '平仓' }">{{ activeOrder.attribute }}</span>
              </div>
            </div>
            <div class="trs-instrument-metrics">
              <span>原始成交 <b>{{ formatCompletedDealQuantity(originalBindingQuantity) }}</b></span>
              <span>已绑定 <b>{{ formatCompletedDealQuantity(allocatedBindingQuantity) }}</b></span>
              <span>待绑定 <b>{{ formatCompletedDealQuantity(Math.max(0, originalBindingQuantity - allocatedBindingQuantity)) }}</b></span>
            </div>

          </section>
          <div class="trs-workbench-summary" :class="{ 'workspace-panel is-binding-summary': bindingOnly }">
            <section class="trs-customer-summary">
              <header>
                <h3>客户信息</h3>
                <div class="trs-customer-refresh">
                  <span>{{ customerRefreshTime }}</span>
                  <button type="button" :disabled="customerRefreshing" aria-label="刷新客户账户信息" @click="refreshCustomerAccount">
                    <el-icon :class="{ 'is-refreshing': customerRefreshing }"><RefreshRight /></el-icon>刷新
                  </button>
                </div>
              </header>
              <label v-if="bindingOnly" class="trs-binding-account">
                <span>下单账户</span>
                <el-select :model-value="selectedBindingAccount" placeholder="请选择下单账户" aria-label="下单账户"
                  popper-class="variant-popper binding-account-popper" @change="chooseBindingAccount">
                  <el-option v-for="account in bindingAccountOptions" :key="account.id" :value="account.id"
                    :label="`${account.id} - ${account.name}`" />
                </el-select>
              </label>
              <div>
                <dl><dt>客户名</dt><dd>{{ customerSummary?.customer || '--' }}</dd></dl>
                <dl><dt>客户编号</dt><dd>{{ customerSummary?.customerCode || '--' }}</dd></dl>
                <dl v-if="!bindingOnly"><dt>客户框架</dt><dd>{{ customerFrameworkFor(customerSummary) || '--' }}</dd></dl>
                <dl v-if="!bindingOnly"><dt>交易账户</dt><dd>{{ customerSummary?.account || '--' }}</dd></dl>
                <dl class="trs-customer-asset"><dt>当前总资产(CNY)</dt><dd class="trs-numeric">{{ currencyValue(customerSummary?.assets) || '--' }}</dd></dl>
                <dl class="trs-customer-asset"><dt>账户可用(CNY)</dt><dd class="trs-numeric">{{ currencyValue(customerSummary?.available) || '--' }}</dd></dl>
              </div>
            </section>

            <div class="trs-summary-panels">
              <section v-if="!bindingOnly" class="trs-summary-panel"><header><h3>客户下单信息</h3><button type="button" class="trs-order-history-trigger" @click="openOrderHistory(activeOrder)">历史记录</button></header><div class="trs-description-scroll"><TrsCustomerOrderInfo :active-order="activeOrder" :split-input-label="splitInputLabel" :is-amount-order="isAmountOrder" /></div><footer class="trs-summary-actions" :class="{ 'is-split-open': splitVisible }"><template v-if="isDoneAlternative"><span class="trs-summary-action-placeholder" aria-hidden="true"></span></template><template v-else-if="splitVisible"><span class="trs-summary-action-placeholder" aria-hidden="true"></span><button type="button" class="trs-collapse-split" @click="splitVisible = false">收起拆单</button></template><template v-else-if="isExceptionPending"><button type="button" @click="transferExceptionToDone">转已办</button></template><template v-else-if="isApprovalPending"><button type="button" @click="openApproval">查看审批详情</button></template><template v-else-if="isCancelAllocationPending"><span class="trs-summary-action-placeholder">等待上手方撤单结果</span></template><template v-else-if="isDealAllocationPending"><span class="trs-summary-action-placeholder">上手方已成交，待分配客户成交</span></template><template v-else><button type="button" class="is-place-order" :disabled="isOrderFullyPlaced" :title="isOrderFullyPlaced ? '客户订单已全部下单' : undefined" @click="placeEquityOrder">下单</button><button v-if="activeOrder.status === 'orderPending'" type="button" @click="openApproval">转审批</button><button v-if="!isOrderPlaced" type="button" class="is-danger" @click="openReject">拒单</button></template></footer></section>
              <section class="trs-summary-panel" :class="{ 'trs-binding-deal-panel': bindingOnly }">
                <header v-if="bindingOnly">
                  <h3>客户成交记录 <span class="trs-binding-record-count">{{ activeOrder.dealRecords?.length || 0 }} 笔</span></h3>
                  <el-button class="trs-binding-add-record" size="small" :icon="Plus" :disabled="!canUpdateCustomerDeal"
                    @click="addCustomerDealRecord">新增成交记录</el-button>
                </header>
                <header v-else><h3>{{ customerDealSystemOrderId ? `成交分配 · ${allocatedCounterpartyName}` : '成交信息' }}</h3><button type="button" class="trs-deal-add-record" :class="{ 'is-unavailable': !canUpdateCustomerDeal }" :aria-disabled="!canUpdateCustomerDeal" :title="canUpdateCustomerDeal ? undefined : '请先下单且有成交数据才可更新成交信息。'" @click="addCustomerDealRecord">新增成交记录</button></header><template v-if="customerDealEditing"><div class="trs-customer-deal-editor"><div class="trs-customer-deal-editor-head"><span v-if="!bindingOnly">成交编号<i>*</i></span><span>成交价格<i>*</i></span><span>成交数量<i>*</i></span><span aria-hidden="true"></span></div><div v-for="record in customerDealRecords" :key="record.id" class="trs-customer-deal-editor-row"><el-input v-if="!bindingOnly" v-model="record.dealNo" placeholder="请输入" aria-label="成交编号" /><el-input v-model="record.price" inputmode="decimal" placeholder="请输入" aria-label="成交价格" /><el-input v-model="record.quantity" inputmode="decimal" placeholder="请输入" aria-label="成交数量" /><button type="button" class="trs-deal-record-remove" :disabled="customerDealRecords.length === 1" :aria-label="`删除成交记录 ${record.dealNo || ''}`" @click="removeCustomerDealRecord(record.id)">删除</button></div><p v-if="customerDealError" class="trs-action-validation is-error">{{ customerDealError }}</p></div><footer class="trs-deal-actions is-editing"><button type="button" @click="closeCustomerDealEditor">取消</button><button type="button" class="is-primary" @click="requestCustomerDealSave">保存</button></footer></template>
                <TradingTable v-else-if="bindingOnly" class="orders-table trs-binding-record-table"
                  :data="activeOrder.dealRecords || []" row-key="id" max-height="200" empty-text="暂无客户成交记录" copyable-identifiers>
                  <el-table-column prop="dealNo" label="成交编号" min-width="112" show-overflow-tooltip />
                  <el-table-column label="成交价格" min-width="78" align="right">
                    <template #default="{ row }">
                      <button type="button" class="trs-binding-edit-price" :aria-label="`更新成交 ${row.dealNo}`"
                        @click="openSummaryDealUpdate()">{{ Number(row.price).toFixed(2) }}</button>
                    </template>
                  </el-table-column>
                  <el-table-column label="成交数量" min-width="78" align="right">
                    <template #default="{ row }">{{ formatSplitValue(row.quantity, false) }}</template>
                  </el-table-column>
                  <el-table-column width="34" align="center">
                    <template #default="{ row }">
                      <el-button link :icon="Delete" :aria-label="`删除成交 ${row.dealNo}`"
                        :disabled="!canCancelCustomerDeal(activeOrder)" @click="openCustomerDealCancel(activeOrder, row.id)" />
                    </template>
                  </el-table-column>
                </TradingTable>
                <template v-else><div class="trs-deal-grid trs-deal-grid--compact"><dl v-if="!bindingOnly"><dt>成交编号</dt><dd>{{ displayedDealNo }}</dd></dl><dl><dt>成交价格</dt><dd>{{ displayedDealPrice }}</dd></dl><dl><dt>成交数量</dt><dd>{{ displayedDealQuantity }}</dd></dl></div><footer v-if="!bindingOnly || activeView === 'todo'" class="trs-deal-actions"><button type="button" :class="{ 'is-unavailable': !canUpdateCustomerDeal }" :aria-disabled="!canUpdateCustomerDeal" :title="canUpdateCustomerDeal ? undefined : '请先下单且有成交数据才可更新成交信息。'" @click="openSummaryDealUpdate(true)">更新客户成交信息</button><button v-if="!exceptionsOnly && !bindingOnly" type="button" class="trs-deal-cancel" :class="{ 'is-unavailable': !canCancelCustomerDeal(activeOrder) }" :disabled="!canCancelCustomerDeal(activeOrder)" :title="canCancelCustomerDeal(activeOrder) ? undefined : '当前订单暂无已绑定的成交记录'" @click="openCustomerDealCancel(activeOrder)">取消交易</button></footer></template></section>
            </div>
          </div>
          <section v-if="splitVisible" class="trs-inline-split" aria-label="拆分客户订单">
            <div class="trs-split-tools">
              <div><b>拆单</b></div>
              <span class="trs-split-actions"><strong>已拆{{ splitValueLabel }}：{{ splitAllocatedDisplay }} / 客户订单{{ splitValueLabel }}：{{ originalSplitValueDisplay }}</strong><button type="button" @click="addSplitLine">新增上手方订单</button><button type="button" class="is-primary" @click="confirmSplit">提交拆单</button></span>
            </div>
            <div class="trs-split-table-wrap">
              <TrsSplitDraftTable :instrument="activeOrder" v-model:split-lines="splitLines" v-model:split-algorithm-draft="splitAlgorithmDraft" :split-input-label="splitInputLabel" :is-nonstandard-order="isNonstandardOrder" :selectable-split-counterparties="selectableSplitCounterparties" :split-algorithm-popover-line-id="splitAlgorithmPopoverLineId" :pov-hour-options="povHourOptions" :pov-minute-options="povMinuteOptions" :split-algorithm-parameter-error="splitAlgorithmParameterError" :is-amount-order="isAmountOrder" @algorithm-popover="updateSplitAlgorithmPopover" @cancel-algorithm="cancelSplitAlgorithmConfig" @confirm-algorithm="confirmSplitAlgorithmConfig" @remove-line="removeSplitLine" />
            </div>
            <p v-if="splitError" class="trs-split-validation is-error">{{ splitError }}</p>
          </section>
          <section v-else class="trs-split-details" :class="{ 'has-editable-orders': !bindingOnly && activeOrder.systemOrders?.some(line => line.orderStatus === '委托中') }"
            :aria-label="bindingOnly ? '原始成交明细' : '下单明细'">
            <header>
              <div><h2>{{ bindingOnly ? '原始成交明细' : '下单明细' }}</h2><span v-if="showAllocationProgress">已分配 {{ allocatedRowCount }} / {{ filledAllocationRows.length }} 笔</span><span v-else-if="!bindingOnly && activeOrder.systemOrders?.length">已提交上手方订单</span></div>
              <div v-if="bindingOnly" class="trs-binding-progress" aria-label="绑定进度">
                <span v-if="!originalBindingQuantity">等待原始成交</span>
                <span>成交数量 {{ formatCompletedDealQuantity(originalBindingQuantity) }}</span>
                <span>已绑定 {{ formatCompletedDealQuantity(allocatedBindingQuantity) }}</span>
                <el-progress :percentage="bindingProgress" :stroke-width="5" :show-text="false" aria-label="成交绑定进度" />
                <strong>{{ bindingProgress }}%</strong>
              </div>
              <strong v-else-if="activeOrder.systemOrders?.length">客户订单{{ splitValueLabel }}：{{ originalSplitValueDisplay }}</strong>
            </header>
            <InstructionDetailTable v-if="bindingOnly" v-model="originalTradePreferences" :rows="originalTradeRows"
              :columns="originalTradeColumns" :shown="showOriginalTradeField" :format-quantity="formatOriginalTradeQuantity"
              :status-visual="() => orderStatusVisual('全成')" empty-text="暂无原始成交" />
            <TrsSystemOrdersTable v-else :active-order="activeOrder" :split-input-label="splitInputLabel" :split-counterparties="selectableSplitCounterparties" :is-editing-system-order="isEditingSystemOrder" :format-split-value="formatSplitValue" v-model:system-order-edit-draft="systemOrderEditDraft" @save="saveSystemOrderEdit" @cancel-edit="cancelSystemOrderEdit" @edit="editSystemOrderLine" @cancel-line="openLineCancel">
              <template v-if="exceptionsOnly && isExceptionPending" #filled-action="{ row }">
                <el-button link type="primary" @click="openSystemOrderAllocation(row)">
                  {{ hasAllocatedDeal(activeOrder, row) ? '修改分配' : '成交分配' }}
                </el-button>
              </template>
            </TrsSystemOrdersTable>
          </section>
        </main>
        <section v-else class="trs-my-orders-empty" aria-live="polite">{{ emptyOrderListText }}</section>
      </div>
      </template>
      <section v-else class="trs-my-orders-empty" aria-live="polite">未找到匹配的待办订单</section>
    </template>
    <section v-else class="trs-done-orders">
      <form v-if="bindingOnly" class="order-filters binding-done-filters" aria-label="已办订单查询条件" @submit.prevent="applyDoneFilters">
        <el-input v-model="doneFilters.customer" class="binding-customer-filter" placeholder="客户名" aria-label="客户名" clearable />
        <el-input v-model="doneFilters.customerCode" class="binding-customer-filter" placeholder="客户编号" aria-label="客户编号" clearable />
        <el-input v-model="doneFilters.orderNo" class="order-number-filter" placeholder="订单编号" aria-label="订单编号" clearable />
        <el-input v-model="doneFilters.underlying" class="order-symbol-filter" :prefix-icon="Search" placeholder="标的物" aria-label="标的物" clearable />
        <el-select v-model="doneFilters.status" class="order-status-filter" placeholder="订单状态" aria-label="订单状态" popper-class="variant-popper" :offset="2">
          <el-option label="全部状态" value="" />
          <el-option v-for="(label, value) in visibleDoneStatuses" :key="value" :label="label" :value="value" />
        </el-select>
        <el-popover trigger="click" placement="bottom-start" :width="260" popper-class="variant-popper order-filter-more-popper">
          <template #reference>
            <el-button class="order-filter-more binding-filter-more" aria-label="更多筛选条件">更多<el-icon><ArrowDownBold /></el-icon></el-button>
          </template>
          <div class="order-filter-more-panel">
            <label>客户名<el-input v-model="doneFilters.customer" placeholder="客户名" clearable /></label>
            <label>客户编号<el-input v-model="doneFilters.customerCode" placeholder="客户编号" clearable /></label>
          </div>
        </el-popover>
        <el-button class="filter-query" native-type="submit">查询</el-button>
        <el-button link @click="resetDoneFilters">重置</el-button>
      </form>
      <section v-else class="trs-done-filters" aria-label="已办订单查询条件">
        <label>客户名<el-input v-model="doneFilters.customer" placeholder="请输入" clearable /></label>
        <label>客户编号<el-input v-model="doneFilters.customerCode" placeholder="请输入" clearable /></label>
        <label>订单编号<el-input v-model="doneFilters.orderNo" placeholder="请输入" clearable /></label>
        <label>标的物<el-input v-model="doneFilters.underlying" placeholder="请输入" clearable /></label>
        <label>订单状态<el-select v-model="doneFilters.status" placeholder="全部" clearable><el-option v-for="(label, value) in visibleDoneStatuses" :key="value" :label="label" :value="value" /></el-select></label>
        <button type="button" class="is-primary" @click="applyDoneFilters">查询</button>
        <button type="button" @click="resetDoneFilters">重置</button>
      </section>
      <div v-if="!bindingOnly" class="trs-done-batch-actions"><button type="button" class="trs-done-batch-email" :disabled="!selectedCompletedDoneOrders.length" @click="sendSelectedDoneEmails">批量发送邮件<span v-if="selectedCompletedDoneOrders.length">（{{ selectedCompletedDoneOrders.length }}）</span></button></div>
      <div class="trs-done-table-wrap">
      <TrsDoneOrdersTable :binding-only="bindingOnly" :paged-done-orders="pagedDoneOrders" :sort-state="doneSort"
        :row-offset="(donePage - 1) * donePageSize" @sort="toggleDoneSort" v-model:visible-done-column-keys="visibleDoneColumnKeys" :done-column-options="doneColumnOptions" :done-column-defaults="doneColumnDefaults" :done-status-label="doneStatusLabel" :done-order-input-value="doneOrderInputValue" :done-order-output-value="doneOrderOutputValue" :done-system-order-value="doneSystemOrderValue" :done-system-order-price="doneSystemOrderPrice" :done-system-order-input-value="doneSystemOrderInputValue" :done-system-order-deal-amount="doneSystemOrderDealAmount" :done-system-order-deal-quantity="doneSystemOrderDealQuantity" :done-system-order-status="doneSystemOrderStatus" :done-deal-no="doneDealNo" :done-deal-price="doneDealPrice" :done-deal-quantity="doneDealQuantity" @selection-change="updateDoneSelection" @history="openOrderHistory" @send-email="sendDoneEmail" @deal-update="openDoneCustomerDealUpdate" @deal-cancel="openCustomerDealCancel" />
      </div>
      <footer class="trs-done-pagination"><span>共 {{ filteredDoneOrders.length }} 条</span><el-pagination v-model:current-page="donePage" small background layout="prev, pager, next" :total="filteredDoneOrders.length" :page-size="donePageSize" /></footer>
    </section>

    <TrsApprovalDialog v-model="approvalVisible" :approval="isApprovalPending ? activeOrder.approval : null" @submit="submitApproval" />
    <BaseDialog v-model="lineCancelVisible" title="确认撤单" width="420px" align-center append-to-body class="trs-action-dialog"><div class="trs-action-dialog-body"><p>确认撤销该笔上手方订单？撤单后不可恢复。</p></div><template #footer><el-button @click="lineCancelVisible = false">取消[Esc]</el-button><el-button type="danger" @click="confirmLineCancel">确认撤单[Enter]</el-button></template></BaseDialog>
    <BaseDialog v-model="rejectVisible" :title="rejectionDialogTitle" width="480px" align-center append-to-body class="trs-action-dialog"><div class="trs-action-dialog-body"><p>{{ rejectionDialogHint }}</p><label class="trs-action-field is-required">拒绝原因<el-input v-model="rejectionReason" type="textarea" :rows="4" maxlength="300" show-word-limit placeholder="请填写拒绝原因" /></label><p v-if="rejectError" class="trs-action-validation is-error">{{ rejectError }}</p></div><template #footer><el-button @click="rejectVisible = false">取消[Esc]</el-button><el-button type="danger" @click="confirmReject">{{ rejectionConfirmLabel }}[Enter]</el-button></template></BaseDialog>
    <OrderHistoryDialog v-model="doneHistoryVisible" :record="historyDialogRecord" />
    <BaseDialog :model-value="doneCustomerDealEditVisible" title="更新客户成交信息" width="680px" align-center append-to-body class="trs-action-dialog" @update:model-value="visible => visible ? doneCustomerDealEditVisible = true : closeCustomerDealEditor()"><div class="trs-action-dialog-body"><button type="button" class="trs-deal-add-record" @click="addCustomerDealRecord">新增成交记录</button><div class="trs-customer-deal-editor"><div class="trs-customer-deal-editor-head"><span>成交编号<i>*</i></span><span>成交价格<i>*</i></span><span>成交数量<i>*</i></span><span aria-hidden="true"></span></div><div v-for="record in customerDealRecords" :key="record.id" class="trs-customer-deal-editor-row"><el-input v-model="record.dealNo" placeholder="请输入" aria-label="成交编号" /><el-input v-model="record.price" inputmode="decimal" placeholder="请输入" aria-label="成交价格" /><el-input v-model="record.quantity" inputmode="decimal" placeholder="请输入" aria-label="成交数量" /><button type="button" class="trs-deal-record-remove" :disabled="customerDealRecords.length === 1" :aria-label="`删除成交记录 ${record.dealNo || ''}`" @click="removeCustomerDealRecord(record.id)">删除</button></div><p v-if="customerDealError" class="trs-action-validation is-error">{{ customerDealError }}</p></div></div><template #footer><el-button v-if="!bindingOnly && canCancelCustomerDeal(customerDealEditingOrder)" type="danger" plain @click="openCustomerDealCancel(customerDealEditingOrder)">取消交易</el-button><el-button @click="closeCustomerDealEditor">取消[Esc]</el-button><el-button type="primary" @click="requestCustomerDealSave">保存[Enter]</el-button></template></BaseDialog>
    <BaseDialog :model-value="Boolean(dealCancelOrder)" title="取消交易" width="460px" align-center append-to-body class="trs-action-dialog" @update:model-value="visible => { if (!visible) closeCustomerDealCancel() }">
      <div v-if="dealCancelOrder" class="trs-action-dialog-body">
        <p v-if="cancellingCompletedBinding">取消 {{ dealCancelOrder.customer }} 的交易后，原订单保留在已办，{{ quantityToRequeue }} 将退回待绑定。</p>
        <template v-else>
        <p>解除成交与 {{ dealCancelOrder.customer }} 的绑定后，该笔成交数量将重新可用。</p>
        <p v-if="cancellableDealRecords.length === 1">确认后，对应客户持仓将从所有持仓隐藏，原委托将标记为交易取消。</p>
        <el-radio-group v-model="dealToCancelId" class="trs-deal-cancel-records" aria-label="选择要取消的成交">
          <el-radio v-for="deal in cancellableDealRecords" :key="deal.id" :value="deal.id">
            {{ deal.dealNo }} · {{ Number(deal.price).toFixed(2) }} · {{ formatCompletedDealQuantity(deal.quantity) }}
          </el-radio>
        </el-radio-group>
        </template>
      </div>
      <template #footer>
        <el-button @click="closeCustomerDealCancel">返回</el-button>
        <el-button type="danger" :disabled="!cancellingCompletedBinding && dealToCancelId === null" @click="confirmCustomerDealCancel">确认取消交易</el-button>
      </template>
    </BaseDialog>
    <BaseDialog v-model="customerDealSaveConfirmVisible" title="确认保存成交信息" width="420px" align-center append-to-body class="trs-action-dialog">
      <div class="trs-action-dialog-body">
        <template v-if="reviewingPendingBinding">
          <p>绑定至 {{ bindingCustomerFor(customerDealEditingOrder)?.customer }} · {{ bindingCustomerFor(customerDealEditingOrder)?.account }}</p>
          <p>本次保存 {{ customerDealRecords.length }} 条成交记录，合计 {{ formatCompletedDealQuantity(pendingReviewQuantity) }}。</p>
          <p>{{ pendingReviewRemainder > 1e-8 ? `保存后仍有 ${formatCompletedDealQuantity(pendingReviewRemainder)} 待绑定。` : '全部绑定后，订单将转入已办。' }}</p>
        </template>
        <p v-else>确认保存 {{ customerDealRecords.length }} 条成交记录？保存后将更新客户成交结果。</p>
      </div>
      <template #footer>
        <el-button @click="customerDealSaveConfirmVisible = false">返回修改[Esc]</el-button>
        <el-button type="primary" @click="saveCustomerDealUpdate">确认保存[Enter]</el-button>
      </template>
    </BaseDialog>
    <BaseDialog v-model="exceptionTransferPromptVisible" title="请先更新成交信息" width="420px" align-center append-to-body class="trs-action-dialog"><div class="trs-action-dialog-body"><p>该异常订单存在已成交的上手方订单。请先录入客户成交信息，完成后再转已办。</p></div><template #footer><el-button @click="exceptionTransferPromptVisible = false">取消[Esc]</el-button><el-button type="primary" @click="openExceptionDealUpdate">更新成交信息[Enter]</el-button></template></BaseDialog>
  </section>
</template>

<style scoped>
.trs-binding-workspace { container-type: inline-size; }
.trs-binding-tabbar { background: var(--el-bg-color); }
.trs-binding-workspace .trs-my-orders-workspace {
  grid-template-columns: clamp(170px, 16%, 224px) minmax(0, 1fr);
}
.trs-binding-workspace .trs-order-index { border: 0; }
.trs-binding-workspace .trs-order-keyword :deep(.el-input__wrapper),
.trs-binding-workspace .trs-order-keyword :deep(.el-input__inner) { min-width: 0; }
.trs-status-tag.pending-source-label {
  border: 1px solid var(--el-border-color);
  color: var(--el-text-color-regular);
}
.variants-app .order-filters.binding-done-filters > .binding-customer-filter { width: 124px; }
.variants-app .binding-done-filters > .binding-filter-more { display: none; }
@container (max-width: 735px) {
  .variants-app .order-filters.binding-done-filters > .binding-customer-filter { display: none; }
  .variants-app .binding-done-filters > .binding-filter-more { display: inline-flex; }
  .variants-app .order-filters.binding-done-filters > .el-input { min-width: 0; }
}
 .trs-instrument-overview { padding: 12px; }
.trs-instrument-identity { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; color: var(--el-text-color-secondary); }
.trs-instrument-identity strong { color: var(--el-text-color-primary); font-size: 14px; }
.trs-instrument-order { margin-inline-start: 8px; }
.trs-instrument-metrics { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 12px; color: var(--el-text-color-secondary); }
.trs-instrument-metrics span { display: grid; gap: 4px; }
.trs-instrument-metrics b { color: var(--el-text-color-primary); font-size: 13px; }
.trs-instrument-metrics span:nth-child(3) b { color: var(--el-color-primary); }
.trs-workbench-summary { display: contents; }
.trs-workbench-summary.is-binding-summary {
  display: flex;
  flex-direction: column;
}
.trs-binding-workspace .trs-order-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto minmax(180px, 1fr);
  gap: 8px;
  padding: 8px;
}
.is-binding-summary .trs-customer-summary,
.is-binding-summary .trs-binding-deal-panel {
  border: 0;
  border-radius: 0;
}
.is-binding-summary .trs-customer-summary { border-block-end: 1px solid var(--el-border-color-lighter); }
.is-binding-summary :is(.trs-customer-summary, .trs-binding-deal-panel) > header { min-height: 40px; }
.trs-binding-workspace .trs-customer-summary,
.trs-binding-workspace .trs-summary-panels,
.trs-binding-workspace .trs-split-details { margin: 0; }
 .trs-binding-workspace .trs-customer-deal-editor,
.trs-binding-workspace .trs-deal-actions.is-editing {
  width: 100%;
  max-width: 480px;
  box-sizing: border-box;
}
.trs-binding-workspace :is(.trs-customer-deal-editor-head, .trs-customer-deal-editor-row) {
  grid-template-columns: repeat(2, minmax(0, 1fr)) 28px;
}
.trs-binding-workspace .trs-summary-panels { grid-template-columns: minmax(0, 1fr); min-height: 0; }
.trs-binding-workspace .trs-customer-summary > div { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.trs-binding-workspace .trs-customer-summary dd { overflow-wrap: anywhere; white-space: normal; }

.trs-binding-workspace .trs-customer-summary dl:last-child dd { font-weight: 600; }
.trs-binding-account { display: flex; align-items: center; gap: 8px; padding: 10px 12px 0; }
.trs-binding-account > span { color: var(--el-text-color-secondary); }
.trs-binding-account .el-select { width: 240px; min-width: 0; }
.trs-binding-deal-panel > header { gap: 8px; }
.trs-binding-deal-panel .trs-binding-add-record {
  --el-button-bg-color: #2b2f35;
  --el-button-border-color: #4a4f58;
  --el-button-text-color: #c8ced7;
  --el-button-hover-bg-color: #353026;
  --el-button-hover-border-color: #bb984a;
  --el-button-hover-text-color: #e1c36f;
  --el-button-disabled-bg-color: #25282c;
  --el-button-disabled-border-color: #363a40;
  --el-button-disabled-text-color: #6a717b;
}
.trs-binding-deal-panel > header h3 { min-width: 0; }
.trs-binding-record-count { margin-inline-start: 4px; color: var(--el-text-color-secondary); font-weight: 400; white-space: nowrap; }
.trs-binding-edit-price { padding: 0; border: 0; background: transparent; cursor: pointer; }
.trs-binding-edit-price:hover { color: var(--el-color-primary); }
.trs-binding-workspace .trs-split-details { grid-column: 1 / -1; min-height: 180px; }
.trs-binding-workspace .trs-split-details > header { flex-wrap: wrap; padding-block: 6px; }
.trs-binding-progress { justify-content: flex-end; margin-inline-start: auto; flex-wrap: wrap; }
.trs-binding-progress .el-progress { width: 64px; }
@container (max-width: 900px) {
  .trs-binding-workspace .trs-customer-summary > div { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (max-width: 590px) {
  .trs-binding-workspace .trs-customer-summary > div { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 590px) {
  .trs-binding-workspace .trs-my-orders-workspace {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(120px, 25%) minmax(0, 1fr);
  }
}

/* 待绑定工作区按客户信息和成交录入并排组织，窄空间自动改为上下排列。 */
.trs-workbench-summary.is-binding-summary {
  display: grid;
  grid-template-columns: minmax(240px, 2fr) minmax(320px, 3fr);
  align-items: stretch;
}
.is-binding-summary .trs-customer-summary {
  border-block-end: 0;
  border-inline-end: 1px solid var(--el-border-color-lighter);
}
.trs-binding-workspace .trs-customer-summary > div {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.trs-binding-workspace .trs-customer-deal-editor,
.trs-binding-workspace .trs-deal-actions.is-editing { max-width: none; }
.trs-instrument-overview {
  display: grid;
  grid-template-columns: minmax(200px, 1fr) minmax(260px, 1.5fr) 150px;
  gap: 8px 16px;
  align-items: center;
}
.trs-instrument-identity { align-content: center; }
.trs-instrument-metrics { margin-top: 0; gap: 14px; }
@container (max-width: 750px) {
  .trs-workbench-summary.is-binding-summary { grid-template-columns: minmax(0, 1fr); }
  .is-binding-summary .trs-customer-summary {
    border-inline-end: 0;
    border-block-end: 1px solid var(--el-border-color-lighter);
  }
}

.trs-order-index-list .trs-binding-order-title { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.trs-order-index-list .trs-binding-order-title b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trs-binding-order-code { color: var(--el-text-color-secondary); font-size: 11px; white-space: nowrap; }
.trs-binding-order-customer { color: var(--el-text-color-regular); font-size: 11px; }
.trs-instrument-overview {
  grid-template-columns: minmax(200px, 260px) minmax(0, 340px);
  gap: 12px;
  align-items: center;
  justify-content: start;
}
.trs-instrument-identity { display: grid; gap: 6px; min-width: 0; }
.trs-instrument-name, .trs-instrument-order { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.trs-instrument-order { margin: 0; align-items: center; gap: 6px; }
.trs-instrument-order .trs-type-tag.is-buy { background: var(--ft-color-buy); color: #fff; }
.trs-instrument-order .trs-type-tag.is-sell { background: var(--ft-color-sell); color: #fff; }
.trs-instrument-order .trs-type-tag:is(.is-open, .is-close) { background: transparent; border: 1px solid currentColor; padding-inline: 5px; }
.trs-instrument-order .trs-type-tag.is-open { color: var(--ft-color-up); }
.trs-instrument-order .trs-type-tag.is-close { color: var(--ft-color-down); }
.trs-instrument-metrics { justify-content: flex-start; gap: 40px; margin: 0; }
.trs-binding-workspace .trs-customer-summary > div { display: grid; grid-template-columns: minmax(0, 1fr); gap: 7px; padding: 10px 12px 12px; min-height: 0; }
.trs-binding-workspace .trs-customer-summary dl { display: grid; grid-template-columns: 100px minmax(0, 1fr); align-items: baseline; gap: 8px; }
.trs-binding-workspace .trs-customer-summary dt, .trs-binding-workspace .trs-customer-summary dd { margin: 0; }
@container (max-width: 900px) {
  .trs-instrument-overview { grid-template-columns: minmax(160px, 1fr) minmax(200px, 1fr); }
}
@container (max-width: 590px) {
  .trs-instrument-overview { grid-template-columns: minmax(0, 1fr); }
}

.trs-binding-workspace .trs-order-index-list > .trs-binding-order-card {
  gap: 7px;
  min-height: 0;
  padding: 9px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 5px;
}
.trs-binding-workspace .trs-order-index-list > .trs-binding-order-card[aria-current="true"] {
  border-color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 12%, var(--el-bg-color));
  box-shadow: none;
}
.trs-binding-order-card[aria-current="true"] .trs-binding-order-title b {
  color: var(--el-color-primary-light-3);
}
.trs-binding-order-quantity {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-secondary);
  font-size: 11px;
}
.trs-binding-order-quantity b {
  color: var(--el-text-color-primary);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.trs-binding-order-card[aria-current="true"] .trs-binding-order-quantity b {
  color: var(--el-color-primary-light-3);
}
.trs-binding-order-customer { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.trs-binding-order-customer > span { flex: none; color: var(--el-text-color-secondary); }
.trs-order-index-list .trs-binding-order-customer > b {
  min-width: 0;
  color: var(--el-text-color-regular);
  font-size: 11px;
  font-weight: 400;
}
.trs-binding-account .el-select { flex: 0 1 200px; width: 200px; max-width: 100%; }
.trs-binding-workspace .trs-customer-summary > div {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
}
.trs-binding-workspace .trs-customer-summary dl { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; min-width: 0; }
.trs-binding-workspace .trs-customer-asset dd { font-weight: 600; }

/* 明细表铺满卡片，首列内容与标题保持同一左边距。 */
.trs-binding-workspace .trs-split-details > :deep(.instruction-detail-table) {
  margin-inline-start: 0;
  inline-size: 100%;
}
.trs-binding-workspace .trs-split-details > :deep(.instruction-detail-table .el-table__cell.is-left:first-child > .cell) {
  padding-inline-start: 12px;
}
</style>

<style>
.binding-account-popper .el-select-dropdown__item { font-size: 12px; }
</style>
