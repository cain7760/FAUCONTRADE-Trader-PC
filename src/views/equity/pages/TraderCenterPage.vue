<script setup>
import TradingStatusBar from '../../../components/trading/TradingStatusBar.vue'
import { computed, inject, ref, watch } from 'vue'
import { tradingContextKey } from '../tradingContext'
import { ArrowRight, Expand, Fold } from '@element-plus/icons-vue'
import { accounts } from '../fixtures'
import { exceptionOrderSources, exceptionStageOf, processingHtOrderCount } from '../trsOrderStore.js'
import TrsMyHtOrders from '../components/TrsMyHtOrders.vue'
import TrsOrderPool from '../components/TrsOrderPool.vue'
import TrsQuickOrderWorkspace from '../components/TrsQuickOrderWorkspace.vue'
const { systemRunning, demoOrders, traderPrimaryMenu, activeTraderPrimary, activeTraderSecondary, activeTraderGroup, selectTraderPrimary, selectedCode, trsOrderTicketVisible, trsOrderRequest, collapsed, account, instruments, trsTicketSymbol, trsTicketInstruments, orders, openTrsPoolExport, selectTicketAccount, openTrsOrderTicket, acceptTrsOrder, recordHtDealInEquity } = inject(tradingContextKey)
const isMenuCollapsed = ref(false)
const menuToggleLabel = computed(() => isMenuCollapsed.value ? '展开菜单' : '收起菜单')
const htMenuExpanded = ref(true)
const bindingPendingCount = ref(0)
const exceptionPendingCount = computed(() =>
  exceptionOrderSources(demoOrders.value).filter(order => exceptionStageOf(order) === 'pending').length)
const isBindingSelected = computed(() => activeTraderPrimary.value === 'swap' && activeTraderSecondary.value === '待绑定成交')
watch(activeTraderSecondary, label => {
  if (activeTraderGroup.value.children.some(item => item.children?.some(child => child.label === label))) {
    htMenuExpanded.value = true
  }
})
</script>

<template>
    <section class="trader-center-layout" :class="{ 'is-menu-collapsed': isMenuCollapsed }" aria-label="交易员中心">
      <aside class="trader-navigation workspace-panel" aria-label="交易员中心菜单">
        <div id="trader-navigation-items" class="trader-navigation-items">
          <el-radio-group class="execution-type" aria-label="交易员中心一级菜单"
            :model-value="activeTraderPrimary" @update:model-value="selectTraderPrimary">
            <el-radio-button v-for="group in traderPrimaryMenu" :key="group.key" :value="group.key">{{ group.label }}</el-radio-button>
          </el-radio-group>
          <nav class="trader-secondary-nav" aria-label="交易员中心二级菜单">
            <template v-for="item in activeTraderGroup.children" :key="item.label">
              <button v-if="item.children && !isMenuCollapsed" type="button" class="trader-menu-group"
                :aria-expanded="htMenuExpanded" aria-controls="trader-ht-order-submenu" @click="htMenuExpanded = !htMenuExpanded">
                <el-icon><component :is="item.icon" /></el-icon>
                <span>{{ item.label }}</span>
                <el-icon class="trader-menu-chevron"><ArrowRight /></el-icon>
              </button>
              <div v-show="!item.children || htMenuExpanded || isMenuCollapsed"
                :id="item.children ? 'trader-ht-order-submenu' : undefined" :class="{ 'trader-menu-children': item.children }">
                <el-tooltip v-for="entry in item.children || [item]" :key="entry.label" :content="entry.label"
                  :disabled="!isMenuCollapsed" placement="right" :trigger="['hover', 'focus']" :trigger-keys="[]">
                  <button type="button" :class="{ active: activeTraderSecondary === entry.label }" :aria-label="isMenuCollapsed ? entry.label : undefined"
                    :aria-current="activeTraderSecondary === entry.label ? 'page' : undefined" @click="activeTraderSecondary = entry.label">
                    <el-icon v-if="isMenuCollapsed || !item.children"><component :is="entry.icon" /></el-icon>
                    <span v-if="!isMenuCollapsed">{{ entry.label }}</span>
                    <span v-if="entry.label === '我的HT订单'" class="trader-menu-count" :aria-label="`${processingHtOrderCount} 笔处理中`">{{ processingHtOrderCount }}</span>
                    <span v-if="entry.label === '异常指令处理'" class="trader-menu-count" :aria-label="`${exceptionPendingCount} 笔待处理`">{{ exceptionPendingCount }}</span>
                    <span v-if="entry.label === '待绑定成交'" class="trader-menu-count" :aria-label="`${bindingPendingCount} 笔待办`">{{ bindingPendingCount }}</span>
                  </button>
                </el-tooltip>
              </div>
              <div v-if="item.children" class="trader-menu-divider" role="separator"></div>
            </template>
          </nav>
        </div>
        <button type="button" class="trader-navigation-toggle" aria-controls="trader-navigation-items"
          :aria-expanded="!isMenuCollapsed" :aria-label="menuToggleLabel" :title="menuToggleLabel"
          @click="isMenuCollapsed = !isMenuCollapsed">
          <el-icon><component :is="isMenuCollapsed ? Expand : Fold" /></el-icon>
          <span v-if="!isMenuCollapsed">{{ menuToggleLabel }}</span>
        </button>
      </aside>
      <TrsOrderPool class="workspace-panel" v-if="activeTraderPrimary === 'swap' && activeTraderSecondary === '订单管理'" @open-my-orders="activeTraderSecondary = '我的HT订单'" @export="openTrsPoolExport" />
      <TrsMyHtOrders class="workspace-panel" v-else-if="activeTraderPrimary === 'swap' && activeTraderSecondary === '我的HT订单'" key="my-ht-orders" @back-to-pool="activeTraderSecondary = '订单管理'" @place-order="openTrsOrderTicket" @deal-recorded="recordHtDealInEquity" />
      <TrsMyHtOrders class="workspace-panel" v-else-if="activeTraderPrimary === 'swap' && activeTraderSecondary === '异常指令处理'" key="exception-orders" exceptions-only @deal-recorded="recordHtDealInEquity" />
      <section v-else-if="!isBindingSelected" class="workspace-panel" :aria-label="activeTraderSecondary"></section>
      <section v-show="isBindingSelected" class="positions-pane workspace-panel trader-binding-pane">
        <TrsMyHtOrders binding-only @binding-pending-count="bindingPendingCount = $event" @deal-recorded="recordHtDealInEquity" />
      </section>
      <el-drawer v-model="trsOrderTicketVisible" title="快速下单" direction="rtl" size="599px" :close-on-click-modal="false" :close-on-press-escape="false" class="trs-quick-order-drawer">
        <TrsQuickOrderWorkspace :instruments="trsTicketInstruments" :accounts="accounts" :symbol="trsTicketSymbol" :account="account" :paused="!systemRunning" :ticket-context="{ executionType: 'highTouch' }" :initial-order="trsOrderRequest?.initialOrder" @account-select="selectTicketAccount" @select="code => { selectedCode = code }" @order="acceptTrsOrder" />
      </el-drawer>
    </section>
    <TradingStatusBar :system-running="systemRunning" :show-trading-details="false" />
</template>
