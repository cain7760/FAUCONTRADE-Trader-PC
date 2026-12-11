import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { instructionStatusLabel } from './instructionStatus.js'

const { descriptor } = parse(readFileSync(new URL('./EquityVariants.vue', import.meta.url), 'utf8'))
const ast = compileScript(descriptor, { id: 'order-status-test' }).scriptSetupAst
function evaluate(name, context = {}) {
  context = { tradingTimeMode: { value: 'trading' }, canSubmitTradingOperation: () => true, deferLunchOperation: () => false, ...context }
  const node = ast.find(item => item.type === 'FunctionDeclaration' ? item.id.name === name
    : item.type === 'VariableDeclaration' && item.declarations.some(declaration => declaration.id.name === name))
  assert.ok(node, name)
  const source = descriptor.scriptSetup.content.slice(node.start, node.end)
  return new Function(...Object.keys(context), source + '\nreturn ' + name)(...Object.values(context))
}
const expected = ['未报', '待报', '已报', '待改', '待撤', '部撤', '撤单', '部成', '全成', '拒单', '异常', '交易取消']
const orderStatusMachine = evaluate('orderStatusMachine')

test('所有订单状态和筛选包含交易取消', () => {
  assert.deepEqual(orderStatusMachine, expected)
  const options = evaluate('orderStatusOptions', { orderStatusMachine })
  assert.deepEqual(options.map(option => option.value), expected)
  const orderFilters = { value: { status: [] } }, context = { orderStatusMachine, orderFilters }
  evaluate('selectAllOrderStatuses', context)()
  assert.deepEqual(orderFilters.value.status, expected)
  orderFilters.value.status = ['拒单', '异常']
  evaluate('invertOrderStatuses', context)()
  assert.deepEqual(orderFilters.value.status, expected.filter(status => !['拒单', '异常'].includes(status)))
})

test('所有演示订单使用有效状态，拒单与异常保留独立样本和样式', () => {
  const samples = evaluate('demoOrderStatuses'), visual = evaluate('orderStatusVisual')
  assert.ok(samples.every(status => expected.includes(status)))
  for (const status of ['拒单', '异常']) assert.ok(samples.includes(status))
  assert.equal(visual('拒单').tone, 'rejected')
  assert.equal(visual('异常').tone, 'exception')
  assert.equal(visual('待改').tone, 'review')
  assert.equal(visual('部撤').tone, 'draft')
  assert.deepEqual(visual('交易取消'), visual('撤单'))
})

test('仅异常系统单允许转手工，拒单和手工单不可转，改撤门禁不变', () => {
  const context = { systemRunning: { value: true }, cancelableQuantity: evaluate('cancelableQuantity') }
  const canOperate = evaluate('canOperateOrder', context), canConvert = evaluate('canConvertToManual', context)
  const row = { quantity: 1000, filledQuantity: 0, orderType: '系统单' }
  for (const status of expected) assert.equal(canOperate({ ...row, status }), ['待报', '已报', '部成'].includes(status))
  assert.equal(canConvert({ ...row, status: '拒单' }), false)
  assert.equal(canConvert({ ...row, status: '拒单', orderType: '手工单' }), false)
  assert.equal(canConvert({ ...row, status: '异常' }), true)
  assert.equal(canConvert({ ...row, status: '异常', orderType: '手工单' }), false)
  assert.deepEqual([...evaluate('terminalOrderStatuses')], ['部撤', '撤单', '全成', '拒单'])
})

test('指令撤单按指令状态判断，委托收盘撤回后仍可撤销未终态指令', () => {
  const systemRunning = { value: true }
  const cancelableQuantity = evaluate('cancelableQuantity')
  const canCancelInstruction = evaluate('canCancelInstruction', { systemRunning, cancelableQuantity, instructionStatusLabel })
  const row = { id: 'active', status: '撤单', instructionStatusCode: '2', quantity: 1000, filledQuantity: 0 }
  assert.equal(evaluate('canOperateOrder', { systemRunning, cancelableQuantity })(row), false)
  assert.equal(canCancelInstruction(row), true)
  assert.equal(canCancelInstruction({ ...row, instructionStatusCode: '8' }), false)
  assert.equal(canCancelInstruction({ ...row, instructionStatusCode: '6' }), false)
  const bulkCancelIds = { value: [] }, bulkCancelVisible = { value: false }
  evaluate('openBulkCancel', { bulkCancelIds, bulkCancelVisible, demoOrders: { value: [row] }, canCancelInstruction })(['active'])
  assert.deepEqual(bulkCancelIds.value, ['active'])
  assert.equal(bulkCancelVisible.value, true)
  const cancelInstruction = evaluate('cancelInstruction', {
    canCancelInstruction, canOperateOrder: () => false, cancelableQuantity,
    publishOrderActivityMessage() {}, publishOrderOperationMessage() {},
  })
  let feedback = '', cleared = false
  evaluate('confirmBulkCancel', {
    bulkCancelIds, bulkCancelVisible, demoOrders: { value: [row] }, cancelInstruction,
    instructionTable: { value: { clearSelection: () => { cleared = true } } },
    ElMessage: { success: value => { feedback = value }, warning: value => { feedback = value } },
  })()
  assert.equal(row.instructionStatusCode, '6')
  assert.equal(row.status, '撤单')
  assert.equal(feedback, '批量撤单：成功 1 条，跳过 0 条。')
  assert.equal(cleared, true)
  assert.equal(canCancelInstruction(row), false)
  systemRunning.value = false
  assert.equal(canCancelInstruction({ ...row, instructionStatusCode: '2' }), false)
})

test('实际撤单逻辑写入撤单或部撤，已成交数量保持不变', () => {
  for (const filledQuantity of [0, 400]) {
    const row = { status: filledQuantity ? '部成' : '已报', quantity: 1000, filledQuantity, reportQuantity: 1000 - filledQuantity }
    const context = { systemRunning: { value: true }, cancelingOrder: { value: row }, cancelOrderVisible: { value: true }, cancelFromInstruction: { value: false },
      canOperateOrder: () => true, cancelableQuantity: evaluate('cancelableQuantity'),
      publishOrderActivityMessage() {}, publishOrderOperationMessage() {} }
    context.cancelInstruction = evaluate('cancelInstruction', context)
    evaluate('confirmCancelOrder', context)()
    assert.equal(row.status, filledQuantity ? '部撤' : '撤单')
    assert.equal(row.filledQuantity, filledQuantity)
    assert.equal(row.reportQuantity, 0)
  }
})

test('取消最后一笔客户成交保留原委托、移除关联持仓，部分取消及重新绑定保留有效数量', () => {
  const original = { id: 'original', account: 'TZS_T1', code: '000020', name: '深华发 A', market: 'SZ',
    orderNo: 'WT-ORIGINAL', orderTime: '2026-12-07 09:32:00', quantity: 100, filledQuantity: 100, status: '全成', price: 13.7 }
  const other = { id: 'other', account: 'TZS_T0', code: '000020', qty: 100 }
  const demoOrders = { value: [original] }
  const syncedHtPositions = { value: [other] }
  const record = evaluate('recordHtDealInEquity', {
    demoOrders, syncedHtPositions, accountId: { value: 'TZS_T0' }, accounts: [{ id: 'TZS_T1' }],
    channelSources: { customer: 'customer' }, numericValue: Number, number: String, money: String,
    enrichOrder: order => order, timestampNow: () => '2026-12-07 10:32:00',
  })
  const order = {
    id: 'ht-1', sourceOrderId: original.id, orderNo: 'HT001', account: 'TRS_T1 - 自营二号', code: '000020.SZ', underlying: '深华发 A',
    direction: '买入', price: 13.7, quantity: 100, dealRecords: [{ dealNo: 'CJ001', quantity: 40 }],
  }
  const deal = { dealNo: 'CJ001', customerPrice: 13.7 }
  record({ order, deal, quantity: 40, bindingCancelled: true })
  assert.equal(demoOrders.value[0].status, '部成')
  assert.deepEqual(syncedHtPositions.value.map(row => row.qty), [40, 100])

  order.dealRecords = []
  record({ order, deal: {}, quantity: 0, bindingCancelled: true, cancelledDeal: { dealNo: 'CJ001', quantity: 40, price: 13.7 } })
  const cancelled = demoOrders.value[0]
  assert.equal(demoOrders.value.length, 1)
  assert.equal(cancelled.id, original.id)
  assert.equal(cancelled.orderNo, original.orderNo)
  assert.equal(cancelled.orderTime, original.orderTime)
  assert.equal(cancelled.quantity, 100)
  assert.equal(cancelled.filledQuantity, 0)
  assert.equal(cancelled.status, '交易取消')
  assert.deepEqual(syncedHtPositions.value, [other])

  order.dealRecords = [{ dealNo: 'CJ002', quantity: 100 }]
  record({ order, deal: { ...deal, dealNo: 'CJ002' }, quantity: 100, keepWorkspace: true })
  assert.equal(demoOrders.value[0].status, '全成')
  assert.equal(demoOrders.value[0].orderNo, original.orderNo)
  assert.equal(syncedHtPositions.value[0].account, original.account)
})
