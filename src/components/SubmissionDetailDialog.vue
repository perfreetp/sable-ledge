<template>
  <el-dialog
    :model-value="modelValue"
    @update:model-value="(v) => emit('update:modelValue', v)"
    :title="record ? `提交明细 ${record.id}` : '提交明细'"
    width="920px"
    top="6vh"
    class="detail-dialog"
  >
    <template v-if="record">
      <div class="sum-row">
        <el-alert
          :title="summaryTitle()"
          :type="record.failCount ? (record.successCount ? 'warning' : 'error') : 'success'"
          :closable="false"
          show-icon
          class="sum-alert"
        >
          <template #default>
            <div class="sum-line">
              提交人：{{ record.submitter }} ｜ 时间：{{ record.createdAt }} ｜ 暂存行数：{{ record.totalStaged }}
            </div>
            <div class="sum-line">
              成功 <b class="text-primary">{{ record.successCount }}</b> 行（已进入待审核批次）；
              失败 <b class="text-danger">{{ record.failCount }}</b> 行（已保留在本地暂存区，修正后可再次提交）
            </div>
          </template>
        </el-alert>
        <el-tag v-if="record.status === 'approved'" type="success" size="large" effect="dark">
          <el-icon><Lock /></el-icon> 整批已锁定 · {{ record.approver }} · {{ record.approvedAt }}
        </el-tag>
        <el-tag v-else-if="record.status === 'pending'" type="primary" size="large" effect="light">
          <el-icon><Clock /></el-icon> 待审核员确认
        </el-tag>
        <el-tag v-else type="danger" size="large" effect="light">全部校验失败</el-tag>
      </div>

      <el-tabs v-model="tab" class="detail-tabs">
        <el-tab-pane :label="`成功明细 (${record.successCount})`" name="success">
          <el-table :data="record.success" size="small" border max-height="340" class="detail-grid">
            <el-table-column prop="plotNo" label="地块编号" width="170" fixed>
              <template #default="{ row }"><span class="mono strong">{{ row.plotNo }}</span></template>
            </el-table-column>
            <el-table-column prop="district" label="片区" width="100" />
            <el-table-column prop="village" label="村" width="100" />
            <el-table-column label="改动内容" min-width="260">
              <template #default="{ row }">
                <div v-if="!row.changes.length" class="text-muted">仅核对确认，数值无变化</div>
                <div v-for="(c, i) in row.changes" :key="i" class="change-line">
                  <el-tag size="small" type="info" effect="plain">{{ c.field }}</el-tag>
                  <span class="mono old-val">{{ c.from }}</span>
                  <el-icon><Right /></el-icon>
                  <span class="mono new-val">{{ c.to }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="核对后 品种/面积/株数" width="210">
              <template #default="{ row }">
                <span class="mono">{{ row.values.variety }} · {{ row.values.area }}亩 · {{ row.values.trees }}株</span>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane :label="`失败明细 (${record.failCount})`" name="failed">
          <el-table :data="record.failed" size="small" border max-height="340" class="detail-grid">
            <el-table-column prop="plotNo" label="地块编号" width="170" fixed>
              <template #default="{ row }"><span class="mono strong text-danger">{{ row.plotNo }}</span></template>
            </el-table-column>
            <el-table-column prop="district" label="片区" width="96" />
            <el-table-column label="当前暂存值" width="200">
              <template #default="{ row }">
                <span class="mono">
                  {{ row.values.variety || '空' }} / {{ row.values.area === '' ? '空' : row.values.area }} /
                  {{ row.values.trees === '' ? '空' : row.values.trees }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="不合规原因" min-width="280">
              <template #default="{ row }">
                <div v-for="(r, i) in row.reasons" :key="i" class="reason-line">
                  <el-icon><WarningFilled /></el-icon>{{ r }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="110" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" link size="small" @click="emit('locate', row.plotId)">
                  去修正
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="!record.failed.length" class="no-fail">
            <el-icon color="#2e7d4f" :size="22"><CircleCheckFilled /></el-icon>
            本次提交没有失败行
          </div>
        </el-tab-pane>
      </el-tabs>
    </template>

    <template #footer>
      <div class="dialog-foot">
        <el-button
          v-if="record && record.failCount > 0"
          type="warning"
          @click="emit('locate', record.failed[0]?.plotId)"
        >
          <el-icon><Aim /></el-icon> 定位失败行并修正
        </el-button>
        <span class="foot-spacer" />
        <el-button @click="emit('update:modelValue', false)">关闭</el-button>
        <el-button
          v-if="record && record.status === 'pending' && store.role === 'auditor'"
          type="success"
          @click="emit('approve', record)"
        >
          <el-icon><Lock /></el-icon> 审核确认 · 整批锁定（{{ record.successCount }} 块）
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { usePlatform } from '@/store/platform.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  record: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'locate', 'approve'])

const store = usePlatform()
const tab = ref('success')

watch(
  () => props.record,
  (r) => {
    tab.value = r && r.failCount > 0 && r.successCount === 0 ? 'failed' : 'success'
  },
  { immediate: true }
)

const summaryTitle = () => {
  if (!props.record) return ''
  const r = props.record
  if (r.status === 'approved') return '该批次已审核确认并整批锁定，核对结果已生效'
  if (r.successCount && r.failCount) return '提交完成：部分行成功，失败行已保留在暂存区'
  if (r.successCount) return '提交成功：全部行校验通过，等待审核员确认锁定'
  return '提交未通过：全部行校验不合规，已保留在暂存区'
}
</script>

<style scoped>
.sum-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 10px;
  flex-wrap: wrap;
}
.sum-alert {
  flex: 1;
  min-width: 380px;
}
.sum-line {
  line-height: 1.8;
  font-size: 12.5px;
}
.strong {
  font-weight: 700;
}
.change-line {
  display: flex;
  align-items: center;
  gap: 6px;
  line-height: 1.9;
  flex-wrap: wrap;
}
.old-val {
  color: var(--yc-text-2);
  text-decoration: line-through;
}
.new-val {
  color: var(--yc-primary-dark);
  font-weight: 700;
}
.reason-line {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  color: var(--yc-danger);
  font-size: 12.5px;
  line-height: 1.8;
}
.no-fail {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 34px 0;
  color: var(--yc-primary);
  font-size: 14px;
}
.dialog-foot {
  display: flex;
  align-items: center;
  gap: 8px;
}
.foot-spacer {
  flex: 1;
}
</style>
