import { executionDurationMinutes } from '../../domain/orders/executionSchedule.js'
import { isValidPovDuration, povParametersError, povOrderTimeError, resolvePovExecutionTime, povExecutionTimeError, povParticipationError } from '../../domain/orders/povSchedule.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as vue from 'vue'
import * as marketRules from './orderMarketRules.js'
import { executionChannelFor } from './executionChannel.js'
import { defaultAlgorithmForMarket } from './orderAlgorithmDefaults.js'

// 直接执行真实 SFC setup，替代展示层依赖，覆盖初始化、市场切换及提交门禁。
function setup(file, props, events = [], environment = {}) {
  const { descriptor } = parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
  const script = compileScript(descriptor, { id: 'market-rules-test' }).content
  const imports = { povParticipationError, povExecutionTimeError: (symbol, range) => povExecutionTimeError(symbol, range, new Date('2026-11-12T10:00:00+08:00')), tradingTimeErrorKey: 'faucon-demo-trading-time-error', isValidPovDuration, povParametersError: (symbol, params, _now, required) => povParametersError(symbol, params, new Date('2026-11-12T10:00:00+08:00'), required), povOrderTimeError: order => povOrderTimeError(order, new Date('2026-11-12T10:00:00+08:00')), resolvePovExecutionTime, executionDurationMinutes, InstrumentSearchHistory: {}, ExecutionChannelField: {}, executionChannelFor, ExecutionTimeRange: {}, ExecutionAlgorithmTabs: {}, PovDeadline: {}, ...vue, ...marketRules, defaultAlgorithmForMarket, ArrowDown: {}, ArrowUp: {}, CircleClose: {}, InfoFilled: {},
    ElMessage: { error: message => events.push(['error', message]), success() {} },
    money: String, number: String, formatPrice: String, globalTradingConfig: {}, useDialogShortcuts() {},
    BaseDialog: {}, PositionOrderDialog: {}, OrderContextOverview: {}, inject: (_key, fallback) => fallback, ...environment }
  const component = new Function(...Object.keys(imports), script.replace(/^import .*$/gm, '').replace('export default', 'return'))(...Object.values(imports))
  return component.setup(props, { expose() {}, emit: (...args) => events.push(args) })
}
const a = { code: '000001', market: 'SZ', name: '平安银行', price: 12, available: 1000, lotSize: 100 }
const hk = { code: '00700', market: 'HK', name: '腾讯控股', price: 320, available: 1000, lotSize: 100 }
const account = { id: 'TZS_T0', cash: 1000000 }
function propsFor(symbol = a) {
  return vue.reactive({ symbol, account, instruments: [a, hk], accounts: [account], counterparties: [], brokerAccounts: [], initialOrder: null })
}
test('下单、平仓及追单切换市价与限价后保留手输数量并更新参考价格', async () => {
  for (const [executionType, closeMode, sourceOrderSide] of [
    ['lowTouch', false, undefined], ['highTouch', false, undefined],
    ['lowTouch', true, 'sell'], ['lowTouch', false, 'buy'],
  ]) {
    const scope = vue.effectScope()
    try {
      const props = propsFor()
      props.closeMode = closeMode
      props.initialOrder = { executionType, sourceOrderSide, type: 'limit', price: 13, quantity: 100, algorithm: 'DMA' }
      const form = scope.run(() => setup('./components/OrderTicket.vue', props))
      form.quantity.value = 800
      await vue.nextTick()
      form.orderType.value = 'market'
      await vue.nextTick()
      assert.equal(form.quantity.value, 800)
      assert.equal(form.estimatedPrice.value, a.price)
      form.orderType.value = 'limit'
      await vue.nextTick()
      assert.equal(form.quantity.value, 800)
      assert.equal(form.estimatedPrice.value, 13)
      form.orderType.value = 'market'
      await vue.nextTick()
      props.quote = { price: 12.5 }
      await vue.nextTick()
      assert.equal(form.orderType.value, 'limit')
      assert.equal(form.quantity.value, 800)
      assert.equal(form.estimatedPrice.value, 12.5)
    } finally {
      scope.stop()
    }
  }
})
test('限价与市价切换保留百分比和限价金额，主动切换规模模式时清空', async t => {
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const form = scope.run(() => setup('./components/OrderTicket.vue', propsFor()))
  form.price.value = 12.34
  await vue.nextTick()
  form.quantityMode.value = 'amount'
  await vue.nextTick()
  form.displayedAmount.value = 24000
  form.orderType.value = 'market'
  await vue.nextTick()
  assert.equal(form.visibleQuantityMode.value, 'quantity')
  assert.equal(form.buyShares.value, 0)
  form.orderType.value = 'limit'
  await vue.nextTick()
  assert.equal(form.visibleQuantityMode.value, 'amount')
  assert.equal(form.displayedAmount.value, 24000)
  assert.equal(form.price.value, 12.34)

  form.quantityMode.value = 'quantity'
  await vue.nextTick()
  assert.equal(form.displayedAmount.value, undefined)
  form.size(37)
  for (const type of ['market', 'limit']) {
    form.orderType.value = type
    await vue.nextTick()
    assert.equal(form.usesPercentage.value, true)
    assert.equal(form.fraction.value, 37)
    assert.equal(form.sellShares.value, 300)
  }
  form.quantityMode.value = 'amount'
  await vue.nextTick()
  assert.equal(form.fraction.value, 0)
  assert.equal(form.quantity.value, undefined)
  assert.equal(form.displayedAmount.value, undefined)
  assert.equal(form.price.value, 12.34)
})
test('真实下单组件：A股市价切到港股自动限价，回切保留限价且恢复市价能力', async () => {
  const scope = vue.effectScope()
  const props = propsFor()
  const form = scope.run(() => setup('./components/OrderTicket.vue', props))
  form.orderType.value = 'market'; await vue.nextTick()
  assert.equal(form.marketOrderAllowed.value, true)
  props.symbol = hk; await vue.nextTick()
  assert.equal(form.orderType.value, 'limit'); assert.equal(form.price.value, 320)
  assert.equal(form.marketOrderAllowed.value, false)
  assert.equal(form.ticketCurrency.value, 'HKD')
  form.quantity.value = 100; await vue.nextTick(); form.preview('buy')
  assert.equal(form.snapshot.value.market, 'HK'); assert.equal(form.snapshot.value.currency, 'HKD')
  assert.equal(form.snapshot.value.isManual, false)
  assert.equal(form.symbols.value.some(row => row.code === hk.code), true)
  form.symbolMarket.value = 'HK'
  assert.deepEqual(form.symbols.value.map(row => row.code), [hk.code])
  props.symbol = a; await vue.nextTick()
  assert.equal(form.orderType.value, 'limit'); assert.equal(form.marketOrderAllowed.value, true)
  form.selectedManualInstrument.value = { ...hk, isManual: true }
  form.orderType.value = 'market'; await vue.nextTick()
  assert.equal(form.orderType.value, 'limit'); assert.equal(form.marketOrderAllowed.value, false)
  scope.stop()
})
test('真实下单组件：港股历史市价不残留，确认时也拒绝非法市价快照', () => {
  const scope = vue.effectScope(), events = []
  const props = propsFor(hk)
  props.initialOrder = { type: 'market', price: null, quantity: 100 }
  const form = scope.run(() => setup('./components/OrderTicket.vue', props, events))
  assert.equal(form.orderType.value, 'limit'); assert.equal(form.canBuy.value, false)
  form.snapshot.value = { ...hk, type: 'market' }; form.submit()
  assert.equal(events.some(([name]) => name === 'order'), false)
  assert.match(events[0][1], /港股仅支持限价/)
  scope.stop()
})
test('真实改单组件：港股只限价且缺失限价时不可提交，其他市场不受影响', async () => {
  const scope = vue.effectScope()
  const props = vue.reactive({ symbol: hk, account, brokerAccounts: [], order: { ...hk, id: 'hk', type: 'market', side: 'buy', quantity: 100, price: null, filledQuantity: 0 } })
  const form = scope.run(() => setup('./components/AmendOrderDialog.vue', props))
  assert.equal(form.orderType.value, 'limit'); assert.equal(form.marketOrderAllowed.value, false)
  assert.equal(form.canSubmit.value, false)
  form.price.value = 320; await vue.nextTick()
  assert.equal(form.canSubmit.value, true)
  props.symbol = a; props.order = { ...a, type: 'market', side: 'buy', quantity: 100, price: null }
  await vue.nextTick()
  assert.equal(form.marketOrderAllowed.value, true); assert.equal(form.orderType.value, 'market')
  scope.stop()
})


test('普通下单和平仓共用票据、改单均限制6小时30分，确认配置及提交均校验', async () => {
  const scope = vue.effectScope()
  const ticket = scope.run(() => setup('./components/OrderTicket.vue', propsFor()))
  ticket.algorithm.value = 'POV'
  ticket.openAlgorithmConfig()
  ticket.draftPovExecutionTime.value = ['11:00', '14:00']
  ticket.confirmAlgorithmConfig()
  assert.equal(ticket.povHours.value, 3)
  assert.equal(ticket.povMinutes.value, 0)
  assert.deepEqual(ticket.povExecutionTime.value, ['11:00', '14:00'])
  assert.equal(ticket.draftPovParameterError.value, '')
  ticket.draftPovExecutionTime.value = ['14:00', '13:00']
  assert.match(ticket.draftPovParameterError.value, /晚于/)
  ticket.confirmAlgorithmConfig()
  assert.deepEqual(ticket.povExecutionTime.value, ['11:00', '14:00'])
  ticket.price.value = 12
  ticket.quantity.value = 100
  ticket.preview('buy')
  assert.deepEqual(ticket.snapshot.value.algorithmParams.executionTime, ['11:00', '14:00'])
  ticket.draftPovExecutionTime.value = ['10:10', '10:20']
  ticket.cancelAlgorithmConfig()
  assert.deepEqual(ticket.povExecutionTime.value, ['11:00', '14:00'])
  const amend = scope.run(() => setup('./components/AmendOrderDialog.vue', vue.reactive({ symbol: a, account, brokerAccounts: [], order: { ...a, id: 'one', type: 'limit', side: 'buy', quantity: 100, price: 12, filledQuantity: 0, algorithm: 'POV', algorithmParams: {hours:7, minutes:0, participation:10} } })))
  assert.equal(amend.povInvalid.value, true)
  assert.equal(amend.canSubmit.value, false)
  scope.stop()
})


test('部成改单按原订单总量回填，输入和滑块不累加已成数量', async () => {
  const scope = vue.effectScope(), events = []
  const order = { ...a, id: 'part-filled-total', type: 'limit', side: 'sell', quantity: 2000000, price: 12, filledQuantity: 1000000, algorithm: 'DMA' }
  const props = vue.reactive({ symbol: a, account, brokerAccounts: [], order })
  const form = scope.run(() => setup('./components/AmendOrderDialog.vue', props, events))
  assert.equal(form.displayedQuantity.value, 2000000)
  assert.equal(form.maximumQuantity.value, 2000000)
  assert.equal(form.sliderFraction.value, 100)
  assert.equal(form.changed.value, false)
  form.price.value = 12.01; await vue.nextTick()
  assert.equal(form.displayedQuantity.value, 2000000)
  form.displayedQuantity.value = 1500000
  assert.equal(form.nextQuantity.value, 1500000)
  form.unit.value = 'wan'
  assert.equal(form.displayedQuantity.value, 150)
  form.displayedQuantity.value = 160
  assert.equal(form.nextQuantity.value, 1600000)
  form.sliderFraction.value = 75
  assert.equal(form.nextQuantity.value, 1500000)
  assert.equal(form.validationError.value, '')
  form.submit()
  assert.equal(events.find(([event]) => event === 'submit')[1].quantity, 1500000)
  assert.equal(order.filledQuantity, 1000000)
  form.displayedQuantity.value = 50
  assert.match(form.validationError.value, /不得低于已成数量/)
  props.order = { ...order, inputAmount: 24000000 }; await vue.nextTick()
  assert.equal(form.displayedAmount.value, 24000000)
  form.amountUnit.value = 'wan'
  assert.equal(form.displayedAmount.value, 2400)
  form.displayedAmount.value = 1800
  assert.equal(form.amount.value, 18000000)
  scope.stop()
})


test('非交易时间只拦截最终提交，普通下单快照与改单参数保持可编辑', () => {
  const scope = vue.effectScope(), ticketEvents = [], amendEvents = []
  const gate = { inject: () => () => '当前非交易时间，不可进行操作。' }
  const ticket = scope.run(() => setup('./components/OrderTicket.vue', propsFor(), ticketEvents, gate))
  ticket.snapshot.value = { ...a, type: 'limit', side: 'buy', quantity: 100, price: 12 }
  ticket.confirming.value = true
  ticket.submit()
  assert.equal(ticket.confirming.value, true)
  assert.equal(ticketEvents.some(([event]) => event === 'order'), false)
  assert.equal(ticketEvents.filter(([event]) => event === 'error').at(-1)[1], '当前非交易时间，不可进行操作。')
  const props = vue.reactive({ symbol: a, account, brokerAccounts: [], order: { ...a, id: 'blocked', type: 'limit', side: 'buy', quantity: 1000, price: 12, filledQuantity: 400, algorithm: 'DMA' } })
  const amend = scope.run(() => setup('./components/AmendOrderDialog.vue', props, amendEvents, gate))
  amend.price.value = 12.01
  assert.equal(amend.canSubmit.value, true)
  amend.submit()
  assert.equal(amendEvents.some(([event]) => event === 'submit'), false)
  assert.equal(amend.displayedQuantity.value, 1000)
  assert.equal(amendEvents.filter(([event]) => event === 'error').at(-1)[1], '当前非交易时间，不可进行操作。')
  scope.stop()
})

test('金额改单接受非千元整数，保留小数金额并继续执行业务校验', async () => {
  const scope = vue.effectScope(), events = []
  const symbol = { ...a, code: '002594', name: '比亚迪', price: 245.8 }
  const props = vue.reactive({ symbol, account, brokerAccounts: [], order: { ...symbol, id: 'amount', type: 'limit', side: 'sell', quantity: 1200, inputAmount: 294960, price: 245.8, filledQuantity: 0 } })
  const form = scope.run(() => setup('./components/AmendOrderDialog.vue', props, events))
  form.displayedAmount.value = 294969.23; await vue.nextTick()
  assert.equal(form.canSubmit.value, true)
  assert.equal(form.nextQuantity.value, 1200)
  form.submit()
  const payload = events.find(([name]) => name === 'submit')[1]
  assert.equal(payload.inputAmount, 294969.23)
  assert.equal(payload.quantity, 1200)
  form.displayedAmount.value = 0; await vue.nextTick()
  assert.equal(form.canSubmit.value, false)
  scope.stop()
})

for (const mode of ['quantity', 'amount']) {
  test(`超额买入${mode === 'amount' ? '金额' : '数量'}可确认，最终提交失败且保留输入`, async () => {
    const scope = vue.effectScope(), events = []
    const props = propsFor()
    props.account = { ...account, cash: 1200 }
    props.initialOrder = { type: 'limit', price: 12, quantityMode: mode, quantity: 200, amount: 2400 }
    const form = scope.run(() => setup('./components/OrderTicket.vue', props, events, {
      ElMessage: { error: message => events.push(['error', message]), success: message => events.push(['success', message]) },
    }))
    await vue.nextTick()
    assert.equal(form.maxBuy.value, 100)
    assert.equal(form.canBuy.value, true)
    form.preview('buy')
    assert.equal(form.confirming.value, true)
    assert.equal(form.exceedsMaxBuy.value, true)
    assert.equal(form.quantityLimitError.value, '')
    assert.equal(form.snapshot.value.quantity, 200)
    form.submit()
    assert.deepEqual(events, [['error', '下单失败，最大可用不足']])
    assert.equal(form.confirming.value, true)
    assert.equal(form.quantity.value, 200)
    assert.equal(form.amount.value, 2400)
    scope.stop()
  })
}

test('最终买入使用确认后最新可用资金，恢复资金后可正常提交', async () => {
  const scope = vue.effectScope(), events = []
  const props = propsFor()
  props.account = { ...account, cash: 1200 }
  props.initialOrder = { type: 'limit', price: 12, quantity: 100 }
  const form = scope.run(() => setup('./components/OrderTicket.vue', props, events))
  await vue.nextTick()
  form.preview('buy')
  assert.equal(form.exceedsMaxBuy.value, false)
  props.account.cash = 0
  form.submit()
  assert.equal(events.some(([event]) => event === 'order'), false)
  assert.equal(events.at(-1)[1], '下单失败，最大可用不足')
  props.account.cash = 1200
  form.submit()
  assert.equal(events.filter(([event]) => event === 'order').length, 1)
  assert.equal(form.confirming.value, false)
  assert.equal(form.quantity.value, undefined)
  scope.stop()
})

test('市价超额买入可确认，最终按预估金额及最新可用资金反馈不足', async () => {
  const scope = vue.effectScope(), events = []
  const props = propsFor()
  props.account = { ...account, cash: 1200 }
  props.initialOrder = { type: 'market', quantity: 200 }
  const form = scope.run(() => setup('./components/OrderTicket.vue', props, events))
  await vue.nextTick()
  form.preview('buy')
  assert.equal(form.confirming.value, true)
  assert.equal(form.exceedsMaxBuy.value, true)
  form.submit()
  assert.deepEqual(events, [['error', '下单失败，最大可用不足']])
  scope.stop()
})

test('最大可卖限制保持有效，正常卖出不受可用资金影响', async () => {
  const scope = vue.effectScope(), events = []
  const props = propsFor()
  props.account = { ...account, cash: 0 }
  props.initialOrder = { type: 'limit', price: 12, quantity: 1100 }
  const form = scope.run(() => setup('./components/OrderTicket.vue', props, events))
  await vue.nextTick()
  form.preview('sell')
  assert.equal(form.confirming.value, false)
  assert.match(form.quantityLimitError.value, /超出最大可卖/)
  form.quantity.value = 1000
  await vue.nextTick()
  form.preview('sell')
  assert.equal(form.confirming.value, true)
  assert.equal(form.exceedsMaxBuy.value, false)
  form.submit()
  assert.equal(events.find(([event]) => event === 'order')[1].side, 'sell')
  scope.stop()
})

test('自定义手工标的保留原可用资金豁免', async () => {
  const scope = vue.effectScope(), events = []
  const props = propsFor()
  props.account = { ...account, cash: 0 }
  props.initialOrder = { executionType: 'highTouch', type: 'limit', price: 12, quantity: 1 }
  const form = scope.run(() => setup('./components/OrderTicket.vue', props, events))
  form.selectedManualInstrument.value = { ...a, code: 'CUSTOM', isManual: true }
  await vue.nextTick()
  form.preview('buy')
  assert.equal(form.confirming.value, true)
  assert.equal(form.exceedsMaxBuy.value, false)
  form.submit()
  assert.equal(events.find(([event]) => event === 'order')[1].isManual, true)
  scope.stop()
})

for (const name of ['TWAP', 'VWAP']) {
  test(`${name} 共用时间参数并保留真实算法类型提交`, () => {
    const scope = vue.effectScope(), events = []
    const form = scope.run(() => setup('./components/OrderTicket.vue', propsFor(a), events))
    form.algorithm.value = name
    form.openAlgorithmConfig()
    form.draftPovExecutionTime.value = ['10:00', '11:00']
    form.draftPovParticipation.value = 20
    form.confirmAlgorithmConfig()
    form.price.value = 12
    form.quantity.value = 100
    form.preview('buy')
    assert.equal(form.snapshot.value.algorithm, name)
    assert.deepEqual(form.snapshot.value.algorithmParams.executionTime, ['10:00', '11:00'])
    form.submit()
    const order = events.find(([event]) => event === 'order')?.[1]
    assert.equal(order.algorithm, name)
    assert.equal(order.algorithmParams.participation, 20)
    assert.deepEqual(order.algorithmParams.executionTime, ['10:00:00', '11:00:00'])
    scope.stop()
  })
}

test('默认使用上手发单，手工单提交所选通道，QFII 不进入提交数据', async () => {
  const scope = vue.effectScope(), events = []
  const props = propsFor()
  const form = scope.run(() => setup('./components/OrderTicket.vue', props, events))
  assert.equal(form.executionChannel.value, 'counterparty')
  form.executionType.value = 'highTouch'
  await vue.nextTick()
  form.algorithm.value = 'DMA'
  form.price.value = 12
  form.quantity.value = 100
  form.executionChannel.value = 'offline'
  form.preview('buy')
  assert.equal(form.snapshot.value.executionChannel, 'offline')
  form.submit()
  assert.equal(events.find(([name]) => name === 'order')[1].executionChannel, 'offline')
  assert.equal(executionChannelFor({ executionChannel: 'qfii' }), 'counterparty')
  scope.stop()
})

test('TRS 上手发单要求上手方，系统外执行保留客户订单并提交空上手方', () => {
  const scope = vue.effectScope()
  const props = propsFor()
  props.counterparties = [{ label: '中金公司', value: '中金公司' }]
  props.customerOrderReadonly = true
  props.initialOrder = { executionType: 'highTouch', type: 'limit', price: 12, quantity: 100, algorithm: 'DMA' }
  const form = scope.run(() => setup('./components/OrderTicket.vue', props))
  assert.equal(form.executionChannel.value, 'counterparty')
  assert.equal(form.canBuy.value, false)
  form.counterparty.value = '中金公司'
  form.preview('buy')
  assert.equal(form.snapshot.value.counterparty, '中金公司')
  form.executionChannel.value = 'offline'
  form.preview('buy')
  assert.equal(form.snapshot.value.executionChannel, 'offline')
  assert.equal(form.snapshot.value.counterparty, null)
  scope.stop()
})

test('改单回填已有执行通道，只改通道也可提交', () => {
  const scope = vue.effectScope(), events = []
  const props = vue.reactive({ symbol: a, account, brokerAccounts: [], order: {
    ...a, id: 'with-channel', type: 'limit', side: 'buy', quantity: 100, algorithm: 'DMA', executionChannel: 'offline',
  } })
  const form = scope.run(() => setup('./components/AmendOrderDialog.vue', props, events))
  assert.equal(form.changed.value, false)
  assert.equal(form.executionChannel.value, 'offline')
  form.executionChannel.value = 'counterparty'
  assert.equal(form.canSubmit.value, true)
  form.submit()
  assert.equal(events.find(([name]) => name === 'submit')[1].executionChannel, 'counterparty')
  scope.stop()
})

test('算法改单只调整执行时段也可提交，恢复原时段后取消变更', () => {
  const scope = vue.effectScope()
  const order = { ...a, id: 'schedule', type: 'limit', side: 'buy', quantity: 100,
    algorithm: 'POV', algorithmParams: { hours: 1, minutes: 0, participation: 10, executionTime: ['10:00', '11:00'] } }
  const props = vue.reactive({ symbol: a, account, brokerAccounts: [], order })
  const form = scope.run(() => setup('./components/AmendOrderDialog.vue', props))
  assert.equal(form.changed.value, false)
  form.povExecutionTime.value = ['10:15', '11:15']
  assert.equal(form.canSubmit.value, true)
  form.povExecutionTime.value = ['10:00', '11:00']
  assert.equal(form.changed.value, false)
  scope.stop()
})
