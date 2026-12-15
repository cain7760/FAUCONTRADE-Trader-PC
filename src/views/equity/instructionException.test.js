import test from 'node:test'
import assert from 'node:assert/strict'
import { canTransferInstruction, instructionStatuses } from './instructionStatus.js'
import { adjustExceptionDeals, exceptionInstruction, fillTotals, remainingFillQuantity, updateExceptionDraft } from './instructionException.js'

test('仅执行中的指定状态可转异常，待改和待撤还需报单数量为正', () => {
  for (const [instructionStatusCode] of instructionStatuses) {
    for (const reportQuantity of [undefined, -1, 0, 100]) {
      const row = { instructionStatusCode, reportQuantity }
      const expected = ['2', 'E', '4', '7'].includes(instructionStatusCode)
        || (['A', '3'].includes(instructionStatusCode) && reportQuantity > 0)
      assert.equal(canTransferInstruction(row), expected, instructionStatusCode + '/' + reportQuantity)
    }
  }
  for (const exceptionStage of ['pending', 'done']) {
    assert.equal(canTransferInstruction({ instructionStatusCode: '7', exceptionStage }), false)
  }
  assert.equal(canTransferInstruction({ status: '交易取消', instructionStatusCode: '2' }), false)
  assert.equal(canTransferInstruction({ status: '未知状态' }), false)
})

test('取消成交保留历史且只扣除对应委托的有效数量，补录后重新加权', () => {
  const source = {
    exceptionStage: 'pending', quantity: 400,
    entrustments: [{ entrustNo: 'A', quantity: 200 }, { entrustNo: 'B', quantity: 200 }],
    deals: [
      { entrustNo: 'A', filledQuantity: 100, filledPrice: 11 },
      { entrustNo: 'B', filledQuantity: 100, filledPrice: 12 },
    ],
  }
  const initial = exceptionInstruction(source)
  assert.equal(initial.filledPrice, 11.5)
  source.exceptionDeals = initial.deals
  source.exceptionDeals[0].status = '成交取消'
  const adjusted = exceptionInstruction(source)
  assert.equal(adjusted.filledQuantity, 100)
  assert.equal(adjusted.filledPrice, 12)
  assert.equal(adjusted.deals[0].status, '成交取消')
  assert.equal(remainingFillQuantity(adjusted, adjusted.entrustments[0]), 200)
  assert.equal(remainingFillQuantity(adjusted, adjusted.entrustments[1]), 100)
  assert.equal(source.deals[0].status, undefined)
  source.exceptionDeals.push({ entrustNo: 'A', filledQuantity: 50, filledPrice: 9, status: '已成交' })
  const updated = exceptionInstruction(source)
  assert.equal(updated.filledQuantity, 150)
  assert.equal(updated.filledPrice, 11)
  assert.equal(updated.entrustments[1].filledQuantity, 100)
})

test('新增成交同时受对应委托和指令剩余数量约束', () => {
  const order = { quantity: 300, filledQuantity: 280 }
  const line = { entrustNo: 'A', quantity: 200, filledQuantity: 150 }
  assert.equal(remainingFillQuantity(order, line), 20)
  assert.equal(remainingFillQuantity({ ...order, quantity: 400 }, line), 50)
  assert.equal(remainingFillQuantity({ ...order, quantity: 400 }), 120)
})

test('批量调整按委托整体校验，排序后仍逐笔对应，保留已取消和其他委托的记录', () => {
  const order = exceptionInstruction({
    exceptionStage: 'pending', quantity: 300,
    entrustments: [{ entrustNo: 'A', quantity: 250 }, { entrustNo: 'B', quantity: 100 }],
    deals: [
      { entrustNo: 'A', manualEntry: true, filledPrice: 10, filledQuantity: 100 },
      { entrustNo: 'B', filledPrice: 12, filledQuantity: 100 },
      { entrustNo: 'A', filledPrice: 10, filledQuantity: 50, status: '成交取消' },
      { entrustNo: 'A', manualEntry: true, filledPrice: 11, filledQuantity: 100 },
    ],
  })
  const [line] = order.entrustments
  const adjust = (draftQuantity, draftAmount) => adjustExceptionDeals(order, line, [
    { index: 4, draftQuantity, draftAmount },
    { index: 1, draftQuantity: '150', draftAmount: '1800.75' },
  ])
  for (const [quantity, amount] of [[51, 100], [0, 10], [1.2, 100], [50, ''], [50, -1], [50, 'abc']]) {
    assert.ok(adjust(quantity, amount).error)
  }
  const { changes, deals } = adjust('50', '600')
  assert.equal(changes.length, 2)
  assert.equal(order.deals[0].filledQuantity, 100)
  assert.equal(deals[0].filledQuantity, 150)
  assert.equal(deals[0].filledPrice, 1800.75 / 150)
  assert.equal(deals[1], order.deals[1])
  assert.equal(deals[2], order.deals[2])
  assert.equal(deals[3].filledPrice, 12)
  const updated = exceptionInstruction({ ...order, exceptionDeals: deals })
  assert.equal(updated.filledQuantity, 300)
  assert.equal(updated.filledPrice, 3600.75 / 300)
  assert.equal(updated.entrustments[0].filledQuantity, 200)
})

test('成交明细按有效成交量加权，取消后可在同一委托补录', () => {
  const order = exceptionInstruction({
    exceptionStage: 'pending', quantity: 400,
    entrustments: [{ entrustNo: 'A', quantity: 400 }],
    deals: [
      { entrustNo: 'A', filledPrice: 10, filledQuantity: 100 },
      { entrustNo: 'A', filledPrice: 12, filledQuantity: 300 },
    ],
  })
  assert.equal(fillTotals(order.deals).filledPrice, 11.5)
  const [line] = order.entrustments
  const cancel = { index: 2, status: '待取消' }
  const add = { index: 3, isNew: true, entrustNo: 'A', draftQuantity: 200, draftAmount: 3200 }
  assert.ok(adjustExceptionDeals(order, line, [add]).error)
  const { deals } = adjustExceptionDeals(order, line, [add, cancel])
  assert.equal(deals[1].status, '成交取消')
  assert.equal(order.deals[1].status, '已成交')
  assert.equal(deals[2].filledPrice, 16)
  assert.deepEqual(fillTotals(deals), { filledQuantity: 300, filledAmount: 4200, filledPrice: 14 })
  assert.equal(fillTotals([deals[1]]).filledPrice, null)
})

test('待处理与已处理均只能取消原始成交，手动新增后可再次修改', () => {
  for (const exceptionStage of ['pending', 'done']) {
    const source = {
      exceptionStage, quantity: 100,
      entrustments: [{ entrustNo: 'A', quantity: 100 }],
      deals: [{ entrustNo: 'A', filledPrice: 10, filledQuantity: 100 }],
    }
    const order = exceptionInstruction(source)
    const [line] = order.entrustments
    const edit = { index: 1, draftQuantity: 50, draftAmount: 600, manualEntry: true, isNew: true }
    assert.deepEqual(adjustExceptionDeals(order, line, [edit]).changes, [])
    const add = { index: 2, entrustNo: 'A', isNew: true, draftQuantity: 100, draftAmount: 1200 }
    source.exceptionDeals = adjustExceptionDeals(order, line, [{ index: 1, status: '待取消' }, add]).deals
    const reopened = exceptionInstruction(source)
    const result = adjustExceptionDeals(reopened, reopened.entrustments[0], [
      edit, { index: 2, draftQuantity: 80, draftAmount: 1040 },
    ])
    assert.equal(result.changes.length, 1)
    assert.equal(result.deals[0].status, '成交取消')
    assert.equal(result.deals[1].filledPrice, 13)
    assert.equal(result.deals[1].manualEntry, true)
    assert.equal(reopened.exceptionStage, exceptionStage)
  }
})

test('手动成交按最近输入的均价或金额联动，数量清空后重新计算', () => {
  const row = { isNew: true, index: 1, entrustNo: 'A' }
  updateExceptionDraft(row, 'draftPrice', '26.45')
  assert.equal(row.draftAmount, '')
  updateExceptionDraft(row, 'draftQuantity', '250000')
  assert.equal(row.draftAmount, 6612500)
  updateExceptionDraft(row, 'draftQuantity', '100')
  assert.equal(row.draftAmount, 2645)
  updateExceptionDraft(row, 'draftAmount', '2643.50')
  assert.equal(row.draftPrice, 26.435)
  updateExceptionDraft(row, 'draftQuantity', '')
  assert.equal(row.draftPrice, '')
  updateExceptionDraft(row, 'draftQuantity', '300')
  assert.equal(row.draftPrice, 8.811667)
  const order = { deals: [], quantity: 300, filledQuantity: 0 }
  const line = { entrustNo: 'A', quantity: 300 }
  const [saved] = adjustExceptionDeals(order, line, [row]).deals
  assert.equal(saved.filledAmount, 2643.5)
  assert.equal(saved.filledPrice, 2643.5 / 300)
  assert.equal(saved.draftBasis, undefined)
  updateExceptionDraft(row, 'draftPrice', '0')
  assert.equal(row.draftAmount, '')
  assert.match(adjustExceptionDeals(order, line, [row]).error, /成交均价/)
})

test('原始成交和已取消成交不响应联动输入', () => {
  for (const row of [{ status: '已成交' }, { status: '成交取消', manualEntry: true }]) {
    updateExceptionDraft(row, 'draftPrice', '10')
    assert.equal(row.draftPrice, undefined)
  }
})
