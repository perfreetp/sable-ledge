<template>
  <div class="page ledger-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">
          <el-icon class="title-ico"><Files /></el-icon>
          地块台账
          <el-tag size="small" type="info" effect="plain">导入批次 {{ store.plots[0]?.batchNo || '—' }}</el-tag>
        </h2>
        <div class="page-sub">
          林场地块原始台账清单（{{ store.plots.length.toLocaleString() }} 行），支持 Excel / CSV 导入；清单采用虚拟滚动，几万行滚动流畅
        </div>
      </div>
      <div class="toolbar">
        <el-button @click="downloadTemplate">
          <el-icon><Download /></el-icon> 下载导入模板
        </el-button>
        <el-button @click="confirmReset">
          <el-icon><RefreshLeft /></el-icon> 重置演示台账
        </el-button>
        <el-button type="primary" @click="importVisible = true">
          <el-icon><Upload /></el-icon> 导入地块台账
        </el-button>
        <el-button type="success" @click="router.push('/entry')">
          <el-icon><EditPen /></el-icon> 去核对录入
        </el-button>
      </div>
    </div>

    <div class="stat-row">
      <div class="stat-card">
        <div class="stat-icon" style="background: var(--yc-primary-soft); color: var(--yc-primary)">
          <el-icon><LocationInformation /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ store.plots.length.toLocaleString() }}</div>
          <div class="stat-label">地块总数（块）</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: #eaf2fb; color: var(--yc-info)">
          <el-icon><ScaleToOriginal /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ totalArea.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) }}</div>
          <div class="stat-label">台账面积合计（亩）</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: #f3eefb; color: #7a4fb8">
          <el-icon><Coin /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ totalTrees.toLocaleString() }}</div>
          <div class="stat-label">台账株数合计（株）</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: var(--yc-danger-soft); color: var(--yc-danger)">
          <el-icon><WarningFilled /></el-icon>
        </div>
        <div>
          <div class="stat-value mono text-danger">{{ store.invalidCount.toLocaleString() }}</div>
          <div class="stat-label">当前校验异常行</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: var(--yc-warning-soft); color: var(--yc-warning)">
          <el-icon><EditPen /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ store.stagedCount }}</div>
          <div class="stat-label">本地暂存改动行</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: #e8f6ee; color: #1f9d57">
          <el-icon><Lock /></el-icon>
        </div>
        <div>
          <div class="stat-value mono">{{ store.lockedCount }}</div>
          <div class="stat-label">审核锁定行（块）</div>
        </div>
      </div>
    </div>

    <div class="panel filter-bar">
      <el-input v-model="filters.kw" placeholder="搜索地块编号 / 村 / 作业组" clearable size="small" class="f-kw" :prefix-icon="Search" />
      <el-select v-model="filters.district" placeholder="全部片区" clearable size="small" class="f-sel">
        <el-option v-for="d in DISTRICTS" :key="d" :label="d" :value="d" />
      </el-select>
      <el-select v-model="filters.village" placeholder="全部行政村" clearable size="small" class="f-sel">
        <el-option v-for="v in VILLAGES" :key="v" :label="v" :value="v" />
      </el-select>
      <el-select v-model="filters.state" placeholder="全部流程状态" clearable size="small" class="f-sel">
        <el-option label="待核对" value="pending" />
        <el-option label="已暂存" value="checking" />
        <el-option label="待审核" value="submitted" />
        <el-option label="已锁定" value="locked" />
      </el-select>
      <el-checkbox v-model="onlyInvalid" size="small">仅看异常</el-checkbox>
      <div class="spacer" />
      <div class="result-count">显示 <b class="mono text-primary">{{ rows.length.toLocaleString() }}</b> 行</div>
    </div>

    <PlotGrid :rows="rows" :editable="false" :filter-key="filterKey" />

    <!-- 导入对话框 -->
    <el-dialog v-model="importVisible" title="导入地块台账（Excel / CSV）" width="620px">
      <el-alert type="info" :closable="false" show-icon class="import-tip">
        表头需包含：地块编号、片区、行政村、作业组、品种代码、面积(亩)、株数(株)。品种代码须在在册目录中；
        面积为正数；株数/面积比值建议在 0.5~3。导入后将清空当前暂存与提交记录。
      </el-alert>
      <el-upload
        drag
        :auto-upload="false"
        :show-file-list="true"
        accept=".xlsx,.xls,.csv"
        :limit="1"
        :on-change="onFileChange"
        :on-exceed="() => ElMessage.warning('一次只导入一个文件')"
        :on-remove="() => (importFile = null)"
      >
        <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
        <div class="el-upload__text">拖拽文件到此处，或<em>点击选择</em></div>
        <template #tip>
          <div class="upload-tip">支持 .xlsx / .xls / .csv，单次建议不超过 5 万行</div>
        </template>
      </el-upload>

      <div v-if="importPreview" class="import-preview">
        <el-descriptions :column="3" size="small" border>
          <el-descriptions-item label="解析行数">{{ importPreview.count }}</el-descriptions-item>
          <el-descriptions-item label="可识别编号">{{ importPreview.withNo }}</el-descriptions-item>
          <el-descriptions-item label="预估异常行">
            <span :class="{ 'text-danger': importPreview.bad }">{{ importPreview.bad }}</span>
          </el-descriptions-item>
        </el-descriptions>
        <div class="preview-note">前 3 行预览：</div>
        <el-table :data="importPreview.preview" size="small" border>
          <el-table-column prop="plotNo" label="地块编号" width="160" />
          <el-table-column prop="district" label="片区" width="110" />
          <el-table-column prop="variety" label="品种代码" width="120" />
          <el-table-column prop="area" label="面积" width="90" />
          <el-table-column prop="trees" label="株数" width="90" />
        </el-table>
      </div>

      <template #footer>
        <el-button @click="importVisible = false">取消</el-button>
        <el-button type="primary" :loading="importing" :disabled="!importPreview" @click="confirmImport">
          确认导入 {{ importPreview ? `（${importPreview.count} 行）` : '' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { usePlatform } from '@/store/platform.js'
import { DISTRICTS, VILLAGES } from '@/utils/data.js'
import { toNumber, validateTriple, normalizeVarietyCode } from '@/utils/validation.js'
import PlotGrid from '@/components/PlotGrid.vue'

const router = useRouter()
const store = usePlatform()

const filters = reactive({ kw: '', district: '', village: '', state: '' })
const onlyInvalid = ref(false)

const filterKey = computed(() =>
  JSON.stringify([filters.kw.trim(), filters.district, filters.village, filters.state, onlyInvalid.value])
)

const rows = computed(() => {
  store.tick
  const kw = filters.kw.trim().toLowerCase()
  return store.plots.filter((p) => {
    if (filters.district && p.district !== filters.district) return false
    if (filters.village && p.village !== filters.village) return false
    if (filters.state && store.rowState(p) !== filters.state) return false
    if (onlyInvalid.value && store.errorsOf(p).length === 0) return false
    if (kw && !`${p.plotNo} ${p.village} ${p.team} ${p.district}`.toLowerCase().includes(kw)) return false
    return true
  })
})

const totalArea = computed(() => {
  store.tick
  let s = 0
  for (const p of store.plots) {
    const n = toNumber(p.ledgerArea)
    if (n !== null && n > 0) s += n
  }
  return Math.round(s * 10) / 10
})
const totalTrees = computed(() => {
  store.tick
  let s = 0
  for (const p of store.plots) {
    const n = toNumber(p.ledgerTrees)
    if (n !== null && n > 0) s += Math.round(n)
  }
  return s
})

// ---------------- 模板下载 ----------------
function downloadTemplate() {
  const header = ['地块编号', '片区', '行政村', '作业组', '品种代码', '面积(亩)', '株数(株)']
  const samples = [
    ['YT-YL-01-00001', '云岭片区', '红光村', '第一作业组', 'CL-04', 12.5, 108],
    ['YT-CF-02-00002', '翠峰片区', '先锋村', '第二作业组', 'GW-01', 8.2, 66],
    ['YT-QX-03-00003', '清溪片区', '青山村', '第三作业组', 'CR-02', 15.0, 132]
  ]
  const csv = [header, ...samples].map((r) => r.join(',')).join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = '油茶林地块台账导入模板.csv'
  a.click()
  URL.revokeObjectURL(a.href)
  ElMessage.success('模板已下载，按表头填写后即可导入')
}

async function confirmReset() {
  try {
    await ElMessageBox.confirm('重置将重新生成 2 万行演示台账，并清空全部暂存、批注与提交记录。确定继续？', '重置演示数据', {
      type: 'warning',
      confirmButtonText: '重置',
      cancelButtonText: '取消'
    })
    store.resetDemo()
    ElMessage.success('已重置为 2 万行演示台账')
  } catch {
    /* cancel */
  }
}

// ---------------- 导入 ----------------
const importVisible = ref(false)
const importFile = ref(null)
const importPreview = ref(null)
const importing = ref(false)

const HEADER_ALIASES = {
  plotNo: ['地块编号', '编号', '地块号', 'plotno', 'id'],
  district: ['片区', '林区', '区域', 'district'],
  village: ['行政村', '村', '村委会', 'village'],
  team: ['作业组', '班组', '小队', 'team'],
  variety: ['品种代码', '品种', '品种编号', '良种代码', 'variety', '品种名称'],
  area: ['面积', '面积(亩)', '面积（亩）', '台账面积', 'area'],
  trees: ['株数', '株数(株)', '株数（株）', '台账株数', 'trees', '株']
}

function pickField(record, field) {
  const aliases = HEADER_ALIASES[field]
  const keys = Object.keys(record)
  for (const alias of aliases) {
    const hit = keys.find((k) => String(k).trim().toLowerCase() === alias.toLowerCase())
    if (hit !== undefined) return record[hit]
  }
  for (const alias of aliases) {
    const hit = keys.find((k) => String(k).trim().toLowerCase().includes(alias.toLowerCase()))
    if (hit !== undefined) return record[hit]
  }
  return ''
}

async function onFileChange(file) {
  const raw = file.raw
  if (!raw) return
  importFile.value = raw
  importPreview.value = null
  importing.value = true
  try {
    const XLSX = await import('xlsx')
    const buf = await raw.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const records = XLSX.utils.sheet_to_json(ws, { defval: '' })
    if (!records.length) {
      ElMessage.error('文件中没有解析到数据行')
      return
    }
    const parsed = records.map((r, i) => {
      const variety = normalizeVarietyCode(pickField(r, 'variety'))
      const area = toNumber(pickField(r, 'area'))
      const trees = toNumber(pickField(r, 'trees'))
      return {
        id: `imp-${i + 1}`,
        plotNo: String(pickField(r, 'plotNo') ?? '').trim() || `IMP-${String(i + 1).padStart(6, '0')}`,
        district: String(pickField(r, 'district') ?? '').trim() || '未分区',
        village: String(pickField(r, 'village') ?? '').trim() || '—',
        team: String(pickField(r, 'team') ?? '').trim() || '—',
        batchNo: 'IMPORT-' + new Date().toISOString().slice(0, 10).replace(/-/g, ''),
        ledgerVariety: variety,
        ledgerArea: area === null ? '' : area,
        ledgerTrees: trees === null ? '' : trees,
        variety,
        area: area === null ? '' : area,
        trees: trees === null ? '' : trees,
        status: 'pending',
        comment: '',
        commentBy: '',
        commentAt: '',
        spotChecked: false,
        submitId: '',
        updatedAt: ''
      }
    })
    let bad = 0
    for (const p of parsed) if (validateTriple({ variety: p.variety, area: p.area, trees: p.trees }).length) bad++
    importPreview.value = {
      count: parsed.length,
      withNo: parsed.filter((p) => !p.plotNo.startsWith('IMP-')).length,
      bad,
      preview: parsed.slice(0, 3)
    }
    importPreview.value._parsed = parsed
    ElMessage.success(`已解析 ${parsed.length} 行，请确认导入`)
  } catch (err) {
    console.error(err)
    ElMessage.error('文件解析失败，请确认是有效的 Excel/CSV 文件')
  } finally {
    importing.value = false
  }
}

function confirmImport() {
  const parsed = importPreview.value?._parsed
  if (!parsed) return
  importing.value = true
  setTimeout(() => {
    store.importPlots(parsed)
    importing.value = false
    importVisible.value = false
    importPreview.value = null
    importFile.value = null
    ElMessage.success(`台账导入完成：${parsed.length.toLocaleString()} 行，可前往「核对录入」开始核对`)
  }, 300)
}
</script>

<style scoped>
.ledger-page {
  height: 100%;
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
  min-width: 168px;
  padding: 10px 14px;
}
.filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  flex-wrap: wrap;
  flex: none;
}
.f-kw {
  width: 220px;
}
.f-sel {
  width: 130px;
}
.result-count {
  font-size: 12.5px;
  color: var(--yc-text-2);
  white-space: nowrap;
}
.import-tip {
  margin-bottom: 14px;
}
.upload-tip {
  text-align: center;
  font-size: 12px;
  color: var(--yc-text-2);
  margin-top: 6px;
}
.import-preview {
  margin-top: 14px;
}
.preview-note {
  font-size: 12.5px;
  color: var(--yc-text-2);
  margin: 10px 0 6px;
}
</style>
