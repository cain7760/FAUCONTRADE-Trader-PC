<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowDownBold, Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import BaseDialog from '../../../components/BaseDialog.vue'
import TrsApprovalDialog from './TrsApprovalDialog.vue'
import { fitFilterBar } from '../../../components/trading/fitFilterBar.js'
import TrsOrderPoolTable from './TrsOrderPoolTable.vue'
import ExportDataPopover from './ExportDataPopover.vue'
import { positions } from '../fixtures'
import { claimPoolOrders, movePoolOrdersToTrader, poolOrders, processingHtOrderCount, traderHtOrders } from '../trsOrderStore'

const emit = defineEmits(['open-my-orders', 'export'])
const poolStatus = ref('pending')
const filterBar = ref(null)
const visibleFilterCount = ref(0)
const moreFiltersVisible = ref(false)
const filterFields = [
  { key: 'customer', label: '客户名' },
  { key: 'orderNo', label: '订单编号', className: 'order-number-filter' },
  { key: 'underlying', label: '标的物', icon: Search },
  { key: 'tradeType', label: '交易类型', options: ['新单', '改单', '撤单'] },
  { key: 'customerCode', label: '客户编号' },
  { key: 'standard', label: '订单类型', options: ['标准', '非标'] },
  { key: 'direction', label: '方向', options: ['买入', '卖出'] },
]
let filterResizeObserver
const selectedIds = ref([])
const filters = ref({ customer: '', orderNo: '', underlying: '', tradeType: '', customerCode: '', standard: '', direction: '' })
const approvalVisible = ref(false)
const rejectionVisible = ref(false)
const detailVisible = ref(false)
const approvalIds = ref([])
const rejectionIds = ref([])
const detailOrder = ref(null)
const rejectionReason = ref('')
const rejectionError = ref('')
const tableRefreshKey = ref(0)

const orders = poolOrders
const traderOrders = traderHtOrders

const statusMeta = { pending: '待处理', processing: '处理中', processed: '已处理' }
const riskTagMeta = {
  approved: { label: '风控审批通过', tone: 'success', path: 'm3.5 8 2.8 2.8L12.5 5' },
  rejected: { label: '风控审批驳回', tone: 'rejected', path: 'M8 3a5 5 0 1 1 0 10A5 5 0 0 1 8 3Zm-2 3 4 4m0-4-4 4' },
}
const statusOrders = status => status === 'pending' ? orders.value : traderOrders.value.filter(order => order.status === status)
const countByStatus = status => status === 'processing' ? processingHtOrderCount.value : statusOrders(status).length
const selectedPendingOrders = computed(() => visibleOrders.value.filter(order => selectedIds.value.includes(order.id)))
const canBatchReject = computed(() => selectedPendingOrders.value.length > 0 && !selectedPendingOrders.value.some(order => order.riskTag === 'rejected'))
const underlyingCode = order => order.code || positions.find(position => position.name === order.underlying)?.code || '--'
const visibleOrders = computed(() => statusOrders(poolStatus.value).filter(order => {
  const matches = (value, query) => !query || value.toLowerCase().includes(query.trim().toLowerCase())
  return order.status === poolStatus.value
    && matches(order.customer, filters.value.customer)
    && matches(order.orderNo, filters.value.orderNo)
    && matches(order.underlying, filters.value.underlying)
    && matches(order.customerCode, filters.value.customerCode)
    && (!filters.value.tradeType || order.tradeType === filters.value.tradeType)
    && (!filters.value.standard || order.standard === filters.value.standard)
    && (!filters.value.direction || order.direction === filters.value.direction)
}))

function applyFilters() { moreFiltersVisible.value = false }
onMounted(() => {
  filterResizeObserver = new ResizeObserver(() => {
    visibleFilterCount.value = fitFilterBar(filterBar.value)
    if (visibleFilterCount.value === filterFields.length) moreFiltersVisible.value = false
  })
  filterResizeObserver.observe(filterBar.value)
})
onBeforeUnmount(() => filterResizeObserver?.disconnect())

function resetFilters() {
  filters.value = { customer: '', orderNo: '', underlying: '', tradeType: '', customerCode: '', standard: '', direction: '' }
}
function claim(ids = selectedIds.value) {
  const claimedCount = ids.filter(id => orders.value.some(order => order.id === id)).length
  if (!claimedCount) return
  claimPoolOrders(ids)
  selectedIds.value = []
  ElMessage.success(`已成功认领${claimedCount}条订单，可在我的HT订单中查看处理结果`)
}
function openApproval(ids = selectedIds.value) {
  if (!ids.length) return
  approvalIds.value = [...ids]
  approvalVisible.value = true
}
function submitApproval(approval) {
  movePoolOrdersToTrader(approvalIds.value, { status: 'processing', handler: '审批中', processedAt: '2026-09-22 10:08:20', approval })
  selectedIds.value = []
  approvalVisible.value = false
  poolStatus.value = 'processing'
}
function openReject(ids = selectedIds.value) {
  if (!ids.length) return
  rejectionIds.value = [...ids]
  rejectionReason.value = ''
  rejectionError.value = ''
  rejectionVisible.value = true
}
function confirmReject() {
  if (!rejectionReason.value.trim()) { rejectionError.value = '请填写拒单原因'; return }
  if (!rejectionIds.value.length) return
  movePoolOrdersToTrader(rejectionIds.value, { status: 'processed', handler: 'Kevin Zhang', processedAt: '2026-09-22 10:08:20', rejectionReason: rejectionReason.value.trim() })
  selectedIds.value = []
  rejectionVisible.value = false
  poolStatus.value = 'processed'
}
function openDetail(order) {
  detailOrder.value = order
  detailVisible.value = true
}
function refreshTable() { tableRefreshKey.value += 1 }
</script>

<template>
  <section class="trs-order-pool" aria-label="HT请求订单池">
    <header class="trs-pool-tabbar">
      <nav aria-label="订单池状态">
        <button v-for="status in ['pending', 'processing', 'processed']" :key="status" type="button" :class="{ active: poolStatus === status }" @click="poolStatus = status; selectedIds = []">{{ statusMeta[status] }}<span>({{ countByStatus(status) }})</span></button>
      </nav>
      <el-button type="primary" class="trs-my-orders-entry" @click="emit('open-my-orders')">我的HT订单<span>({{ countByStatus('processing') }})</span></el-button>
    </header>

    <section ref="filterBar" class="order-filters compact-order-filters trs-pool-filter" aria-label="订单池筛选条件">
      <template v-for="(field, index) in filterFields" :key="field.key">
        <el-input v-if="!field.options" v-show="index < visibleFilterCount" v-model="filters[field.key]"
          class="order-filter-optional" :class="field.className" :prefix-icon="field.icon"
          :aria-label="field.label" :placeholder="field.label" clearable @keyup.enter="applyFilters" />
        <el-select v-else v-show="index < visibleFilterCount" v-model="filters[field.key]"
          class="order-filter-optional" :aria-label="field.label" :placeholder="field.label" clearable
          popper-class="variant-popper" :offset="2">
          <el-option v-for="option in field.options" :key="option" :label="option" :value="option" />
        </el-select>
      </template>
      <el-popover v-model:visible="moreFiltersVisible" trigger="click" placement="bottom-start" :width="260"
        popper-class="variant-popper order-filter-more-popper">
        <template #reference>
          <el-button v-show="visibleFilterCount < filterFields.length" class="order-filter-more" aria-label="更多筛选条件">
            更多<el-icon><ArrowDownBold /></el-icon>
          </el-button>
        </template>
        <div class="order-filter-more-panel">
          <label v-for="field in filterFields.slice(visibleFilterCount)" :key="field.key">
            {{ field.label }}
            <el-input v-if="!field.options" v-model="filters[field.key]" :prefix-icon="field.icon"
              :aria-label="field.label" :placeholder="field.label" clearable @keyup.enter="applyFilters" />
            <el-select v-else v-model="filters[field.key]" :aria-label="field.label" placeholder="全部"
              clearable popper-class="variant-popper">
              <el-option v-for="option in field.options" :key="option" :label="option" :value="option" />
            </el-select>
          </label>
        </div>
      </el-popover>
      <el-button class="filter-query" @click="applyFilters">查询</el-button>
      <el-button link @click="resetFilters">重置</el-button>
    </section>

    <div class="trs-pool-toolbar">
      <div v-if="poolStatus === 'pending'" class="trs-pool-actions"><el-button type="primary" :disabled="!selectedIds.length" @click="claim()">批量认领</el-button><button type="button" :disabled="!canBatchReject" class="is-danger" @click="openReject()">批量拒单</button></div>
      <p v-else>{{ poolStatus === 'processing' ? '处理中订单已由交易员认领。' : '已处理订单仅供查询。' }}</p>
      <div class="trs-pool-toolbar-actions"><el-tooltip content="刷新当前表格" placement="top"><button type="button" class="trs-pool-refresh" aria-label="刷新订单池" @click="refreshTable"><el-icon><Refresh /></el-icon></button></el-tooltip><ExportDataPopover label="HT请求订单" @export="dateRange => emit('export', { rows: visibleOrders, dateRange })"><button type="button" class="trs-pool-export" aria-label="导出订单池" title="导出当前筛选结果"><el-icon><svg class="export-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/></svg></el-icon></button></ExportDataPopover></div>
    </div>

    <div class="positions-pane trs-pool-table-wrap">
      <TrsOrderPoolTable :key="`${poolStatus}-${tableRefreshKey}`" :orders="visibleOrders" :status="poolStatus" :risk-tag-meta="riskTagMeta" :underlying-code="underlyingCode" @selection-change="rows => selectedIds = rows.map(row => row.id)" @claim="claim" @reject="openReject" @detail="openDetail" />
    </div>
    <footer class="trs-pool-pagination"><span>共 {{ visibleOrders.length }} 条</span><el-pagination small background layout="prev, pager, next" :total="visibleOrders.length" :page-size="10" /></footer>

    <TrsApprovalDialog v-model="approvalVisible" @submit="submitApproval" />
    <BaseDialog v-model="rejectionVisible" title="拒绝订单" width="480px" align-center append-to-body class="trs-action-dialog"><div class="trs-action-dialog-body"><p>拒单后订单将转入已处理记录，请确认拒绝原因。</p><label class="trs-action-field is-required">拒绝原因<el-input v-model="rejectionReason" type="textarea" :rows="4" maxlength="300" show-word-limit placeholder="请填写拒单原因" /></label><p v-if="rejectionError" class="trs-action-validation is-error">{{ rejectionError }}</p></div><template #footer><el-button @click="rejectionVisible = false">取消[Esc]</el-button><el-button type="danger" @click="confirmReject">确认拒单[Enter]</el-button></template></BaseDialog>
    <BaseDialog v-model="detailVisible" title="HT请求详情" width="520px" align-center append-to-body class="trs-action-dialog"><div v-if="detailOrder" class="trs-action-dialog-body"><dl class="trs-pool-detail"><dt>订单编号</dt><dd>{{ detailOrder.orderNo }}</dd><dt>客户</dt><dd>{{ detailOrder.customer }}</dd><dt>标的物</dt><dd>{{ detailOrder.underlying }}</dd><dt>订单方向</dt><dd>{{ detailOrder.direction }} · {{ detailOrder.attribute }}</dd><dt>处理状态</dt><dd>{{ statusMeta[detailOrder.status] }}</dd><dt>处理人</dt><dd>{{ detailOrder.handler || '--' }}</dd><dt>处理时间</dt><dd>{{ detailOrder.processedAt || '--' }}</dd><dt>审批流</dt><dd>{{ detailOrder.approval?.chain || '--' }}</dd><dt>审批材料</dt><dd>{{ detailOrder.approval?.attachments?.join('、') || '--' }}</dd><dt>拒单原因</dt><dd>{{ detailOrder.rejectionReason || '--' }}</dd></dl></div><template #footer><el-button type="primary" @click="detailVisible = false">关闭[Esc]</el-button></template></BaseDialog>
  </section>
</template>
