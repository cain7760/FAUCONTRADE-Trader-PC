export const executionChannelLabels = Object.freeze({
  counterparty: '上手发单',
  offline: '系统外执行',
  qfii: 'QFII',
})

export function executionChannelFor(order) {
  if (order?.executionChannel === 'counterparty') return 'counterparty'
  return order?.executionChannel === 'offline' || order?.counterparty === 'offline' ? 'offline' : 'counterparty'
}
