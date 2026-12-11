import { computed, ref } from 'vue'
import { Briefcase, Flag, List, Management, Share, Ticket, UserFilled, WarningFilled } from '@element-plus/icons-vue'
import { marketInstruments } from './variantData'
import { recordPlacedTrsOrder } from './trsOrderStore'

const traderPrimaryMenu = [
  {
    key: 'swap', label: 'TRS',
    children: [
      {
        label: 'HT订单管理', icon: Management,
        children: [{ label: '订单管理', icon: List }, { label: '我的HT订单', icon: UserFilled }],
      },
      { label: '异常待处理订单', icon: WarningFilled },
      { label: '待绑定成交', icon: Share },
    ],
  },
  { key: 'options', label: '期权', children: [{ label: '期权交易', icon: Ticket }, { label: '持仓管理', icon: Briefcase }, { label: '生命周期', icon: Flag }] },
]

export function useTraderCenterSession({ selected, acceptOrder }) {
  const activeTraderPrimary = ref('swap')
  const activeTraderSecondary = ref('订单管理')
  const activeTraderGroup = computed(() => traderPrimaryMenu.find(item => item.key === activeTraderPrimary.value) || traderPrimaryMenu[0])
  const trsOrderTicketVisible = ref(false)
  const trsOrderRequest = ref(null)
  const trsTicketSymbol = computed(() => trsOrderRequest.value?.symbol || selected.value)
  const trsTicketInstruments = computed(() => {
    const requestSymbol = trsOrderRequest.value?.symbol
    return requestSymbol && !marketInstruments.some(item => item.code === requestSymbol.code) ? [requestSymbol, ...marketInstruments] : marketInstruments
  })

  function selectTraderPrimary(key) {
    const group = traderPrimaryMenu.find(item => item.key === key)
    if (!group) return
    activeTraderPrimary.value = key
    const firstItem = group.children[0]
    activeTraderSecondary.value = firstItem.children?.[0]?.label ?? firstItem.label
  }
  function openTrsOrderTicket(request) {
    trsOrderRequest.value = request
    trsOrderTicketVisible.value = true
  }
  function acceptTrsOrder(order) {
    acceptOrder(order, { skipHtSync: true })
    recordPlacedTrsOrder({ sourceOrderId: trsOrderRequest.value?.sourceOrderId, order })
    trsOrderRequest.value = null
    trsOrderTicketVisible.value = false
  }

  return {
    traderPrimaryMenu, activeTraderPrimary, activeTraderSecondary,
    activeTraderGroup, selectTraderPrimary, trsOrderTicketVisible, trsOrderRequest,
    trsTicketSymbol, trsTicketInstruments, openTrsOrderTicket, acceptTrsOrder,
  }
}
