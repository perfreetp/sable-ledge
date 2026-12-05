import { defineStore } from 'pinia'
import { ref, shallowRef, reactive, computed } from 'vue'
import { generateLedger } from '@/utils/data.js'
import { validateTriple, resolveTriple, toNumber, VARIETY_MAP, varietyOf, normalizeVarietyCode } from '@/utils/validation.js'

const LS_KEY = 'yc-platform-state-v1'
const ROLE_KEY = 'yc-platform-role-v1'

export const ROLES = [
  { key: 'surveyor', label: '测绘员', user: '林测绘', desc: '导入台账、逐行核对、批量修订、提交' },
  { key: 'supervisor', label: '片区主管', user: '周抽查', desc: '抽查地块、填写批注、标记抽查' },
  { key: 'auditor', label: '合作社审核员', user: '陈确认', desc: '确认提交批次，整批锁定生成结果' }
]

function loadPersisted() {
  try {
    const raw = localStorage.getItem(LS_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

let subSeq = 0
function genSubId(existingCount = 0) {
  // 序号在页面会话内递增, 并参考持久化中已有批次数, 避免刷新后与历史 ID 撞号
  subSeq = Math.max(subSeq + 1, existingCount + 1)
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `SUB-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${String(subSeq).padStart(3, '0')}`
}

export const usePlatform = defineStore('platform', () => {
  const persisted = loadPersisted()

  // ---- 角色 ----
  const role = ref(localStorage.getItem(ROLE_KEY) || 'surveyor')
  const roleMeta = computed(() => ROLES.find((r) => r.key === role.value) || ROLES[0])
  const canEdit = computed(() => role.value === 'surveyor')

  function setRole(r) {
    role.value = r
    localStorage.setItem(ROLE_KEY, r)
  }

  // ---- 台账数据 (2万行, shallowRef 避免深度代理开销) ----
  const plots = shallowRef(
    persisted.plots && Array.isArray(persisted.plots) && persisted.plots.length
      ? persisted.plots
      : generateLedger(20000)
  )

  // 任意工作流变更后递增, 驱动基于普通对象的派生计算
  const tick = ref(0)
  function bump() {
    tick.value++
  }

  // ---- 本地暂存: plotId -> { variety?, area?, trees? } (原始输入字符串) ----
  const staged = reactive(persisted.staged || {})

  // ---- 主管批注: plotId -> { text, by, at, spotChecked } ----
  const comments = reactive(persisted.comments || {})

  // ---- 提交记录 ----
  const submissions = ref(persisted.submissions || [])

  // ---- 已提交生效值 (由成功批次派生): plotId -> { variety, area, trees, submitId, approved } ----
  const appliedMap = reactive({})
  function rebuildApplied() {
    Object.keys(appliedMap).forEach((k) => delete appliedMap[k])
    for (const sub of submissions.value) {
      for (const item of sub.success || []) {
        appliedMap[item.plotId] = {
          ...item.values,
          submitId: sub.id,
          approved: sub.status === 'approved'
        }
      }
    }
  }
  rebuildApplied()

  const lockedIds = computed(() => {
    tick.value // 依赖
    const set = new Set()
    for (const sub of submissions.value) {
      if (sub.status === 'approved') (sub.success || []).forEach((i) => set.add(i.plotId))
    }
    return set
  })

  const pendingSubmitIds = computed(() => {
    tick.value
    const set = new Set()
    for (const sub of submissions.value) {
      if (sub.status === 'pending') (sub.success || []).forEach((i) => set.add(i.plotId))
    }
    return set
  })

  // ---- 定位焦点 (提交记录"定位失败行" -> 核对页滚动) ----
  const focusPlotId = ref('')
  const focusNonce = ref(0)
  function focusPlot(pid) {
    focusPlotId.value = pid
    focusNonce.value++
  }

  // ---------- 持久化 (轻量防抖) ----------
  let saveTimer = null
  function persist() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(
          LS_KEY,
          JSON.stringify({
            staged: JSON.parse(JSON.stringify(staged)),
            comments: JSON.parse(JSON.stringify(comments)),
            submissions: submissions.value
          })
        )
      } catch (e) {
        console.warn('本地状态持久化失败', e)
      }
    }, 300)
  }

  // ---------- 查询 helpers ----------
  const plotById = computed(() => {
    const m = new Map()
    for (const p of plots.value) m.set(p.id, p)
    return m
  })

  /** 地块当前生效三要素: 台账原值 -> 已提交值 -> 本地暂存 */
  function effective(plot) {
    const applied = appliedMap[plot.id]
    const base = applied || plot
    const draft = staged[plot.id]
    const merged = resolveTriple(base, draft || {})
    return {
      variety: merged.variety === undefined || merged.variety === null ? '' : merged.variety,
      area: merged.area === undefined || merged.area === null ? '' : merged.area,
      trees: merged.trees === undefined || merged.trees === null ? '' : merged.trees
    }
  }

  function errorsOf(plot) {
    return validateTriple(effective(plot))
  }

  function rowState(plot) {
    if (lockedIds.value.has(plot.id)) return 'locked'
    if (pendingSubmitIds.value.has(plot.id)) return 'submitted'
    if (staged[plot.id]) return 'checking'
    return 'pending'
  }

  function isLocked(plot) {
    return lockedIds.value.has(plot.id)
  }

  const stagedCount = computed(() => Object.keys(staged).length)
  const commentCount = computed(() => Object.keys(comments).length)
  const lockedCount = computed(() => lockedIds.value.size)
  const submittedCount = computed(() => {
    let n = 0
    for (const sub of submissions.value) {
      if (sub.status === 'pending') n += (sub.success || []).length
    }
    return n
  })

  const invalidCount = computed(() => {
    tick.value
    let n = 0
    for (const p of plots.value) {
      if (validateTriple(effective(p)).length) n++
    }
    return n
  })

  // ---------- 暂存编辑 ----------
  function setField(plotId, field, value) {
    if (!staged[plotId]) staged[plotId] = {}
    staged[plotId][field] = value
    bump()
    persist()
  }

  /** 批量写同一字段到多行 (拖选填充 / 批量修订) */
  function batchSetField(plotIds, field, value) {
    let n = 0
    for (const pid of plotIds) {
      const plot = plotById.value.get(pid)
      if (!plot || isLocked(plot)) continue
      if (!staged[pid]) staged[pid] = {}
      staged[pid][field] = value
      n++
    }
    bump()
    persist()
    return n
  }

  /** 批量写多字段 (粘贴区域) patch: { pid: {field: value} } */
  function applyPastePatch(patchByPid) {
    let n = 0
    for (const [pid, patch] of Object.entries(patchByPid)) {
      const plot = plotById.value.get(pid)
      if (!plot || isLocked(plot)) continue
      if (!staged[pid]) staged[pid] = {}
      Object.assign(staged[pid], patch)
      n++
    }
    bump()
    persist()
    return n
  }

  function discardStaged(plotId) {
    delete staged[plotId]
    bump()
    persist()
  }

  /** 清除某行某个字段的暂存 (编辑中按 Esc 回退) */
  function clearStagedField(plotId, field) {
    if (staged[plotId]) {
      delete staged[plotId][field]
      if (Object.keys(staged[plotId]).length === 0) delete staged[plotId]
    }
    bump()
    persist()
  }

  function clearAllStaged() {
    Object.keys(staged).forEach((k) => delete staged[k])
    bump()
    persist()
  }

  // ---------- 主管批注 / 抽查 ----------
  function setComment(plotId, text, spotChecked) {
    const meta = roleMeta.value
    const old = comments[plotId] || {}
    comments[plotId] = {
      text: text !== undefined ? text : old.text || '',
      by: meta.user,
      role: meta.label,
      at: nowText(),
      spotChecked: spotChecked !== undefined ? spotChecked : !!old.spotChecked
    }
    bump()
    persist()
  }

  function toggleSpot(plotId) {
    const old = comments[plotId] || { text: '' }
    comments[plotId] = {
      ...old,
      spotChecked: !old.spotChecked,
      by: old.by || roleMeta.value.user,
      role: old.role || roleMeta.value.label,
      at: nowText()
    }
    bump()
    persist()
  }

  // ---------- 统一提交: 把全部暂存组装成一次提交 ----------
  function submitStaged() {
    const ids = Object.keys(staged)
    if (!ids.length) return null

    const success = []
    const failed = []

    for (const pid of ids) {
      const plot = plotById.value.get(pid)
      if (!plot) {
        delete staged[pid]
        continue
      }
      if (isLocked(plot)) {
        // 已锁定行的改动不应存在, 直接清掉
        delete staged[pid]
        continue
      }
      const patch = { ...staged[pid] }
      const triple = effective(plot)
      const reasons = validateTriple(triple).map((e) => e.message)

      if (reasons.length) {
        failed.push({
          plotId: pid,
          plotNo: plot.plotNo,
          district: plot.district,
          village: plot.village,
          patch,
          values: { ...triple },
          reasons
        })
        // 失败行保留在暂存区
        continue
      }

      // 合规 -> 组装成功明细 (含相对提交前值的改动)
      const before = appliedMap[pid] || {
        variety: plot.variety,
        area: plot.area,
        trees: plot.trees
      }
      const values = {
        variety: normalizeVarietyCode(triple.variety),
        area: toNumber(triple.area),
        trees: toNumber(triple.trees)
      }
      const changes = []
      if (String(before.variety) !== String(values.variety)) {
        changes.push({ field: '品种代码', from: before.variety || '—', to: values.variety })
      }
      if (toNumber(before.area) !== values.area) {
        changes.push({ field: '面积(亩)', from: before.area ?? '—', to: values.area })
      }
      if (toNumber(before.trees) !== values.trees) {
        changes.push({ field: '株数(株)', from: before.trees ?? '—', to: values.trees })
      }
      success.push({
        plotId: pid,
        plotNo: plot.plotNo,
        district: plot.district,
        village: plot.village,
        changes,
        values
      })
      delete staged[pid]
    }

    const record = {
      id: genSubId(submissions.value.length),
      createdAt: nowText(),
      submitter: `${roleMeta.value.label} · ${roleMeta.value.user}`,
      totalStaged: ids.length,
      successCount: success.length,
      failCount: failed.length,
      success,
      failed,
      status: success.length ? 'pending' : 'failed',
      approvedAt: '',
      approver: ''
    }
    submissions.value.unshift(record)
    rebuildApplied()
    bump()
    persist()
    return record
  }

  /** 审核员确认 -> 整批锁定 */
  function approveSubmission(subId) {
    const sub = submissions.value.find((s) => s.id === subId)
    if (!sub || sub.status !== 'pending') return false
    sub.status = 'approved'
    sub.approvedAt = nowText()
    sub.approver = `${roleMeta.value.label} · ${roleMeta.value.user}`
    rebuildApplied()
    bump()
    persist()
    return true
  }

  /** 删除一条提交记录 (仅用于清理 failed 空批次等) */
  function removeSubmission(subId) {
    submissions.value = submissions.value.filter((s) => s.id !== subId)
    rebuildApplied()
    bump()
    persist()
  }

  // ---------- 台账导入 / 重置 ----------
  function importPlots(newPlots) {
    plots.value = newPlots
    Object.keys(staged).forEach((k) => delete staged[k])
    Object.keys(comments).forEach((k) => delete comments[k])
    submissions.value = []
    rebuildApplied()
    bump()
    persist()
  }

  function resetDemo() {
    plots.value = generateLedger(20000)
    Object.keys(staged).forEach((k) => delete staged[k])
    Object.keys(comments).forEach((k) => delete comments[k])
    submissions.value = []
    rebuildApplied()
    bump()
    persist()
  }

  function varietyName(code) {
    return varietyOf(code)?.name || ''
  }

  return {
    role, roleMeta, setRole, canEdit, ROLES,
    plots, tick,
    staged, comments, submissions, appliedMap,
    lockedIds, pendingSubmitIds,
    focusPlotId, focusNonce, focusPlot,
    plotById, effective, errorsOf, rowState, isLocked,
    stagedCount, commentCount, lockedCount, submittedCount, invalidCount,
    setField, batchSetField, applyPastePatch, discardStaged, clearStagedField, clearAllStaged,
    setComment, toggleSpot,
    submitStaged, approveSubmission, removeSubmission,
    importPlots, resetDemo, varietyName,
    persist
  }
})
