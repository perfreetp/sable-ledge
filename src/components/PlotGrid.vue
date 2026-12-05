<template>
  <div class="plot-grid-wrap" ref="wrapRef">
    <div
      ref="scrollRef"
      class="grid-scroll"
      tabindex="0"
      @scroll="onScroll"
      @paste="onPaste"
      @keydown="onGridKeydown"
      @pointerdown="onGridPointerDown"
      :class="{ 'is-dragging': dragging }"
    >
      <div class="grid-canvas" :style="{ width: totalWidth + 'px', height: canvasHeight + 'px' }">
        <!-- 表头 (粘性置顶) -->
        <div class="grid-row grid-header" :style="{ height: HEADER_H + 'px' }">
          <div
            v-for="(col, ci) in COLS"
            :key="col.key"
            class="grid-cell header-cell"
            :class="[
              col.frozen === 'left' ? 'frozen-left' : '',
              col.frozen === 'right' ? 'frozen-right' : '',
              col.align === 'right' ? 'align-right' : ''
            ]"
            :style="cellStyle(col)"
          >
            <span class="header-title">{{ col.title }}</span>
            <span v-if="col.editable" class="header-edit-dot" title="可核对修改">✎</span>
          </div>
        </div>

        <!-- 虚拟行 -->
        <div
          v-for="info in visibleInfos"
          :key="info.plot.id"
          class="grid-row body-row"
          :class="rowClass(info)"
          :style="{
            height: ROW_H + 'px',
            transform: `translateY(${HEADER_H + info.index * ROW_H}px)`
          }"
        >
          <div
            v-for="(col, ci) in COLS"
            :key="col.key"
            class="grid-cell body-cell"
            :class="cellClass(info, col, ci)"
            :style="cellStyle(col)"
            @pointerdown="onCellPointerDown($event, info.index, ci)"
            @pointerenter="onCellEnter(info.index, ci)"
            @dblclick="onCellDblClick($event, info, col, ci)"
          >
            <!-- 地块编号 (左冻结) -->
            <template v-if="col.key === 'plotNo'">
              <span class="plot-no mono">{{ info.plot.plotNo }}</span>
              <el-icon v-if="info.state === 'locked'" class="lock-ico" title="已审核锁定"><Lock /></el-icon>
              <el-icon v-else-if="comments[info.plot.id]?.spotChecked" class="spot-ico" title="主管已抽查"><StarFilled /></el-icon>
            </template>

            <!-- 文本列 -->
            <template v-else-if="['district', 'village', 'team'].includes(col.key)">
              <span class="ellipsis">{{ info.plot[col.key] || '—' }}</span>
            </template>

            <!-- 品种代码 (可编辑) -->
            <template v-else-if="col.key === 'variety'">
              <input
                v-if="isEditing(info.plot.id, col.field)"
                class="cell-editor"
                :value="editBuffer"
                @input="onEditorInput(info.plot, col, $event)"
                @blur="commitEdit"
                @keydown="onEditorKeydown($event, info, col)"
              />
              <span v-else class="cell-value mono" :class="{ 'cell-err-text': info.errFields.has('variety') }">
                {{ displayRaw(info.plot, col) || '—' }}
              </span>
            </template>

            <!-- 品种名称 -->
            <template v-else-if="col.key === 'varietyName'">
              <span :class="{ 'text-danger': !store.varietyName(info.values.variety) }">
                {{ store.varietyName(info.values.variety) || (info.values.variety ? '未在册' : '—') }}
              </span>
            </template>

            <!-- 面积 / 株数 (可编辑) -->
            <template v-else-if="col.editable">
              <input
                v-if="isEditing(info.plot.id, col.field)"
                class="cell-editor num"
                :value="editBuffer"
                @input="onEditorInput(info.plot, col, $event)"
                @blur="commitEdit"
                @keydown="onEditorKeydown($event, info, col)"
              />
              <span
                v-else
                class="cell-value mono align-num"
                :class="{ 'cell-err-text': info.errFields.has(col.field) }"
              >
                {{ displayRaw(info.plot, col) }}
              </span>
            </template>

            <!-- 株面比 -->
            <template v-else-if="col.key === 'ratio'">
              <span class="mono" :class="ratioClass(info)">
                {{ info.ratio === null ? '—' : info.ratio.toFixed(2) }}
              </span>
            </template>

            <!-- 状态 -->
            <template v-else-if="col.key === 'status'">
              <el-tag size="small" :type="statusTagType(info.state)" effect="light" disable-transitions>
                {{ statusLabel(info.state) }}
              </el-tag>
            </template>

            <!-- 批注 -->
            <template v-else-if="col.key === 'comment'">
              <button class="comment-cell-btn" @click.stop="openComment(info.plot)">
                <template v-if="comments[info.plot.id]?.text">
                  <el-icon><ChatDotRound /></el-icon>
                  <span class="ellipsis comment-text">{{ comments[info.plot.id].text }}</span>
                </template>
                <span v-else class="text-muted"><el-icon><ChatLineSquare /></el-icon> 批注</span>
              </button>
            </template>

            <!-- 操作 (右冻结) -->
            <template v-else-if="col.key === 'action'">
              <div class="row-actions">
                <el-tooltip content="主管抽查标记" placement="top" :show-after="200">
                  <button
                    class="act-btn"
                    :class="{ 'act-star-on': comments[info.plot.id]?.spotChecked }"
                    :disabled="!isSupervisor"
                    @click.stop="toggleSpot(info.plot)"
                  >
                    <el-icon><Star /></el-icon>
                  </button>
                </el-tooltip>
                <el-tooltip content="抽查批注" placement="top" :show-after="200">
                  <button class="act-btn act-comment" @click.stop="openComment(info.plot)">
                    <el-icon><ChatDotRound /></el-icon>
                    <span>批注</span>
                  </button>
                </el-tooltip>
              </div>
            </template>
          </div>
        </div>
      </div>

      <el-empty v-if="!rows.length" description="没有符合筛选条件的地块" class="grid-empty" />
    </div>

    <!-- 拖选批量填值浮条 -->
    <transition name="bar-pop">
      <div v-if="fillBarVisible" class="fill-bar" @pointerdown.stop>
        <div class="fill-info">
          <el-icon><Grid /></el-icon>
          已选 <b>{{ selRect.r2 - selRect.r1 + 1 }}</b> 行 ×
          <b>{{ selRect.c2 - selRect.c1 + 1 }}</b> 列
          <span class="fill-hint">（仅可编辑列生效）</span>
        </div>
        <el-input
          v-model="fillValue"
          size="small"
          class="fill-input"
          placeholder="批量填充值，如 CL-04 / 12.5 / 96"
          clearable
          @keyup.enter="applyFill"
        />
        <el-button type="primary" size="small" @click="applyFill">填充选区</el-button>
        <el-button size="small" @click="pasteFromClipboard">
          <el-icon><DocumentCopy /></el-icon> 粘贴
        </el-button>
        <el-button size="small" text @click="clearSelection">清除</el-button>
      </div>
    </transition>

    <!-- 批注对话框 -->
    <el-dialog v-model="commentVisible" title="主管抽查批注" width="520px" append-to-body>
      <div v-if="commentPlot" class="comment-dialog-body">
        <el-descriptions :column="2" size="small" border class="comment-desc">
          <el-descriptions-item label="地块编号">{{ commentPlot.plotNo }}</el-descriptions-item>
          <el-descriptions-item label="片区/村">
            {{ commentPlot.district }} / {{ commentPlot.village }}
          </el-descriptions-item>
          <el-descriptions-item label="当前品种">{{ store.effective(commentPlot).variety || '—' }}</el-descriptions-item>
          <el-descriptions-item label="面积/株数">
            {{ store.effective(commentPlot).area }} 亩 / {{ store.effective(commentPlot).trees }} 株
          </el-descriptions-item>
        </el-descriptions>

        <div v-if="commentErrors.length" class="comment-errors">
          <div v-for="(e, i) in commentErrors" :key="i" class="comment-error-line">
            <el-icon><WarningFilled /></el-icon> {{ e.message }}
          </div>
        </div>

        <el-form label-position="top" class="comment-form">
          <el-form-item label="抽查结论">
            <el-switch
              v-model="spotCheckedDraft"
              active-text="标记为已抽查"
              inactive-text="未抽查"
              :disabled="!isSupervisor"
            />
          </el-form-item>
          <el-form-item label="批注内容">
            <el-input
              v-model="commentTextDraft"
              type="textarea"
              :rows="4"
              maxlength="300"
              show-word-limit
              :placeholder="isSupervisor ? '记录抽查情况，如：面积与实测一致，品种为长林4号…' : '仅片区主管可填写批注'"
              :disabled="!isSupervisor"
            />
          </el-form-item>
          <div v-if="existingComment" class="comment-meta">
            最近批注：{{ existingComment.by }}（{{ existingComment.role }}）于 {{ existingComment.at }}
          </div>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="commentVisible = false">关闭</el-button>
        <el-button v-if="isSupervisor" type="primary" @click="saveComment">保存批注</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { usePlatform } from '@/store/platform.js'
import { parseTsv } from '@/utils/data.js'
import { ratioOf } from '@/utils/validation.js'

const props = defineProps({
  rows: { type: Array, required: true },
  editable: { type: Boolean, default: true },
  filterKey: { type: [String, Number], default: '' }
})

const store = usePlatform()
// 模板中直接使用响应式批注映射
const comments = store.comments

const ROW_H = 40
const HEADER_H = 42
const OVERSCAN = 6

const COLS = [
  { key: 'plotNo', title: '地块编号', width: 158, frozen: 'left' },
  { key: 'district', title: '片区', width: 96 },
  { key: 'village', title: '行政村', width: 104 },
  { key: 'team', title: '作业组', width: 110 },
  { key: 'variety', title: '品种代码', width: 132, editable: true, field: 'variety' },
  { key: 'varietyName', title: '品种名称', width: 118 },
  { key: 'area', title: '核对面积(亩)', width: 122, editable: true, field: 'area', align: 'right' },
  { key: 'trees', title: '核对株数(株)', width: 122, editable: true, field: 'trees', align: 'right' },
  { key: 'ratio', title: '株面比', width: 88, align: 'right' },
  { key: 'status', title: '状态', width: 92 },
  { key: 'comment', title: '抽查批注', width: 150 },
  { key: 'action', title: '操作', width: 148, frozen: 'right' }
]

const totalWidth = COLS.reduce((s, c) => s + c.width, 0)

// 可编辑列的有序序列 (粘贴时 Excel 列按此序列映射, 跳过品种名称等只读派生列)
const EDIT_COLS = COLS.map((c, ci) => ({ col: c, ci })).filter((x) => x.col.editable)

const colX = []
{
  let x = 0
  for (const c of COLS) {
    colX.push(x)
    x += c.width
  }
}

const wrapRef = ref(null)
const scrollRef = ref(null)
const viewportH = ref(600)
const scrollTop = ref(0)
const scrollLeft = ref(0)
let resizeObs = null
let rafId = 0

const isSupervisor = computed(() => store.role === 'supervisor')
const editAllowed = computed(() => props.editable && store.canEdit)

// ---------------- 虚拟滚动 ----------------
const canvasHeight = computed(() => HEADER_H + props.rows.length * ROW_H)

const startIndex = computed(() => {
  const bodyTop = scrollTop.value - HEADER_H
  return Math.max(0, Math.floor(bodyTop / ROW_H) - OVERSCAN)
})
const endIndex = computed(() => {
  const bodyBottom = scrollTop.value + viewportH.value - HEADER_H
  return Math.min(props.rows.length, Math.ceil(bodyBottom / ROW_H) + OVERSCAN)
})

const visibleInfos = computed(() => {
  store.tick // 依赖工作流变更
  const out = []
  for (let i = startIndex.value; i < endIndex.value; i++) {
    const plot = props.rows[i]
    if (!plot) continue
    const values = store.effective(plot)
    const errors = store.errorsOf(plot)
    const errFields = new Set(errors.map((e) => e.field))
    out.push({
      plot,
      index: i,
      values,
      errors,
      errFields,
      ratio: ratioOf(plot, store.staged[plot.id] || undefined),
      state: store.rowState(plot)
    })
  }
  return out
})

function onScroll() {
  if (rafId) return
  rafId = requestAnimationFrame(() => {
    rafId = 0
    const el = scrollRef.value
    if (!el) return
    scrollTop.value = el.scrollTop
    scrollLeft.value = el.scrollLeft
  })
}

// ---------------- 选择 / 拖选 ----------------
const anchor = ref({ ri: -1, ci: -1 })
const focus = ref({ ri: -1, ci: -1 })
const dragging = ref(false)
const fillValue = ref('')

const selRect = computed(() => {
  const a = anchor.value
  const f = focus.value
  if (a.ri < 0 || f.ri < 0) return { r1: -1, r2: -1, c1: -1, c2: -1 }
  return {
    r1: Math.min(a.ri, f.ri),
    r2: Math.max(a.ri, f.ri),
    c1: Math.min(a.ci, f.ci),
    c2: Math.max(a.ci, f.ci)
  }
})

const fillBarVisible = computed(() => editAllowed.value && selRect.value.r1 >= 0)

function isSelected(ri, ci) {
  const r = selRect.value
  return ri >= r.r1 && ri <= r.r2 && ci >= r.c1 && ci <= r.c2
}

function clearSelection() {
  anchor.value = { ri: -1, ci: -1 }
  focus.value = { ri: -1, ci: -1 }
  fillValue.value = ''
}

function onCellPointerDown(e, ri, ci) {
  if (e.button !== 0) return
  if (e.target.closest('input,textarea,button,a,.el-dialog,.el-popover,.el-tooltip__trigger')) return
  scrollRef.value?.focus({ preventScroll: true })

  if (e.shiftKey && anchor.value.ri >= 0) {
    focus.value = { ri, ci }
  } else {
    anchor.value = { ri, ci }
    focus.value = { ri, ci }
  }
  dragging.value = true
  e.preventDefault()
  window.addEventListener('pointerup', endDrag, { once: true })
}

function onCellEnter(ri, ci) {
  if (!dragging.value) return
  focus.value = { ri, ci }
}

function endDrag() {
  dragging.value = false
}

function onGridPointerDown() {
  // 点击空白画布区域时保留选择; 点击 el-empty 等不处理
}

// 仅在筛选条件签名变化时重置选择与滚动; 编辑写入导致 rows 身份变化不重置
watch(
  () => props.filterKey,
  () => {
    clearSelection()
    if (scrollRef.value) {
      scrollRef.value.scrollTop = 0
      scrollRef.value.scrollLeft = 0
    }
    scrollTop.value = 0
    scrollLeft.value = 0
  }
)

// ---------------- 单元格编辑 ----------------
const editingKey = ref('')
const editBuffer = ref('')
let editSnapshot = null

function isEditing(pid, field) {
  return editingKey.value === `${pid}:${field}`
}

function startEdit(info, col, initial) {
  if (!editAllowed.value) {
    if (store.isLocked(info.plot)) ElMessage.warning('该批次已审核锁定，不可修改')
    else if (store.role !== 'surveyor') ElMessage.info('当前为只读角色，请切换到「测绘员」进行核对修改')
    return
  }
  if (store.isLocked(info.plot)) {
    ElMessage.warning('该地块已随批次审核锁定，不可再改')
    return
  }
  const pid = info.plot.id
  const raw = store.staged[pid]?.[col.field]
  const baseVal = raw !== undefined ? raw : info.values[col.field]
  editSnapshot = { pid, field: col.field, had: raw !== undefined, value: raw }
  editBuffer.value = initial !== undefined ? initial : String(baseVal ?? '')
  editingKey.value = `${pid}:${col.field}`
  nextTick(() => {
    const input = scrollRef.value?.querySelector('.cell-editor')
    if (input) {
      input.focus()
      if (initial === undefined) input.select?.()
    }
  })
}

function onCellDblClick(e, info, col, ci) {
  if (!col.editable) return
  startEdit(info, col)
}

function onEditorInput(plot, col, e) {
  editBuffer.value = e.target.value
  store.setField(plot.id, col.field, e.target.value)
}

function commitEdit() {
  editingKey.value = ''
  editSnapshot = null
}

function cancelEdit() {
  if (editSnapshot) {
    const { pid, field, had, value } = editSnapshot
    if (had) store.setField(pid, field, value)
    else store.clearStagedField?.(pid, field)
  }
  editingKey.value = ''
  editSnapshot = null
}

function onEditorKeydown(e, info, col) {
  if (e.key === 'Enter') {
    e.preventDefault()
    commitEdit()
    const nextRi = Math.min(props.rows.length - 1, info.index + 1)
    anchor.value = { ri: nextRi, ci: COLS.indexOf(col) }
    focus.value = { ...anchor.value }
    ensureCellVisible(nextRi, COLS.indexOf(col))
    const nextPlot = props.rows[nextRi]
    if (nextPlot) {
      const nextInfo = visibleInfos.value.find((v) => v.plot.id === nextPlot.id)
      if (nextInfo) startEdit(nextInfo, col)
    }
  } else if (e.key === 'Escape') {
    e.preventDefault()
    cancelEdit()
  } else if (e.key === 'Tab') {
    e.preventDefault()
    commitEdit()
    moveFocus(e.shiftKey ? -1 : 1, 'col')
  }
}

// ---------------- 键盘导航 ----------------
function onGridKeydown(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
  const a = anchor.value
  if (a.ri < 0) return
  const key = e.key
  const move = (dr, dc) => {
    e.preventDefault()
    let { ri, ci } = anchor.value
    ri = Math.max(0, Math.min(props.rows.length - 1, ri + dr))
    ci = Math.max(0, Math.min(COLS.length - 1, ci + dc))
    if (e.shiftKey) focus.value = { ri, ci }
    else {
      anchor.value = { ri, ci }
      focus.value = { ri, ci }
    }
    ensureCellVisible(ri, ci)
  }
  if (key === 'ArrowUp') move(-1, 0)
  else if (key === 'ArrowDown') move(1, 0)
  else if (key === 'ArrowLeft') move(0, -1)
  else if (key === 'ArrowRight') move(0, 1)
  else if (key === 'PageUp') move(-Math.floor(viewportH.value / ROW_H), 0)
  else if (key === 'PageDown') move(Math.floor(viewportH.value / ROW_H), 0)
  else if (key === 'Enter' || key === 'F2') {
    const col = COLS[anchor.value.ci]
    const info = visibleInfos.value.find((v) => v.index === anchor.value.ri)
    if (col?.editable && info) startEdit(info, col)
  } else if (key === 'Escape') {
    clearSelection()
  } else if (key === 'Delete' || key === 'Backspace') {
    const col = COLS[anchor.value.ci]
    if (col?.editable && editAllowed.value) {
      const plot = props.rows[anchor.value.ri]
      if (plot && !store.isLocked(plot)) {
        store.setField(plot.id, col.field, '')
        ElMessage.info('已清空单元格，将在校验时提示')
      }
    }
  } else if (/^[0-9a-zA-Z一-龥]$/.test(key) && editAllowed.value) {
    const col = COLS[anchor.value.ci]
    const plot = props.rows[anchor.value.ri]
    if (col?.editable && plot && !store.isLocked(plot)) {
      const info = visibleInfos.value.find((v) => v.index === anchor.value.ri)
      if (info) startEdit(info, col, key)
    }
  }
}

function moveFocus(step, axis) {
  const a = anchor.value
  if (axis === 'col') {
    let ci = a.ci + step
    while (ci >= 0 && ci < COLS.length && !COLS[ci].editable) ci += step
    ci = Math.max(0, Math.min(COLS.length - 1, ci))
    anchor.value = { ri: a.ri, ci }
    focus.value = { ...anchor.value }
    ensureCellVisible(a.ri, ci)
    const col = COLS[ci]
    const info = visibleInfos.value.find((v) => v.index === a.ri)
    if (col?.editable && info) startEdit(info, col)
  }
}

function ensureCellVisible(ri, ci) {
  const el = scrollRef.value
  if (!el) return
  const y = HEADER_H + ri * ROW_H
  const x = colX[ci]
  if (y < el.scrollTop + HEADER_H) el.scrollTop = y - HEADER_H
  else if (y + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = y + ROW_H - el.clientHeight
  if (x < el.scrollLeft) el.scrollLeft = x
  else if (x + COLS[ci].width > el.scrollLeft + el.clientWidth) {
    el.scrollLeft = x + COLS[ci].width - el.clientWidth
  }
}

function scrollToPlot(pid) {
  const idx = props.rows.findIndex((p) => p.id === pid)
  if (idx < 0) return false
  const el = scrollRef.value
  if (el) el.scrollTop = Math.max(0, HEADER_H + idx * ROW_H - 120)
  scrollTop.value = el?.scrollTop || 0
  const ci = COLS.findIndex((c) => c.key === 'variety')
  anchor.value = { ri: idx, ci }
  focus.value = { ...anchor.value }
  flashId.value = pid
  window.setTimeout(() => (flashId.value = ''), 2200)
  return true
}

defineExpose({ scrollToPlot })

// ---------------- 批量填充 ----------------
function applyFill() {
  const rect = selRect.value
  const val = fillValue.value
  if (rect.r1 < 0) return
  if (val === '') {
    ElMessage.warning('请先输入要填充的值')
    return
  }
  let cellCount = 0
  const touched = new Set()
  for (let ci = rect.c1; ci <= rect.c2; ci++) {
    const col = COLS[ci]
    if (!col.editable) continue
    const ids = []
    for (let ri = rect.r1; ri <= rect.r2; ri++) {
      const plot = props.rows[ri]
      if (!plot || store.isLocked(plot)) continue
      ids.push(plot.id)
      touched.add(plot.id)
    }
    cellCount += store.batchSetField(ids, col.field, val)
  }
  if (!cellCount) {
    ElMessage.warning('选区中没有可编辑的单元格（可能包含已锁定行）')
    return
  }
  let bad = 0
  touched.forEach((pid) => {
    const plot = store.plotById.get(pid)
    if (plot && store.errorsOf(plot).length) bad++
  })
  ElMessage.success(
    `已填充 ${cellCount} 个单元格，涉及 ${touched.size} 个地块` +
      (bad ? `；其中 ${bad} 行当前校验不通过，已标红` : '，校验全部通过')
  )
  fillValue.value = ''
}

// ---------------- 粘贴 ----------------
function handlePastedText(text) {
  const block = parseTsv(text)
  if (!block.length) return
  const a = anchor.value
  if (a.ri < 0) {
    ElMessage.info('请先点击选中起始单元格，再粘贴')
    return
  }

  // 单值 + 多选区 => 填充整个选区
  if (block.length === 1 && block[0].length === 1) {
    fillValue.value = block[0][0]
    applyFill()
    return
  }

  const ar = a.ri
  // 锚点落在可编辑列时从该列开始; 否则取锚点右侧第一个可编辑列
  let startE = EDIT_COLS.findIndex((x) => x.ci === a.ci)
  if (startE === -1) {
    startE = EDIT_COLS.findIndex((x) => x.ci > a.ci)
    if (startE === -1) startE = 0
  }
  const patchByPid = {}
  let cellCount = 0
  let maxR = ar
  let maxC = a.ci
  block.forEach((line, i) => {
    line.forEach((raw, j) => {
      const target = EDIT_COLS[startE + j]
      if (!target) return
      const ri = ar + i
      if (ri >= props.rows.length) return
      const col = target.col
      const ci = target.ci
      const plot = props.rows[ri]
      if (!plot || store.isLocked(plot)) return
      if (!patchByPid[plot.id]) patchByPid[plot.id] = {}
      patchByPid[plot.id][col.field] = raw
      cellCount++
      maxR = Math.max(maxR, ri)
      maxC = Math.max(maxC, ci)
    })
  })

  if (!cellCount) {
    ElMessage.warning('粘贴区域没有可写入的列，请从「品种代码 / 核对面积 / 核对株数」起始单元格粘贴')
    return
  }
  const rowN = store.applyPastePatch(patchByPid)

  // 校验被粘贴触及的行
  let bad = 0
  const reasons = new Map()
  Object.keys(patchByPid).forEach((pid) => {
    const plot = store.plotById.get(pid)
    if (!plot) return
    const errs = store.errorsOf(plot)
    if (errs.length) {
      bad++
      reasons.set(pid, errs.map((e) => e.message))
    }
  })

  anchor.value = { ri: ar, ci: a.ci }
  focus.value = { ri: maxR, ci: maxC }

  if (bad) {
    const first = [...reasons.entries()][0]
    ElMessage.warning({
      message: `已粘贴 ${cellCount} 个单元格到 ${rowN} 个地块；${bad} 行校验不合规已标红。例：${first[1][0]}`,
      duration: 6000
    })
  } else {
    ElMessage.success(`粘贴完成：${cellCount} 个单元格，${rowN} 个地块，校验全部通过`)
  }
}

function onPaste(e) {
  const target = e.target
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
    const text = e.clipboardData?.getData('text/plain') || ''
    const block = parseTsv(text)
    // 编辑器内单格文本走默认粘贴
    if (block.length <= 1 && block[0]?.length <= 1) return
  }
  e.preventDefault()
  const text = e.clipboardData?.getData('text/plain') || ''
  handlePastedText(text)
}

async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text) {
      ElMessage.info('剪贴板为空，请先在 Excel 中复制区域')
      return
    }
    handlePastedText(text)
  } catch {
    ElMessage.info('浏览器限制了剪贴板读取：请选中起始单元格后直接按 Ctrl+V 粘贴')
  }
}

// ---------------- 批注 ----------------
const commentVisible = ref(false)
const commentPlot = ref(null)
const commentTextDraft = ref('')
const spotCheckedDraft = ref(false)
const existingComment = ref(null)
const commentErrors = ref([])

function openComment(plot) {
  commentPlot.value = plot
  const c = store.comments[plot.id]
  existingComment.value = c || null
  commentTextDraft.value = c?.text || ''
  spotCheckedDraft.value = !!c?.spotChecked
  commentErrors.value = store.errorsOf(plot)
  commentVisible.value = true
}

function saveComment() {
  if (!commentPlot.value) return
  store.setComment(commentPlot.value.id, commentTextDraft.value, spotCheckedDraft.value)
  ElMessage.success('批注已保存')
  commentVisible.value = false
}

function toggleSpot(plot) {
  if (!isSupervisor.value) {
    ElMessage.info('仅片区主管可标记抽查，请切换角色')
    return
  }
  store.toggleSpot(plot.id)
  ElMessage.success(store.comments[plot.id]?.spotChecked ? '已标记为抽查地块' : '已取消抽查标记')
}

// ---------------- 样式辅助 ----------------
function cellStyle(col) {
  return { width: col.width + 'px', flex: `0 0 ${col.width}px` }
}

function rowClass(info) {
  return {
    'row-invalid': info.errors.length > 0,
    'row-locked': info.state === 'locked',
    'row-submitted': info.state === 'submitted',
    'row-checking': info.state === 'checking',
    'row-flash': flashId.value === info.plot.id
  }
}

function cellClass(info, col, ci) {
  const selected = isSelected(info.index, ci)
  const classes = [
    col.frozen === 'left' ? 'frozen-left' : '',
    col.frozen === 'right' ? 'frozen-right' : '',
    col.align === 'right' ? 'align-right' : '',
    selected ? 'cell-selected' : '',
    anchor.value.ri === info.index && anchor.value.ci === ci ? 'cell-anchor' : ''
  ]
  if (col.field && info.errFields.has(col.field)) classes.push('cell-invalid-field')
  if (col.key === 'ratio' && info.errors.some((e) => e.field === 'ratio')) classes.push('cell-invalid-field')
  return classes
}

function displayRaw(plot, col) {
  const pid = plot.id
  if (store.staged[pid] && col.field !== undefined && col.field in store.staged[pid]) {
    return store.staged[pid][col.field] === '' ? '' : String(store.staged[pid][col.field])
  }
  const v = store.effective(plot)[col.field]
  if (v === '' || v === null || v === undefined) return ''
  if (typeof v === 'number') return String(Math.round(v * 100) / 100)
  return String(v)
}

function ratioClass(info) {
  if (info.ratio === null) return 'text-muted'
  const bad = info.errors.some((e) => e.field === 'ratio')
  return bad ? 'cell-err-text' : 'text-primary'
}

function statusLabel(state) {
  return { pending: '待核对', checking: '已暂存', submitted: '待审核', locked: '已锁定' }[state] || state
}
function statusTagType(state) {
  return { pending: 'info', checking: 'warning', submitted: 'primary', locked: 'success' }[state] || 'info'
}

const flashId = ref('')

// 外部焦点定位
watch(
  () => store.focusNonce,
  () => {
    if (store.focusPlotId) {
      // 等待父级筛选/路由生效后再定位
      nextTick(() => {
        if (!scrollToPlot(store.focusPlotId)) {
          // 行可能被筛选隐藏, 再等一帧
          requestAnimationFrame(() => scrollToPlot(store.focusPlotId))
        }
      })
    }
  }
)

onMounted(() => {
  resizeObs = new ResizeObserver(() => {
    if (scrollRef.value) viewportH.value = scrollRef.value.clientHeight
  })
  if (scrollRef.value) {
    viewportH.value = scrollRef.value.clientHeight
    resizeObs.observe(scrollRef.value)
  }
  window.addEventListener('pointerup', endDrag)
})

onBeforeUnmount(() => {
  resizeObs?.disconnect()
  window.removeEventListener('pointerup', endDrag)
  if (rafId) cancelAnimationFrame(rafId)
})
</script>

<style scoped>
.plot-grid-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  overflow: hidden;
  background: var(--yc-panel);
  border: 1px solid var(--yc-border);
}

.grid-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  outline: none;
  position: relative;
  background: #fff;
}
.grid-scroll.is-dragging,
.grid-scroll.is-dragging * {
  user-select: none !important;
  cursor: cell;
}

.grid-canvas {
  position: relative;
}

.grid-row {
  position: absolute;
  left: 0;
  top: 0;
  display: flex;
  width: 100%;
}
.grid-header {
  position: sticky;
  top: 0;
  z-index: 30;
  width: 100%;
  background: var(--yc-header-bg);
  box-shadow: 0 1px 0 var(--yc-border);
}

.grid-cell {
  flex: none;
  height: 100%;
  display: flex;
  align-items: center;
  padding: 0 10px;
  border-right: 1px solid var(--yc-border);
  border-bottom: 1px solid #edf1ed;
  font-size: 12.5px;
  color: var(--yc-text);
  background: #fff;
  overflow: hidden;
  white-space: nowrap;
  position: relative;
}

.header-cell {
  background: var(--yc-header-bg);
  font-weight: 700;
  color: var(--yc-primary-dark);
  font-size: 12.5px;
  gap: 4px;
  z-index: 2;
}
.header-title {
  overflow: hidden;
  text-overflow: ellipsis;
}
.header-edit-dot {
  color: var(--yc-primary);
  font-size: 11px;
  opacity: 0.7;
}

.body-row {
  z-index: 1;
}
.body-row:hover .body-cell {
  background: var(--yc-row-hover);
}

/* 冻结列 */
.frozen-left {
  position: sticky;
  left: 0;
  z-index: 6;
  background: var(--yc-frozen-bg);
  box-shadow: 2px 0 5px -2px rgba(31, 42, 36, 0.18);
}
.frozen-right {
  position: sticky;
  right: 0;
  z-index: 6;
  background: var(--yc-frozen-bg);
  box-shadow: -2px 0 5px -2px rgba(31, 42, 36, 0.18);
}
.grid-header .frozen-left,
.grid-header .frozen-right {
  z-index: 12;
  background: var(--yc-header-bg);
}

.body-row:hover .frozen-left,
.body-row:hover .frozen-right {
  background: var(--yc-row-hover);
}

/* 异常行标红 */
.row-invalid .body-cell {
  background: var(--yc-danger-soft);
}
.row-invalid .body-row:hover .body-cell {
  background: #fbe0e0;
}
.row-invalid .frozen-left,
.row-invalid .frozen-right {
  background: #fbe9e9;
}
.row-invalid:hover .frozen-left,
.row-invalid:hover .frozen-right {
  background: #f8dcdc;
}
.cell-invalid-field {
  box-shadow: inset 0 0 0 1.5px var(--yc-danger);
  background: #fbdfdf !important;
}

/* 状态行底色 */
.row-locked .body-cell {
  background: #f4f6f4;
}
.row-locked .frozen-left,
.row-locked .frozen-right {
  background: #eef1ee;
}
.row-submitted .body-cell {
  background: #f2f8f4;
}

/* 选中 */
.cell-selected {
  background: var(--yc-select) !important;
  box-shadow: inset 0 0 0 1.5px var(--yc-select-border);
}
.cell-anchor {
  box-shadow: inset 0 0 0 2px var(--yc-primary-dark);
  z-index: 7;
}
.row-flash .body-cell {
  animation: row-flash-anim 2.2s ease;
}
@keyframes row-flash-anim {
  0%, 100% { filter: none; }
  12%, 55% { background: #fff3c4 !important; }
}

.align-right {
  justify-content: flex-end;
  text-align: right;
}

.plot-no {
  font-weight: 700;
  color: var(--yc-primary-dark);
  font-size: 12.5px;
}
.lock-ico {
  color: var(--yc-text-2);
  margin-left: 5px;
  font-size: 14px;
}
.spot-ico {
  color: var(--yc-accent);
  margin-left: 5px;
  font-size: 14px;
}

.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.cell-value {
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.align-num {
  display: inline-block;
  width: 100%;
}

.cell-editor {
  width: 100%;
  height: 28px;
  border: 1.5px solid var(--yc-primary);
  border-radius: 5px;
  padding: 0 7px;
  font-size: 12.5px;
  font-family: inherit;
  color: var(--yc-text);
  background: #fff;
  outline: none;
  box-shadow: 0 0 0 2px rgba(46, 125, 79, 0.15);
}
.cell-editor.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.comment-cell-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: transparent;
  padding: 2px 4px;
  font-size: 12px;
  color: var(--yc-text-2);
  cursor: pointer;
  max-width: 100%;
  border-radius: 4px;
}
.comment-cell-btn:hover {
  color: var(--yc-primary);
  background: var(--yc-primary-soft);
}
.comment-text {
  max-width: 96px;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
}
.act-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: 1px solid var(--yc-border);
  background: #fff;
  color: var(--yc-text-2);
  border-radius: 5px;
  padding: 3px 7px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.12s;
}
.act-btn:hover:not(:disabled) {
  color: var(--yc-primary);
  border-color: var(--yc-primary);
  background: var(--yc-primary-soft);
}
.act-btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.act-star-on {
  color: var(--yc-accent);
  border-color: var(--yc-accent);
  background: #fbf3df;
}

.grid-empty {
  position: absolute;
  inset: 0;
  background: #fff;
  pointer-events: none;
}

/* 填充浮条 */
.fill-bar {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: rgba(255, 255, 255, 0.97);
  border: 1px solid var(--yc-primary);
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(31, 92, 56, 0.22);
  max-width: calc(100% - 32px);
  flex-wrap: wrap;
  justify-content: center;
}
.fill-info {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: var(--yc-text);
  white-space: nowrap;
}
.fill-info b {
  color: var(--yc-primary-dark);
  font-size: 14px;
}
.fill-hint {
  color: var(--yc-text-2);
  font-size: 11.5px;
}
.fill-input {
  width: 230px;
}
.bar-pop-enter-active,
.bar-pop-leave-active {
  transition: all 0.16s ease;
}
.bar-pop-enter-from,
.bar-pop-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(10px);
}

.comment-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.comment-errors {
  background: var(--yc-danger-soft);
  border: 1px solid #f3c2c2;
  border-radius: 8px;
  padding: 8px 12px;
}
.comment-error-line {
  color: var(--yc-danger);
  font-size: 12.5px;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  line-height: 1.7;
}
.comment-form {
  margin-top: 4px;
}
.comment-meta {
  font-size: 12px;
  color: var(--yc-text-2);
}
</style>
