import { money, number, price as formatPrice } from './variantData.js'
import { accounts } from './fixtures.js'

export const sharesWithUnit = value => `${number(value)} 股`
export const moneyWithUnit = value => `${money(value)} CNY`
export const currencyFor = row => row.currency || (row.market === 'HK' ? 'HKD' : row.market === 'US' ? 'USD' : 'CNY')
export const orderActivityHint = '原为反馈信息（系统反馈的信息）；2026-10-13 起将系统反馈与交易员备注合并展示。'

// 保留原列宽作为下限。12px 表格数字每字符预留 8px，另留两侧内边距。
export function fitNumericColumns(columns, rows, numericKeys, format) {
  return columns.map(column => {
    const [key, label, width] = column
    if (!numericKeys.has(key) || key === 'progress') return column
    let required = width
    for (const row of rows) {
      required = Math.max(required, 24 + String(format(row, key)).length * 8)
    }
    return [key, label, required]
  })
}

export function customerFrameworkFor(customer, accountLabel = '') {
  if (!customer?.customerCode || !customer.customer || customer.customer === '--') return ''
  if (customer.customerFramework) return customer.customerFramework
  const accountId = String(customer.account || accountLabel).trim().split(/\s/)[0].replace(/^TRS_/, 'TZS_')
  return accounts.find(account => account.id === accountId)?.frameworks?.[0]?.name || ''
}

export function timeLabel(value) { return value ? String(value).slice(-8) : '--' }

export function filledAmount(row) {
  const quantity = Number(row.filledQuantity)
  const price = Number(row.filledPrice)
  return Number.isFinite(quantity) && quantity > 0 && Number.isFinite(price) && price > 0 ? money(quantity * price) : '--'
}

export function fillProgressValue(row) {
  const quantity = Number(row.quantity)
  const filledQuantity = Number(row.filledQuantity)
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(filledQuantity)) return null
  return Math.min(1, Math.max(0, filledQuantity / quantity))
}

export function orderLimitPrice(row) {
  return row.type === 'market' || !(row.price > 0) ? '--' : formatPrice(row.price, row.market)
}

export function canceledOrderValue(row) {
  if (row.inputAmount != null && row.canceledAmount) {
    const currency = currencyFor(row)
    const unit = { CNY: '元', HKD: '港元', USD: '美元' }[currency] || currency
    return money(row.canceledAmount) + ' ' + unit
  }
  return row.canceledQuantity ? sharesWithUnit(row.canceledQuantity) : '--'
}

export function orderValueWithUnit(row) {
  return row.inputAmount !== null && row.inputAmount !== undefined
    ? `${money(row.orderValueNumber ?? row.inputAmount)} 元`
    : sharesWithUnit(row.quantity)
}

export function orderActivity(row) {
  const feedback = String(row?.feedback || '').trim()
  const traderRemark = String(row?.traderRemark || '').trim()
  return [feedback && `系统：${feedback}`, traderRemark && `交易员：${traderRemark}`].filter(Boolean).join('；') || '--'
}
