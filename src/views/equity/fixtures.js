// 全部为方案演示数据；各数量字段使用同一单账户口径。
export const accountTypes = ['VIC账号', '客户账号', '内部上手账号', '对冲账号', '内部对冲账号']
export const customerFrameworks = {
  pricePreference: { id: 'price-preference', name: 'CW0130_01_HKD_HKD' },
  liquidityPriority: { id: 'liquidity-priority', name: 'CW0130_02_HKD_HKD' },
  riskHedge: { id: 'risk-hedge', name: 'CW0130_03_HKD_HKD' },
  returnEnhancement: { id: 'return-enhancement', name: 'CW0130_04_HKD_HKD' },
}
export const accounts = [
  { id: 'TZS_T0', name: '自营一号', accountType: 'VIC账号', email: 'kevin.zhang@faucontrade.com', cash: 945527.41, frameworks: [customerFrameworks.pricePreference, customerFrameworks.liquidityPriority] },
  { id: 'TZS_T1', name: '自营二号', accountType: '内部对冲账号', email: 'trader.two@faucontrade.com', cash: 620800, frameworks: [customerFrameworks.riskHedge, customerFrameworks.returnEnhancement] },
  { id: 'TZS_T2', name: '客户演示户', accountType: '客户账号', email: 'customer.demo@faucontrade.com', cash: 740000, frameworks: [customerFrameworks.pricePreference] },
  { id: 'TZS_T3', name: '上手演示户', accountType: '内部上手账号', email: 'upstream.demo@faucontrade.com', cash: 880000, frameworks: [customerFrameworks.liquidityPriority] },
  { id: 'TZS_T4', name: '对冲演示户', accountType: '对冲账号', email: 'hedge.demo@faucontrade.com', cash: 910000, frameworks: [customerFrameworks.riskHedge] },
]
export const brokerAccounts = [
  { id: 'BROKER_A_DEMO', name: '券商 A 自营户·演示' },
  { id: 'BROKER_B_DEMO', name: '券商 B 自营户·演示' },
]
export const positions = [
  { code: '000001', name: '平安银行', market: 'SZ', price: 11.78, cost: 11.70, change: .68, opening: 9300 },
  { code: '002459', name: '晶澳科技', market: 'SZ', price: 6.92, cost: 7.14, change: -1.56, opening: 11000, todayExecutions: [{ side: 'sell', quantity: 1000, price: 6.78 }, { side: 'buy', quantity: 2500, price: 7.14 }] },
  { code: '300008', name: '天海防务', market: 'SZ', price: 6.39, cost: 6.30, change: 1.27, opening: 25000, todayExecutions: [{ side: 'sell', quantity: 1000, price: 6.48 }] },
  { code: '000020', name: '深华发 A', market: 'SZ', price: 13.70, cost: 12.86, change: 2.09, opening: 6000 },
  { code: '600036', name: '招商银行', market: 'SH', price: 38.85, cost: 39.10, change: -.46, opening: 7200, todayExecutions: [{ side: 'sell', quantity: 1000, price: 39.62 }, { side: 'buy', quantity: 2000, price: 39.10 }] },
  { code: '600519', name: '贵州茅台', market: 'SH', price: 1456.00, cost: 1432.60, change: .82, opening: 500 },
  { code: '000002', name: '万科 A', market: 'SZ', price: 3.27, cost: 3.15, change: .31, opening: 46100, todayExecutions: [{ side: 'sell', quantity: 2000, price: 3.03 }] },
  { code: '600030', name: '中信证券', market: 'SH', price: 26.48, cost: 27.12, change: -.75, opening: 14000, pendingSell: 1000, todayExecutions: [{ side: 'sell', quantity: 1000, price: 27.28 }, { side: 'buy', quantity: 2000, price: 27.12 }] },
  { code: '300750', name: '宁德时代', market: 'SZ', price: 186.32, cost: 182.90, change: 1.16, opening: 1800 },
  { code: '601318', name: '中国平安', market: 'SH', price: 48.56, cost: 49.20, change: -.23, opening: 9000, todayExecutions: [{ side: 'sell', quantity: 1000, price: 49.08 }] },
  { code: '600900', name: '长江电力', market: 'SH', price: 28.34, cost: 27.85, change: .53, opening: 17000, todayExecutions: [{ side: 'sell', quantity: 1000, price: 27.93 }] },
  { code: '002594', name: '比亚迪', market: 'SZ', price: 245.80, cost: 242.50, change: 1.42, opening: 1400, pendingSell: 200, todayExecutions: [{ side: 'buy', quantity: 600, price: 242.50 }] },
]
