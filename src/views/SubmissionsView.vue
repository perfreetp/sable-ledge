<template>
  <div class="page submissions-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">
          <el-icon class="title-ico"><DocumentChecked /></el-icon>
          提交记录与审核确认
        </h2>
        <div class="page-sub">
          每次统一提交组装为一条批次记录，含成功 / 失败明细；审核员确认后整批锁定并生成核对结果，失败行始终保留在暂存区可重试
        </div>
      </div>
      <div class="toolbar">
        <el-button :disabled="!lockedResultRows.length" @click="exportResult">
          <el-icon><Download /></el-icon> 导出核对结果 CSV（{{ lockedResultRows.length }} 块）
        </el-button>
        <el-button type="primary" @click="router.push('/entry')">
          <el-icon><EditPen /></el-icon> 前往核对录入
        </el-button>
      </div>
    </div>

    <div class="stat-row">
      <div class="stat-card">
        <div class="stat-icon" style="background: var(--yc-primary-soft); color: var(--yc-primary)">
          <el-icon><Files /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ store.submissions.length }}</div>
          <div class="stat-label">提交批次总数</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: var(--yc-warning-soft); color: var(--yc-warning)">
          <el-icon><Clock /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ pendingBatches.length }}</div>
          <div class="stat-label">待审核批次 / {{ pendingRows }} 块</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: #e8f6ee; color: #1f9d57">
          <el-icon><Lock /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ store.lockedCount }}</div>
          <div class="stat-label">已确认锁定地块</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: var(--yc-danger-soft); color: var(--yc-danger)">
          <el-icon><RefreshRight /></el-icon>
        </div>
        <div>
          <div class="stat-value mono text-danger">{{ store.stagedCount }}</div>
          <div class="stat-label">失败 / 待重试暂存行</div>
        </div>
      </div>
    </div>

    <el-alert
      v-if="store.role !== 'auditor'"
      type="info"
      :closable="false"
      show-icon
      class="role-alert"
    >
      当前为「{{ store.roleMeta.label }}」视角，可查看批次明细；审核确认与整批锁定请切换到「合作社审核员 · 陈确认」。
      <el-button link type="primary" size="small" @click="store.setRole('auditor')">切换为审核员 →</el-button>
    </el-alert>
    <el-alert
      v-else
      type="success"
      :closable="false"
      show-icon
      class="role-alert"
      title="审核员视角：请逐批查看成功/失败明细，确认无误后点击「审核确认并锁定」，锁定后所有地块不可再改。"
    />

    <div class="panel table-panel">
      <el-table :data="store.submissions" border size="small" class="sub-table" @row-click="openDetail">
        <el-table-column label="提交批次" width="178">
          <template #default="{ row }">
            <span class="mono strong link-like">{{ row.id }}</span>
            <div class="cell-sub">{{ row.createdAt }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="submitter" label="提交人" width="170" />
        <el-table-column label="暂存行数" width="90" align="center">
          <template #default="{ row }"><span class="mono">{{ row.totalStaged }}</span></template>
        </el-table-column>
        <el-table-column label="成功" width="80" align="center">
          <template #default="{ row }">
            <span class="mono text-primary strong">{{ row.successCount }}</span>
          </template>
        </el-table-column>
        <el-table-column label="失败" width="80" align="center">
          <template #default="{ row }">
            <span class="mono" :class="row.failCount ? 'text-danger strong' : 'text-muted'">{{ row.failCount }}</span>
          </template>
        </el-table-column>
        <el-table-column label="批次状态" width="150">
          <template #default="{ row }">
            <el-tag v-if="row.status === 'approved'" type="success" effect="dark" size="small">
              <el-icon><Lock /></el-icon> 已锁定
            </el-tag>
            <el-tag v-else-if="row.status === 'pending'" type="primary" effect="light" size="small">
              <el-icon><Clock /></el-icon> 待审核
            </el-tag>
            <el-tag v-else type="danger" effect="light" size="small">全部失败</el-tag>
            <div v-if="row.status === 'approved'" class="cell-sub">{{ row.approver }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="270" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click.stop="openDetail(row)">
              查看明细
            </el-button>
            <el-button
              v-if="row.status === 'pending' && store.role === 'auditor'"
              type="success"
              size="small"
              @click.stop="approve(row)"
            >
              <el-icon><Lock /></el-icon> 确认锁定
            </el-button>
            <el-button
              v-if="row.failCount > 0"
              type="warning"
              link
              size="small"
              @click.stop="retryFailed(row)"
            >
              <el-icon><RefreshRight /></el-icon> 重试失败行
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="还没有提交记录。测绘员在「核对录入」页完成核对并统一提交后，批次会显示在这里。">
            <el-button type="primary" @click="router.push('/entry')">去核对录入</el-button>
          </el-empty>
        </template>
      </el-table>
    </div>

    <SubmissionDetailDialog v-model="detailVisible" :record="detailRecord" @locate="onLocate" @approve="approve" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePlatform } from '@/store/platform.js'
import SubmissionDetailDialog from '@/components/SubmissionDetailDialog.vue'

const router = useRouter()
const store = usePlatform()

const detailVisible = ref(false)
const detailRecord = ref(null)

const pendingBatches = computed(() => store.submissions.filter((s) => s.status === 'pending'))
const pendingRows = computed(() => pendingBatches.value.reduce((n, s) => n + s.successCount, 0))

/** 已锁定的最终核对结果 (按地块去重, 最新批次优先) */
const lockedResultRows = computed(() => {
  const map = new Map()
  for (const sub of store.submissions) {
    if (sub.status !== 'approved') continue
    for (const item of sub.success) {
      if (!map.has(item.plotId)) {
        const plot = store.plotById.get(item.plotId)
        map.set(item.plotId, { ...item, plot, approvedAt: sub.approvedAt, approver: sub.approver })
      }
    }
  }
  return [...map.values()]
})

function openDetail(row) {
  detailRecord.value = row
  detailVisible.value = true
}

async function approve(row) {
  if (store.role !== 'auditor') {
    ElMessage.warning('仅合作社审核员可确认锁定，请切换角色')
    return
  }
  try {
    await ElMessageBox.confirm(
      `确认批次 ${row.id}？该批次 ${row.successCount} 块地核对结果将整批锁定，锁定后测绘员与主管均不可再修改。`,
      '审核确认 · 整批锁定',
      { type: 'warning', confirmButtonText: '确认并锁定', cancelButtonText: '再看看', confirmButtonClass: 'el-button--success' }
    )
  } catch {
    return
  }
  const ok = store.approveSubmission(row.id)
  if (ok) {
    ElMessage.success(`批次 ${row.id} 已确认，${row.successCount} 块地整批锁定，核对结果已生成`)
  } else {
    ElMessage.error('批次状态已变化，请刷新后重试')
  }
}

function retryFailed(row) {
  const pid = row.failed?.[0]?.plotId
  detailVisible.value = false
  store.focusPlot(pid)
  router.push({ path: '/entry', query: pid ? { plot: pid } : { quick: 'staged' } })
}

function onLocate(pid) {
  detailVisible.value = false
  store.focusPlot(pid)
  router.push({ path: '/entry', query: pid ? { plot: pid } : { quick: 'staged' } })
}

function exportResult() {
  const rows = lockedResultRows.value
  if (!rows.length) return
  const header = ['地块编号', '片区', '行政村', '品种代码', '品种名称', '核对面积(亩)', '核对株数(株)', '株面比', '确认批次', '确认时间', '审核员']
  const lines = [header.join(',')]
  for (const r of rows) {
    const ratio = r.values.area > 0 ? (r.values.trees / r.values.area).toFixed(2) : ''
    const name = store.varietyName(r.values.variety)
    const esc = (v) => {
      const s = String(v ?? '')
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    lines.push(
      [r.plotNo, r.district, r.village, r.values.variety, name, r.values.area, r.values.trees, ratio, r.id, r.approvedAt, r.approver]
        .map(esc)
        .join(',')
    )
  }
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `油茶林核对结果_${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
  ElMessage.success(`已导出 ${rows.length} 块锁定地块的核对结果`)
}
</script>

<style scoped>
.submissions-page {
  height: 100%;
  overflow-y: auto;
}
.title-ico {
  font-size: 20px;
  color: var(--yc-primary);
}
.stat-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  flex: none;
}
.stat-row .stat-card {
  min-width: 200px;
  padding: 10px 14px;
}
.role-alert {
  flex: none;
  display: flex;
  align-items: center;
}
.role-alert :deep(.el-alert__content) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.table-panel {
  padding: 10px;
  flex: 1;
  min-height: 300px;
}
.sub-table {
  width: 100%;
}
.sub-table :deep(.el-table__row) {
  cursor: pointer;
}
.strong {
  font-weight: 700;
}
.link-like {
  color: var(--yc-primary-dark);
}
.cell-sub {
  font-size: 11.5px;
  color: var(--yc-text-2);
  margin-top: 2px;
}
</style>
