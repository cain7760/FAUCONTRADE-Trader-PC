import test from 'node:test'
import assert from 'node:assert/strict'
import { canSendInstructionConfirmation, projectInstructionPositions } from './instructionCustomerFeedback.js'
import { canRecordInstructionDeal, instructionStatusLabel, instructionStatuses } from './instructionStatus.js'

test('指令状态字典按编码显示，且不包含未编码状态', () => {
  assert.equal(instructionStatuses.length, 14)
  for (const [code, label] of instructionStatuses) {
    assert.equal(instructionStatusLabel({ instructionStatusCode: code }), label)
  }
  assert.equal(instructionStatusLabel({ instructionStatusCode: 9 }), '废单')
  assert.equal(instructionStatuses.some(([, label]) => label === '新单待审核'), false)
})

test('指令表兼容旧演示状态，但优先使用正式指令状态编码', () => {
  assert.equal(instructionStatusLabel({ status: '完成' }), '全成')
  assert.equal(instructionStatusLabel({ status: '异常' }), '废单')
  assert.equal(instructionStatusLabel({ status: '已报', instructionStatusCode: '4' }), '待撤[部成]')
  assert.equal(instructionStatusLabel({ status: '未知状态' }), '--')
})

test('除废单和撤单外，各状态的系统单和手工单都可打开成交录入', () => {
  for (const orderType of ['系统单', '手工单']) {
    for (const [instructionStatusCode, label] of instructionStatuses) {
      const row = { orderType, instructionStatusCode, filledQuantity: 0 }
      assert.equal(canRecordInstructionDeal(row), !['废单', '撤单'].includes(label), `${orderType} ${label}`)
    }
  }
  assert.equal(canRecordInstructionDeal({ status: '完成' }), true)
  for (const status of ['已撤', '异常', '未知状态']) {
    assert.equal(canRecordInstructionDeal({ status }), false)
  }
  assert.equal(canRecordInstructionDeal(null), false)
})

test('取消客户交易覆写指令状态并关闭录入入口', () => {
  const order = { status: '交易取消', instructionStatusCode: '8' }
  assert.equal(instructionStatusLabel(order), '取消交易')
  assert.equal(canRecordInstructionDeal(order), false)
})

test('更新客户反馈会替换仓位变化，取消反馈后恢复底仓', () => {
  const base = [{
    id: 'original', account: 'TZS_T0', code: '000001', market: 'SZ', direction: '多',
    qty: 500, available: 500, opening: 500, price: 12, cost: 10, marginRate: 10,
  }]
  const order = {
    account: 'TZS_T0', code: '000001', market: 'SZ', side: 'buy', openClose: '开',
    instructionExecution: { filledQuantity: 200, filledPrice: 11 },
    customerDealRecords: [{ quantity: 100, price: 11 }],
  }
  assert.equal(projectInstructionPositions(base, [order])[0].qty, 600)
  order.customerDealRecords = [{ quantity: 150, price: 12 }]
  assert.equal(projectInstructionPositions(base, [order])[0].qty, 650)
  order.customerDealRecords = []
  assert.deepEqual(projectInstructionPositions(base, [order]), base)
  assert.equal(base[0].qty, 500)
})

test('没有底仓时取消反馈移除该笔新建持仓', () => {
  const order = {
    account: 'TZS_T0', code: '000020', market: 'SZ', side: 'sell', openClose: '开', filledPrice: 13.7,
    instructionExecution: { filledQuantity: 200, filledPrice: 13.7 },
    customerDealRecords: [{ quantity: 150, price: 13.7 }],
  }
  const [position] = projectInstructionPositions([], [order])
  assert.equal(position.direction, '空')
  assert.equal(position.qty, 150)
  order.customerDealRecords = []
  assert.deepEqual(projectInstructionPositions([], [order]), [])
})

test('发送交易确认邮件要求未取消且每条成交价格和数量都为正数', () => {
  const order = { status: '全成' }
  const valid = { price: '6.39', quantity: '100' }
  assert.equal(canSendInstructionConfirmation(order, [valid]), true)
  for (const status of ['交易取消', '取消交易']) {
    assert.equal(canSendInstructionConfirmation({ status }, [valid]), false)
  }
  assert.equal(canSendInstructionConfirmation(order, []), false)
  for (const invalid of [{ price: '0' }, { price: '-6.39' }, { price: 'Infinity' }, { quantity: '' }, { quantity: '0' }, { quantity: '-1' }]) {
    assert.equal(canSendInstructionConfirmation(order, [valid, { ...valid, ...invalid }]), false)
  }
})
