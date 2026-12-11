<script setup>
import { withoutShareUnit } from '../../../utils/tableQuantity.js'
import OrderStatusTag from '../../../components/trading/OrderStatusTag.vue'
import OutlineActionButton from '../../../components/OutlineActionButton.vue'
import TradingTable from '../../../components/trading/TradingTable.vue'

const { orders, status, riskTagMeta, underlyingCode } = defineProps({
  orders: Array,
  status: String,
  riskTagMeta: Object,
  underlyingCode: Function,
})
const emit = defineEmits(['selection-change', 'claim', 'reject', 'detail'])
</script>

<template>
      <TradingTable :data="orders" row-key="id" height="100%" class="orders-table trs-pool-trading-table" empty-text="暂无符合条件的HT请求" @selection-change="rows => emit('selection-change', rows)">
        <el-table-column v-if="status === 'pending'" type="selection" width="42" fixed="left" />
        <el-table-column prop="customer" label="客户名" width="88" show-overflow-tooltip />
        <el-table-column prop="customerCode" label="客户编号" width="90" show-overflow-tooltip />
        <el-table-column prop="account" label="交易账户" min-width="108" show-overflow-tooltip />
        <el-table-column prop="tradeType" label="交易类型" width="66" />
        <el-table-column label="订单标签" width="112" align="center"><template #default="{ row }"><OrderStatusTag v-if="riskTagMeta[row.riskTag]" :label="riskTagMeta[row.riskTag].label" :visual="riskTagMeta[row.riskTag]" /><span v-else>--</span></template></el-table-column>
        <el-table-column label="订单类型" width="64" align="center"><template #default="{ row }"><span class="order-type-tag" :class="row.standard === '非标' ? 'is-nonstandard' : ''">{{ row.standard }}</span></template></el-table-column>
        <el-table-column label="标的物名称" width="176" show-overflow-tooltip><template #default="{ row }">{{ `${row.underlying}（${underlyingCode(row)}）` }}</template></el-table-column>
        <el-table-column label="方向" width="52" align="center"><template #default="{ row }"><span :class="row.direction === '买入' ? 'up' : 'down'">{{ row.direction }}</span></template></el-table-column>
        <el-table-column prop="attribute" label="订单属性" width="64" align="center" />
        <el-table-column prop="price" label="订单价格" width="78" align="right" />
        <el-table-column prop="quantity" label="下单数量" width="70" align="right"><template #default="{ row }">{{ withoutShareUnit(row.quantity) }}</template></el-table-column>
        <el-table-column prop="amount" label="下单金额" width="126" align="right" show-overflow-tooltip />
        <el-table-column prop="submittedAt" label="提交时间" width="176" />
        <el-table-column prop="remark" label="备注" width="152" show-overflow-tooltip />
        <el-table-column prop="orderNo" label="订单编号" width="128" show-overflow-tooltip />
        <el-table-column v-if="status !== 'pending'" prop="handler" label="处理人" width="72" />
        <el-table-column v-if="status !== 'pending'" prop="processedAt" label="处理时间" width="126" show-overflow-tooltip />
        <el-table-column label="操作" width="154" fixed="right" align="center"
          class-name="operation-column" label-class-name="operation-column">
          <template #default="{ row }">
            <div v-if="status === 'pending'" class="trs-pool-order-actions">
              <OutlineActionButton compact @click="emit('claim', [row.id])">认领</OutlineActionButton>
              <OutlineActionButton compact @click="emit('claim', [row.id])">处理</OutlineActionButton>
              <OutlineActionButton compact type="danger" @click="emit('reject', [row.id])">拒单</OutlineActionButton>
            </div>
            <button v-else type="button" class="history-view" @click="emit('detail', row)">查看</button>
          </template>
        </el-table-column>
      </TradingTable>
</template>
