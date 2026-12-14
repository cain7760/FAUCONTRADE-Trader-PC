import { calculatePositionMetrics } from './variantData.js'

export function canSendInstructionConfirmation(order, records) {
  return order.status !== '交易取消' && order.status !== '取消交易'
    && records.length > 0
    && records.every(record => {
      const price = Number(record.price)
      const quantity = Number(record.quantity)
      return Number.isFinite(price) && price > 0 && Number.isFinite(quantity) && quantity > 0
    })
}

export function projectInstructionPositions(basePositions, orders) {
  const active = orders.filter(order => order.instructionExecution && !order.sourceHtOrderId && order.customerDealRecords?.length)
  if (!active.length) return basePositions

  const positions = [...basePositions]
  const closed = new Set()
  // 反馈成交在演示账户内按标的和持仓方向归集。取消或修改反馈会从原始底仓重新计算。
  for (const order of [...active].reverse()) {
    const closing = order.openClose === '平'
    const direction = (order.side === 'buy') !== closing ? '多' : '空'
    const index = positions.findIndex(row => row.account === order.account && row.code === order.code && row.direction === direction)
    if (index < 0 && closing) continue
    const base = positions[index] ?? {
      id: `instruction-position-${order.account}-${order.code}-${direction}`,
      account: order.account, code: order.code, name: order.name, market: order.market,
      currency: order.market === 'HK' ? 'HKD' : 'CNY', direction, orderType: order.orderType, algorithm: order.algorithm,
      price: order.filledPrice, cost: order.filledPrice, qty: 0, opening: 0, marginRate: 10,
      change: 0, lotSize: 100, positionDate: order.orderTime?.slice(0, 10),
    }
    let remaining = closing ? base.qty : Infinity
    const executions = []
    for (const record of order.customerDealRecords) {
      const quantity = Math.min(remaining, record.quantity)
      if (quantity > 0) executions.push({ side: closing ? 'sell' : 'buy', quantity, price: record.price })
      remaining -= quantity
    }
    if (!executions.length) continue
    const openingLots = base.openingLots ?? [{
      quantity: base.todayExecutions?.length ? base.opening : base.qty,
      price: base.cost,
    }]
    const todayExecutions = [...(base.todayExecutions ?? []), ...executions]
    const metrics = calculatePositionMetrics({ ...base, openingLots, todayExecutions }, direction === '多' && ['SH', 'SZ'].includes(base.market))
    const sign = direction === '多' ? 1 : -1
    const value = metrics.qty * base.price
    const floatingProfit = sign * (base.price - base.cost) * metrics.qty
    const position = {
      ...base, ...metrics, opening: base.opening, openingLots, todayExecutions, available: Math.max(0, metrics.available),
      value, valueWan: value / 10000, marginOccupied: metrics.qty * base.cost * base.marginRate / 100,
      dailyRealizedProfit: sign * metrics.dailyRealizedProfit,
      floatingProfit, totalProfit: floatingProfit + sign * metrics.dailyRealizedProfit,
    }
    if (position.qty === 0) closed.add(position.id)
    else closed.delete(position.id)
    if (index < 0) positions.push(position)
    else positions[index] = position
  }
  return positions.filter(row => !closed.has(row.id))
}
