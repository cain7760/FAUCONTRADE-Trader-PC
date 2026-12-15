import { computed, ref } from 'vue'
import { accounts, positions } from './fixtures'

export const demoEquityCustomer = Object.freeze({ customer: 'Kevin_292933', customerCode: 'CUS-001024' })

export const poolOrders = ref([
  { id: 'pool-001', customer: 'Kevin_292933', customerCode: 'CUS-001024', account: 'TRS_T0 - 自营一号', tradeType: '新单', standard: '标准', underlying: '平安银行', direction: '买入', attribute: '开仓', price: '11.78', quantity: '100 万', amount: '10,000,000.00 CNY', submittedAt: '2026-09-22 09:36:12', orderNo: 'HT202609220001', status: 'pending', riskTag: 'approved' },
  { id: 'pool-002', customer: 'Olivia_102484', customerCode: 'CUS-001138', account: 'TRS_T0 - 自营一号', tradeType: '新单', standard: '标准', underlying: '晶澳科技', direction: '卖出', attribute: '平仓', price: '6.92', quantity: '80 万', amount: '8,000,000.00 CNY', submittedAt: '2026-09-22 09:41:06', orderNo: 'HT202609220002', status: 'pending' },
  { id: 'pool-003', customer: 'Ethan_843701', customerCode: 'CUS-001516', account: 'TRS_T1 - 自营二号', tradeType: '改单', standard: '标准', underlying: '天海防务', direction: '买入', attribute: '开仓', price: '6.39', quantity: '50 万', amount: '5,000,000.00 CNY', submittedAt: '2026-09-22 09:48:24', orderNo: 'HT202609220003', status: 'pending', riskTag: 'rejected' },
  { id: 'pool-004', customer: 'Sophia_591620', customerCode: 'CUS-001882', account: 'TRS_T1 - 自营二号', tradeType: '撤单', standard: '非标', underlying: '中证红利低波指数收益互换', direction: '卖出', attribute: '平仓', price: '9,672.40', quantity: '30 万', amount: '3,000,000.00 CNY', submittedAt: '2026-09-22 09:56:40', orderNo: 'HT202609220004', status: 'processing', handler: 'Kevin Zhang', processedAt: '2026-09-22 10:02:14' },
  { id: 'pool-005', customer: 'Liam_308416', customerCode: 'CUS-000946', account: 'TRS_T0 - 自营一号', tradeType: '新单', standard: '标准', underlying: '招商银行', direction: '买入', attribute: '开仓', price: '38.85', quantity: '60 万', amount: '6,000,000.00 CNY', submittedAt: '2026-09-21 15:14:28', orderNo: 'HT202609210028', status: 'processed', handler: 'Kevin Zhang', processedAt: '2026-09-21 15:32:48' },
  { id: 'pool-006', customer: 'Ava_774209', customerCode: 'CUS-002084', account: 'TRS_T2 - 自营三号', tradeType: '新单', standard: '标准', underlying: '贵州茅台', direction: '买入', attribute: '开仓', price: '1456.00', quantity: '100 万', amount: '1,456,000.00 CNY', submittedAt: '2026-09-22 10:06:18', orderNo: 'HT202609220005', status: 'pending' },
  { id: 'pool-007', customer: 'Noah_663845', customerCode: 'CUS-002249', account: 'TRS_T0 - 自营一号', tradeType: '新单', standard: '标准', underlying: '万科 A', direction: '卖出', attribute: '平仓', price: '3.27', quantity: '100 万', amount: '12,000,000.00 CNY', submittedAt: '2026-09-22 10:12:36', orderNo: 'HT202609220006', status: 'pending' },
  { id: 'pool-008', customer: 'Emma_420918', customerCode: 'CUS-002376', account: 'TRS_T1 - 自营二号', tradeType: '改单', standard: '标准', underlying: '中信证券', direction: '买入', attribute: '开仓', price: '26.48', quantity: '70 万', amount: '7,000,000.00 CNY', submittedAt: '2026-09-22 10:18:04', orderNo: 'HT202609220007', status: 'pending' },
  { id: 'pool-009', customer: 'Lucas_857340', customerCode: 'CUS-002451', account: 'TRS_T2 - 自营三号', tradeType: '新单', standard: '标准', underlying: '宁德时代', direction: '买入', attribute: '开仓', price: '186.32', quantity: '20 万', amount: '2,000,000.00 CNY', submittedAt: '2026-09-22 10:25:43', orderNo: 'HT202609220008', status: 'pending' },
  { id: 'pool-010', customer: 'Mia_184276', customerCode: 'CUS-002684', account: 'TRS_T0 - 自营一号', tradeType: '新单', standard: '标准', underlying: '中国平安', direction: '卖出', attribute: '平仓', price: '48.56', quantity: '90 万', amount: '9,000,000.00 CNY', submittedAt: '2026-09-22 10:31:16', orderNo: 'HT202609220009', status: 'pending' },
  { id: 'pool-011', customer: 'Leo_530192', customerCode: 'CUS-002729', account: 'TRS_T1 - 自营二号', tradeType: '撤单', standard: '标准', underlying: '长江电力', direction: '买入', attribute: '开仓', price: '28.34', quantity: '60 万', amount: '6,000,000.00 CNY', submittedAt: '2026-09-22 10:36:50', orderNo: 'HT202609220010', status: 'pending' },
  { id: 'pool-012', customer: 'Ivy_949601', customerCode: 'CUS-002834', account: 'TRS_T2 - 自营三号', tradeType: '新单', standard: '标准', underlying: '比亚迪', direction: '买入', attribute: '开仓', price: '245.80', quantity: '30 万', amount: '3,000,000.00 CNY', submittedAt: '2026-09-22 10:42:08', orderNo: 'HT202609220011', status: 'pending' },
  { id: 'pool-013', customer: 'Owen_271860', customerCode: 'CUS-002905', account: 'TRS_T1 - 自营二号', tradeType: '改单', standard: '标准', underlying: '深华发 A', direction: '卖出', attribute: '平仓', price: '13.70', quantity: '40 万', amount: '4,000,000.00 CNY', submittedAt: '2026-09-22 10:46:22', orderNo: 'HT202609220012', status: 'processing', handler: 'Kevin Zhang', processedAt: '2026-09-22 10:49:08' },
])

export const demoHtOrders = ref(null)
export const instructionBindingOrders = ref([])
export const releasedBindingOrders = ref([])
export const demoHtExceptionOrders = ref([])
export const claimedHtOrders = ref([])
export const placedTrsOrders = ref([])
export const releasedHtDeals = ref([])

export function exceptionOrderSources(instructions) {
  const htOrders = [...(demoHtOrders.value ?? []), ...claimedHtOrders.value, ...demoHtExceptionOrders.value]
  return [
    ...instructions.filter(row => row.exceptionStage === 'pending' || row.exceptionStage === 'done'),
    ...htOrders.filter(row => !row.bindingSample && (row.status === 'exceptionPending' || row.status === 'exceptionClosed')),
  ]
}

export function exceptionStageOf(order) {
  return order.exceptionStage ?? (order.status === 'exceptionClosed' ? 'done' : 'pending')
}

export function instructionCustomerOrders() {
  return [
    ...claimedHtOrders.value, ...(demoHtOrders.value ?? []), ...demoHtExceptionOrders.value,
    ...poolOrders.value, ...traderHtOrders.value, ...instructionBindingOrders.value, ...releasedBindingOrders.value,
  ]
}

export function findInstructionSourceOrder(order, customerOrders = instructionCustomerOrders()) {
  const sourceId = order.sourceHtOrderId ?? placedTrsOrders.value.find(item => item.order.id === order.id)?.sourceOrderId
  return customerOrders.find(item => item.id === sourceId)
    ?? customerOrders.find(item => item.sourceOrderId === order.id)
}

let bindingDealSequence = 0
export function issueBindingDealNo(order) {
  const prefix = `CJ${String(order.orderNo || order.id).replace(/\D/g, '').slice(-8)}`
  const issued = new Set([
    ...[demoHtOrders, claimedHtOrders, instructionBindingOrders, releasedBindingOrders, demoHtExceptionOrders]
      .flatMap(source => (source.value || []).flatMap(item => (item.dealRecords || []).map(deal => deal.dealNo))),
    ...releasedHtDeals.value.map(deal => deal.dealNo),
  ])
  let dealNo
  do {
    dealNo = `${prefix}-${String(++bindingDealSequence).padStart(3, '0')}`
  } while (issued.has(dealNo))
  return dealNo
}

export function releaseHtDeal(order, deal) {
  releasedHtDeals.value.push({
    sourceOrderId: order.id,
    systemOrderId: deal.systemOrderId,
    dealNo: deal.dealNo,
    price: deal.price,
    quantity: deal.quantity,
    code: order.code,
    underlying: order.underlying,
    direction: order.direction,
    account: order.account,
  })
}

export function consumeReleasedHtDeals(order, records, matchOrder = false) {
  if (!releasedHtDeals.value.some(deal => deal.sourceOrderId === order.id)) return
  const addedQuantities = new Map()
  const keyFor = deal => matchOrder ? order.id : deal.dealNo
  for (const deal of order.dealRecords || []) {
    const key = keyFor(deal)
    addedQuantities.set(key, (addedQuantities.get(key) || 0) - deal.quantity)
  }
  for (const deal of records) {
    const key = keyFor(deal)
    addedQuantities.set(key, (addedQuantities.get(key) || 0) + deal.quantity)
  }
  releasedHtDeals.value = releasedHtDeals.value.flatMap(deal => {
    const key = keyFor(deal)
    const added = addedQuantities.get(key) || 0
    if (deal.sourceOrderId !== order.id || added <= 0) return [deal]
    const consumed = Math.min(deal.quantity, added)
    addedQuantities.set(key, added - consumed)
    const remaining = Number((deal.quantity - consumed).toFixed(8))
    return remaining > 0 ? [{ ...deal, quantity: remaining }] : []
  })
}

export function recordPlacedTrsOrder(payload) {
  if (!payload?.sourceOrderId || !payload.order?.id) return
  if (placedTrsOrders.value.some(item => item.order.id === payload.order.id)) return
  placedTrsOrders.value.push(payload)
}

export const traderHtOrders = ref([
  ...poolOrders.value.filter(order => order.status !== 'pending').map(order => ({ ...order, id: `trader-${order.id}` })),
])

export const processingHtOrderCount = computed(() => traderHtOrders.value.filter(order => order.status === 'processing').length)

poolOrders.value = poolOrders.value.filter(order => order.status === 'pending')

const claimedCustomerNames = ['Kevin_292933', 'Olivia_102484', 'Ethan_843701']

function formatAmount(value) {
  return `${Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CNY`
}

function formatQuantity(value) {
  return `${Number(value || 0).toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 股`
}

export function requeueCancelledBinding(order, filledOrders, timestamp) {
  const id = `binding-release-${order.id}`
  if (!filledOrders.length || releasedBindingOrders.value.some(item => item.id === id)) return false

  const quantity = filledOrders.reduce((total, line) => total + Number(line.filledQuantity ?? line.quantity), 0)
  const amount = filledOrders.reduce((total, line) => total + Number(line.filledPrice ?? line.price) * Number(line.filledQuantity ?? line.quantity), 0)
  if (!Number.isFinite(quantity) || quantity <= 0) return false

  const account = order.bindingSourceCustomer?.account || order.account
  releasedBindingOrders.value.unshift({
    id, orderNo: `${order.orderNo}-R`, status: 'dealAllocationPending', isInstructionBinding: true,
    underlying: order.underlying, code: order.code, direction: order.direction, attribute: order.attribute,
    standard: order.standard, tradeType: order.tradeType || '新单', account,
    customer: '--', customerCode: '', price: order.price, quantity: formatQuantity(quantity), quantityValue: quantity,
    amount: formatAmount(amount), amountValue: amount, orderValueMode: 'quantity', submittedAt: timestamp,
    remark: `订单 ${order.orderNo} 取消交易，原始成交退回待绑定。`,
    dealRecords: [],
    systemOrders: filledOrders.map((line, index) => ({
      ...line, id: `${id}-system-${index + 1}`, deal: line.deal ? { ...line.deal } : undefined,
    })),
    history: [{ label: '退回待绑定', at: timestamp, detail: `原订单 ${order.orderNo} 已取消交易。` }],
  })
  return true
}

export function queueInstructionBinding(order, customerCode) {
  const id = `instruction-binding-${order.id}`
  if (instructionBindingOrders.value.some(item => item.id === id)) return false
  const account = accounts.find(item => item.id === order.account)
  const accountLabel = account ? `${account.id} - ${account.name}` : order.account
  const demoCustomer = order.demoAllocationCustomer?.customerCode === customerCode ? order.demoAllocationCustomer : null
  const customer = [...(demoHtOrders.value ?? []), ...claimedHtOrders.value, ...poolOrders.value]
    .find(item => customerCode && item.customerCode === customerCode) || demoCustomer
  const isAmount = order.inputAmount != null
  instructionBindingOrders.value.unshift({
    id, sourceOrderId: order.id, status: 'dealAllocationPending', isInstructionBinding: true,
    customer: customer?.customer || '--', customerCode,
    customerFramework: customer?.customerFramework, assets: customer?.assets, available: customer?.available,
    account: accountLabel, tradeType: '新单', standard: order.isManual ? '非标' : '标准',
    underlying: order.name, code: `${order.code}.${order.market || 'SZ'}`, orderNo: order.orderNo, submittedAt: order.orderTime,
    direction: order.side === 'sell' ? '卖出' : '买入', attribute: order.openClose === '平' ? '平仓' : '开仓',
    price: order.price == null ? '--' : Number(order.price).toFixed(2),
    quantity: formatQuantity(order.quantity), quantityValue: order.quantity,
    amount: formatAmount(order.inputAmount ?? order.estimate), amountValue: order.inputAmount ?? order.estimate,
    orderValueMode: isAmount ? 'amount' : 'quantity', remark: order.orderRemark || '由指令取消交易转入待绑定成交。',
    dealRecords: [], history: [],
    get systemOrders() {
      const quantity = Number(order.filledQuantity || 0)
      if (quantity <= 0 || order.filledPrice == null) return []
      return [{
        id: `${order.id}-source-fill`, counterparty: order.brokerAccountLabel, executionChannel: order.executionChannel,
        account: accountLabel, orderType: order.type, price: order.price ?? order.filledPrice,
        quantity: order.quantity, filledQuantity: quantity, inputAmount: order.inputAmount, orderValueMode: isAmount ? 'amount' : 'quantity',
        side: order.side, strategy: order.algorithm, orderStatus: '已成交',
        deal: { nominalPrincipal: formatAmount(quantity * order.filledPrice), counterpartyQuantity: formatQuantity(quantity) },
      }]
    },
  })
  return true
}

// The equity workspace has no separate client selector, so manual orders are attributed
// to the signed-in demo client until a customer identity is supplied by the order API.
export function addManualEquityOrderToPool(order) {
  if (order?.executionType !== 'highTouch') return
  const isAmountOrder = order.inputAmount !== null && order.inputAmount !== undefined
  const quantity = Number(order.quantity || 0)
  const amount = Number(isAmountOrder ? order.inputAmount : order.estimate || 0)
  const position = positions.find(item => item.code === order.code)
  const account = accounts.find(item => item.id === order.account)
  const submittedAt = new Date().toLocaleString('sv-SE', { hour12: false }).replace('T', ' ')

  const poolOrder = {
    id: `equity-manual-${order.id}`,
    sourceOrderId: order.id,
    executionChannel: order.executionChannel,
    ...demoEquityCustomer,
    customerFramework: order.frameworkName,
    account: account ? `${account.id} - ${account.name}` : (order.account || '--'),
    tradeType: '新单',
    underlying: order.name,
    code: `${order.code}.${order.market || position?.market || 'SZ'}`,
    standard: position || order.isManual === false ? '标准' : '非标',
    status: 'pending',
    direction: order.side === 'sell' ? '卖出' : '买入',
    attribute: order.openClose === '平' ? '平仓' : '开仓',
    price: order.type === 'market' ? '--' : Number(order.price || 0).toFixed(2),
    quantity: formatQuantity(quantity),
    amount: formatAmount(amount),
    orderNo: order.orderNo,
    submittedAt,
    remark: order.note || `来自权益交易手工单 ${order.orderNo}。`,
  }
  const existingIndex = poolOrders.value.findIndex(item => item.sourceOrderId === order.id)
  if (existingIndex >= 0) poolOrders.value.splice(existingIndex, 1, poolOrder)
  else poolOrders.value.unshift(poolOrder)
}

export function movePoolOrdersToTrader(ids, details = {}) {
  const claimed = poolOrders.value.filter(order => ids.includes(order.id))
  if (!claimed.length) return []
  traderHtOrders.value.push(...claimed.map(order => ({
    ...order,
    id: `trader-${order.id}`,
    status: details.status || 'processing',
    handler: details.handler || 'Kevin Zhang',
    processedAt: details.processedAt || '2026-09-22 10:08:20',
    ...details,
  })))
  poolOrders.value = poolOrders.value.filter(order => !ids.includes(order.id))
  return claimed
}

export function claimPoolOrders(ids) {
  const claimed = movePoolOrdersToTrader(ids)
  if (!claimed.length) return

  claimedHtOrders.value.push(...claimed.map((order, index) => {
    const holding = positions[(claimedHtOrders.value.length + index) % positions.length]
    const automaticStatus = order.tradeType === '改单'
      ? (order.riskTag === 'rejected' ? 'amendFailed' : 'amendCompleted')
      : order.tradeType === '撤单' ? 'cancelled' : 'orderPending'
    const automaticResult = order.tradeType === '改单'
      ? order.riskTag === 'rejected'
        ? '风控校验未通过，改单已自动失败并转入已办。'
        : '系统已自动完成客户改单，并转入已办。'
      : order.tradeType === '撤单'
        ? '系统已自动完成客户撤单，并转入已办。'
        : undefined
    const traderOrder = traderHtOrders.value.find(item => item.id === `trader-${order.id}`)
    if (traderOrder && automaticResult) Object.assign(traderOrder, { status: automaticStatus, processedAt: '2026-09-22 10:08:20' })
    return {
      ...order,
      id: `claimed-${order.id}`,
      traderOrderId: `trader-${order.id}`,
      customer: claimedCustomerNames[(claimedHtOrders.value.length + index) % claimedCustomerNames.length],
      underlying: holding.name,
      code: `${holding.code}.${holding.market}`,
      price: holding.price.toFixed(2),
      status: automaticStatus,
      request: automaticResult,
      remark: automaticResult || '已从订单池认领，等待交易员处理。',
      processedAt: automaticResult ? '2026-09-22 10:08:20' : undefined,
      history: [{ label: automaticResult ? '系统自动处理' : '订单认领', at: '2026-09-22 10:08:20', detail: automaticResult || '交易员已从订单池认领。' }],
      assets: '128,560,000.00 CNY',
      available: '46,250,000.00 CNY',
    }
  }))
}

export function returnHtOrderToPool(order) {
  if (!order?.orderNo) return false
  const poolOrder = {
    id: String(order.id || '').replace(/^claimed-/, '') || `returned-${order.orderNo}`,
    customer: order.customer,
    customerCode: order.customerCode,
    account: order.account,
    tradeType: '新单',
    standard: order.standard,
    underlying: order.underlying,
    code: order.code,
    direction: order.direction,
    attribute: order.attribute,
    price: order.price,
    quantity: order.quantity,
    amount: order.amount,
    submittedAt: order.submittedAt,
    orderNo: order.orderNo,
    riskTag: order.riskTag,
    status: 'pending',
  }
  const existingIndex = poolOrders.value.findIndex(item => item.orderNo === order.orderNo)
  if (existingIndex >= 0) poolOrders.value.splice(existingIndex, 1, { ...poolOrders.value[existingIndex], ...poolOrder })
  else poolOrders.value.unshift(poolOrder)
  claimedHtOrders.value = claimedHtOrders.value.filter(item => item.id !== order.id)
  traderHtOrders.value = traderHtOrders.value.filter(item => item.id !== order.traderOrderId)
  return true
}
