// 收盘转入的 HT 订单使用上手方子单，手动转入的权益指令已有申报委托。
function htInstruction(order) {
  const [code, market] = order.code.split('.')
  const price = Number(String(order.price).replaceAll(',', '')) || null
  const base = {
    id: order.id, code, market, price, orderNo: order.orderNo, name: order.underlying,
    side: order.direction === '卖出' ? 'sell' : 'buy', openClose: order.attribute === '平仓' ? '平' : '开',
    account: order.account.split(' ')[0].replace(/^TRS_/, 'TZS_'), orderType: '手工单',
    orderTime: order.submittedAt, type: price == null ? 'market' : 'limit', feedback: order.remark,
  }
  const entrustments = (order.systemOrders || []).map((line, index) => {
    const filled = line.orderStatus === '已成交'
    return {
      ...base, index: index + 1, entrustNo: line.entrustNo || order.orderNo + '-' + String(index + 1).padStart(2, '0'), systemOrderId: line.id,
      status: filled ? '全成' : line.orderStatus === '已撤单' ? '撤单' : '已报',
      price: line.price, quantity: line.quantity, filledTime: line.filledTime, tradeNo: line.tradeNo,
      filledQuantity: filled ? line.filledQuantity ?? line.quantity : 0,
      filledPrice: filled ? line.filledPrice ?? line.price : null,
    }
  })
  const quantityLabel = String(order.quantity ?? '')
  const amount = Number(order.amountValue ?? String(order.amount || '').replace(/[^\d.]/g, ''))
  const quantity = order.orderValueMode === 'amount' && price && amount
    ? Math.floor(amount / price)
    : order.quantityValue ?? Number(quantityLabel.replace(/[^\d.]/g, '')) * (quantityLabel.includes('万') ? 10000 : 1)
  return { ...base, quantity, entrustments, status: order.exceptionOutcome || (entrustments.length ? '已报' : '未报') }
}

export function fillTotals(deals) {
  let filledQuantity = 0
  let amount = 0
  for (const deal of deals) {
    if (deal.status === '成交取消') continue
    filledQuantity += Number(deal.filledQuantity)
    amount += dealAmount(deal)
  }
  return { filledQuantity, filledAmount: amount, filledPrice: filledQuantity ? amount / filledQuantity : null }
}

export function exceptionInstruction(source) {
  const order = source.exceptionStage ? source : htInstruction(source)
  let lines = order.entrustments
  if (!lines && (order.reportQuantity || order.filledQuantity || order.status === '已报')) {
    lines = [{ ...order, index: 1, entrustNo: order.entrustNo || order.orderNo + '-01' }]
  }
  lines ??= []
  const original = order.deals ?? lines.filter(line => line.filledQuantity > 0)
  const deals = source.exceptionDeals ?? original.map((deal, index) => ({
    ...deal, index: index + 1, status: deal.status === '成交取消' ? '成交取消' : '已成交',
    entrustNo: deal.entrustNo || (lines.length === 1 ? lines[0].entrustNo : ''),
  }))
  const entrustments = lines.map(line => {
    const fills = deals.filter(deal => deal.entrustNo === line.entrustNo)
    if (!fills.length) return line
    const totals = fillTotals(fills)
    const status = totals.filledQuantity >= line.quantity ? '全成' : totals.filledQuantity ? '部成' : '已报'
    return { ...line, ...totals, status, filledTime: fills.filter(fill => fill.status !== '成交取消').at(-1)?.filledTime }
  })
  const totals = fillTotals(deals)
  const row = { ...order, ...totals, entrustments, deals }
  if (source.exceptionDeals && source.exceptionStage === 'pending') {
    row.reportQuantity = Math.max(0, order.quantity - totals.filledQuantity - (order.canceledQuantity || 0))
  }
  if (source.status === 'exceptionPending' && totals.filledQuantity > 0) {
    row.status = totals.filledQuantity === order.quantity ? '全成' : '部成'
  }
  return row
}

export function remainingFillQuantity(order, line) {
  const available = order.quantity - order.filledQuantity
  return Math.max(0, line ? Math.min(available, line.quantity - (line.filledQuantity || 0)) : available)
}

export function dealAmount(deal) {
  return deal.filledAmount == null ? Number((deal.filledPrice * deal.filledQuantity).toFixed(6)) : Number(deal.filledAmount)
}

export function canEditExceptionDeal(deal) {
  return deal.isNew || (deal.manualEntry === true && deal.status === '已成交')
}

const positiveDecimal = value => /^[0-9]+(?:[.][0-9]+)?$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0

export function exceptionPriceError(value, quote) {
  if (!quote || value == null || String(value).trim() === '') return ''
  const price = Number(value)
  if (quote.limitDown > 0 && price < quote.limitDown) return '成交均价不能低于跌停价'
  if (quote.limitUp > 0 && price > quote.limitUp) return '成交均价不能高于涨停价'
  return ''
}

export function draftDealAmount({ draftPrice, draftQuantity }) {
  const quantity = Number(draftQuantity)
  if (!positiveDecimal(draftPrice) || !Number.isSafeInteger(quantity) || quantity <= 0 || !/^[0-9]+$/.test(draftQuantity)) return ''
  const amount = dealAmount({ filledPrice: Number(draftPrice), filledQuantity: quantity })
  return Number.isFinite(amount) && amount > 0 ? amount : ''
}

export function updateExceptionDraft(row, field, value) {
  if (!canEditExceptionDeal(row) || !['draftPrice', 'draftQuantity'].includes(field)) return
  row[field] = value
}

export function exceptionQuantityError(order, line, total) {
  const limit = Math.min(line.quantity, order.quantity - order.filledQuantity + (line.filledQuantity || 0))
  return total > limit ? '成交数量合计不能超过 ' + limit.toLocaleString('zh-CN') + ' 股。' : ''
}

// 按整批结果校验，允许同一委托的多笔成交互相调配数量。
export function adjustExceptionDeals(order, line, drafts, quote) {
  const originals = new Map(order.deals.map(deal => [deal.index, deal]))
  const changes = []
  const deals = [...order.deals]
  let total = line.filledQuantity || 0
  for (const [index, draft] of drafts.entries()) {
    const previous = originals.get(draft.index)
    if (previous && (previous.entrustNo !== line.entrustNo || previous.status !== '已成交')) continue
    if (!previous && (!draft.isNew || draft.entrustNo !== line.entrustNo)) continue
    // 保存时按原记录判断来源，不能通过修改草稿字段解锁系统成交。
    if (previous && draft.status !== '待取消' && !canEditExceptionDeal(previous)) continue
    total -= previous?.filledQuantity ?? 0
    if (previous && draft.status === '待取消') {
      const updated = { ...previous, status: '成交取消' }
      changes.push({ previous, updated })
      deals[deals.indexOf(previous)] = updated
      continue
    }
    const priceError = exceptionPriceError(draft.draftPrice, quote)
    if (priceError) return { error: '第 ' + (index + 1) + ' 行的' + priceError + '。' }
    const quantity = Number(draft.draftQuantity)
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || !/^[0-9]+$/.test(draft.draftQuantity)) {
      return { error: '第 ' + (index + 1) + ' 行的成交数量须为正整数。' }
    }
    if (!positiveDecimal(draft.draftPrice)) {
      return { error: '第 ' + (index + 1) + ' 行的成交均价须为正数。' }
    }
    const amount = draftDealAmount(draft)
    if (!amount) {
      return { error: '第 ' + (index + 1) + ' 行的成交金额须为正数。' }
    }
    total += quantity
    if (previous && quantity === previous.filledQuantity && amount === dealAmount(previous)) continue
    const { isNew, draftQuantity, draftAmount, draftPrice, draftBasis, ...fields } = draft
    const updated = { ...(previous ?? fields), manualEntry: true, status: '已成交', filledQuantity: quantity, filledAmount: amount, filledPrice: Number(draft.draftPrice) }
    changes.push({ previous, updated })
    if (previous) deals[deals.indexOf(previous)] = updated
    else deals.push(updated)
  }
  const error = exceptionQuantityError(order, line, total)
  if (error) return { error }
  return { changes, deals }
}
