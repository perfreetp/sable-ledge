import { db, nowStr } from './db.js'
import { buildAcquisition, alignPeakRows, buildTemplates, ROUND } from './spectrum-util.js'

const ANALYST = { id: 'u-analyst', name: '林知夏', role: 'analyst', title: '质谱分析员 · 峰表校准', color: '#0e8a8f' }
const SUPERVISOR = { id: 'u-supervisor', name: '周砚舟', role: 'supervisor', title: '实验室主管 · 复核签字放行', color: '#6d5dfc' }

function signatureDataUrl(name) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="84" viewBox="0 0 240 84">` +
    `<rect width="240" height="84" fill="#ffffff"/>` +
    `<path d="M28 64 C 70 52, 120 72, 200 58" stroke="#23304a" stroke-width="2.2" fill="none" opacity="0.65" stroke-linecap="round"/>` +
    `<text x="120" y="50" font-family="'Segoe Script','STXingkai','STKaiti','KaiTi',cursive" font-size="36" fill="#23304a" text-anchor="middle" transform="rotate(-3 120 42)">${name}</text>` +
    `</svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

function insertUser(u, at) {
  db.prepare('INSERT INTO users (id,name,role,title,color,created_at) VALUES (?,?,?,?,?,?)').run(
    u.id, u.name, u.role, u.title, u.color, at,
  )
}

function addAudit(e) {
  db.prepare(
    `INSERT INTO audit_events (id,case_id,actor_id,actor_name,role,action,entity,summary,detail,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    e.id, e.caseId, e.actorId ?? null, e.actorName ?? null, e.role ?? null,
    e.action, e.entity ?? null, e.summary, e.detail ? JSON.stringify(e.detail) : null, e.at,
  )
}

function addAction(a) {
  db.prepare(
    `INSERT INTO review_actions (id,case_id,version_id,level,type,actor_id,actor_name,role,comment,signature,detail,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    a.id, a.caseId, a.versionId ?? null, a.level ?? null, a.type,
    a.actorId, a.actorName, a.role, a.comment ?? null, a.signature ?? null,
    a.detail ? JSON.stringify(a.detail) : null, a.at,
  )
}

/**
 * 写入一个谱图版本(某级别的第 N 版), 含 A/B 两次采集曲线与峰表。
 * 校峰校准按共享模板 tid 做小幅 RT 修正, 保持 A/B 可对齐。
 */
function seedVersion(caseId, level, v, seedBase) {
  const short = caseId.replace(/^case-/, '')
  const versionId = `ver-${short}-${level.toLowerCase()}-v${v.no}`
  db.prepare(
    `INSERT INTO versions (id,case_id,level,version_no,source,note,created_by,created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
  ).run(versionId, caseId, level, v.no, v.source ?? 'seed', v.note ?? null, v.by ?? ANALYST.id, v.at)

  const profile = v.profile ?? {}
  const templateSeed = seedBase + (level === 'MS1' ? 10 : 900) + v.no * 37
  const templates = buildTemplates({ seed: templateSeed, level })
  const A = buildAcquisition({ templates, seed: templateSeed + 1000, level, side: 'A', profile })
  const B = buildAcquisition({ templates, seed: templateSeed + 2000, level, side: 'B', profile })

  // 校峰: 在对应侧的模板峰上做小幅保留时间修正
  for (const cal of v.calibrations ?? []) {
    const target = cal.side === 'A' ? A.peaks : B.peaks
    const pk = target.find((p) => String(p.tid) === String(cal.tid))
    if (pk) {
      cal.fromRt = pk.rt
      if (cal.rtDelta != null) pk.rt = ROUND(pk.rt + cal.rtDelta, 3)
      cal.toRt = pk.rt
      if (cal.abundance != null) pk.abundance = cal.abundance
      pk._calibrated = true
      pk._updatedAt = cal.at ?? v.at
    }
  }

  const sideLabel = (s) => (s === 'A' ? '第一次采集 · 原始通道' : '第二次采集 · 平行复核')
  const insertAcq = (side, data) => {
    const acqId = `acq-${versionId}-${side}`
    db.prepare(
      `INSERT INTO acquisitions (id,version_id,case_id,level,side,side_label,acquired_at,method,point_count,rt_min,rt_max,points)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      acqId, versionId, caseId, level, side, sideLabel(side), v.at,
      level === 'MS1' ? 'LC-MS/MS 一级全扫描 (ESI+)' : 'LC-MS/MS 二级子离子扫描 (MRM)',
      data.pointCount, data.rtMin, data.rtMax, JSON.stringify(data.points),
    )
    for (const p of data.peaks) {
      const pid = `pk-${acqId}-${String(p.seq).padStart(2, '0')}`
      db.prepare(
        `INSERT INTO peaks (id,acq_id,version_id,case_id,level,side,seq,rt,height,area,abundance,mz,assignment,calibrated,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        pid, acqId, versionId, caseId, level, side, p.seq, p.rt, p.height, p.area,
        p.abundance, p.mz ?? null, p.assignment ?? null, p._calibrated ? 1 : 0, p._updatedAt ?? null,
      )
    }
  }
  insertAcq('A', A)
  insertAcq('B', B)

  const rows = alignPeakRows(A.peaks, B.peaks, 0.15)
  return { versionId, rows, warnCount: rows.filter((r) => r.warn).length, pairCount: rows.filter((r) => r.left && r.right).length }
}

function calAuditId(caseId, level, vno, cal) {
  return `ae-${caseId}-${level.toLowerCase()}-v${vno}-cal-${cal.side}${cal.tid}`
}

function writeCalAudits(caseId, level, v) {
  for (const cal of v.calibrations ?? []) {
    addAudit({
      id: calAuditId(caseId, level, v.no, cal), caseId,
      actorId: ANALYST.id, actorName: ANALYST.name, role: 'analyst',
      action: 'calibrate_peak', entity: `peak-${cal.side}-tid${cal.tid}`,
      summary: `校峰：${level} v${v.no} ${cal.side} 侧峰位保留时间 ${cal.fromRt ?? '?'} → ${cal.toRt ?? '?'} min`,
      detail: {
        level, versionNo: v.no, side: cal.side, tid: cal.tid, field: 'rt',
        from: cal.fromRt ?? null, to: cal.toRt ?? null,
      },
      at: cal.at ?? v.at,
    })
  }
}

// ---------------------------------------------------------------------------
// 案件剧本
// warnIdx = B 侧被施加丰度扰动的共享模板 tid; shiftIdx = B 侧 RT 漂移的 tid
// ---------------------------------------------------------------------------
const CASES = [
  {
    id: 'case-caff-01', code: 'MS-20261201-001', sampleName: '红茶浸出液 C-118', analyte: '咖啡因',
    matrix: '红茶水提物', instrument: 'AB Sciex 4500 · LC-MS/MS',
    status: 'approved', analystId: ANALYST.id,
    createdAt: '2026-12-01 08:40:12', updatedAt: '2026-12-01 16:05:44',
    submittedAt: '2026-12-01 14:02:10', approvedAt: '2026-12-01 16:05:44',
    seedBase: 1101,
    ms1: { no: 1, at: '2026-12-01 09:05:22', profile: { warnIdx: [2, 7], shiftIdx: 10, extraA: true, extraB: true },
      calibrations: [
        { side: 'A', tid: 4, rtDelta: 0.035, at: '2026-12-01 10:12:40' },
        { side: 'B', tid: 6, rtDelta: -0.028, at: '2026-12-01 10:18:05' },
      ] },
    ms2: { no: 1, at: '2026-12-01 09:31:50', profile: { warnIdx: [1, 5], shiftIdx: 8, extraA: true },
      calibrations: [{ side: 'A', tid: 3, rtDelta: 0.041, at: '2026-12-01 10:26:11' }] },
    flow: 'approved',
  },
  {
    // 主推演示案件: 待复核 + 黄行密集
    id: 'case-amy-02', code: 'MS-20261202-002', sampleName: '尿液样本 U-207', analyte: '苯丙胺',
    matrix: '人尿液（酶解）', instrument: 'Thermo TSQ Quantis · LC-MS/MS',
    status: 'pending', analystId: ANALYST.id,
    createdAt: '2026-12-02 09:12:30', updatedAt: '2026-12-05 15:40:02',
    submittedAt: '2026-12-05 15:40:02',
    seedBase: 2202,
    ms1: { no: 1, at: '2026-12-02 09:40:18', profile: { warnIdx: [3, 8, 12], warnFactor: { 3: 0.5, 8: 0.55, 12: 1.7 }, shiftIdx: 6, extraA: true, extraB: true },
      calibrations: [
        { side: 'A', tid: 5, rtDelta: 0.046, at: '2026-12-02 11:02:55' },
        { side: 'B', tid: 9, rtDelta: -0.033, at: '2026-12-02 11:20:31' },
        { side: 'A', tid: 2, rtDelta: 0.021, at: '2026-12-02 11:31:09' },
      ] },
    ms2: { no: 1, at: '2026-12-02 10:05:44', profile: { warnIdx: [2, 6, 9], warnFactor: { 6: 2.2 }, shiftIdx: 4, extraB: true },
      calibrations: [{ side: 'B', tid: 4, rtDelta: 0.037, at: '2026-12-02 11:42:18' }] },
    flow: 'pending',
  },
  {
    // 退回案件: 退回意见挂在 MS1 v1; v2 为整改后新版本
    id: 'case-clen-03', code: 'MS-20261203-003', sampleName: '猪配合饲料 F-033', analyte: '克伦特罗',
    matrix: '猪饲料（固体）', instrument: 'Waters Xevo TQ-S · LC-MS/MS',
    status: 'rejected', analystId: ANALYST.id,
    createdAt: '2026-12-03 10:02:11', updatedAt: '2026-12-04 09:24:50',
    submittedAt: '2026-12-03 15:40:26',
    seedBase: 3303,
    ms1: {
      versions: [
        { no: 1, at: '2026-12-03 10:12:07', note: '首次上传一级谱图', profile: { warnIdx: [2, 5, 9, 13], shiftIdx: 7, extraA: true, extraB: true },
          calibrations: [{ side: 'A', tid: 6, rtDelta: 0.052, at: '2026-12-03 11:05:42' }] },
        { no: 2, at: '2026-12-04 09:18:33', note: '按退回意见重新积分并对齐保留时间后重传', source: 'upload',
          profile: { warnIdx: [4, 10], shiftIdx: null, extraA: false, extraB: false },
          calibrations: [
            { side: 'A', tid: 7, rtDelta: 0.018, at: '2026-12-04 09:22:10' },
            { side: 'B', tid: 7, rtDelta: -0.012, at: '2026-12-04 09:23:47' },
          ] },
      ],
    },
    ms2: { no: 1, at: '2026-12-03 10:36:52', profile: { warnIdx: [3, 7], shiftIdx: 5, extraA: true },
      calibrations: [{ side: 'A', tid: 5, rtDelta: 0.044, at: '2026-12-03 11:18:26' }] },
    flow: 'rejected',
    reject: {
      at: '2026-12-03 17:22:08',
      versionId: 'ver-case-clen-03-ms1-v1', level: 'MS1',
      comment: '一级谱图 v1 中 6.3 min 附近峰位两次采集保留时间偏差超过 0.3 min；另有 3 个峰丰度偏差 >15 个百分点（表中黄行）。请重新核对积分窗口与 RT 对齐，上传新版本后再提交。',
    },
  },
  {
    id: 'case-acet-04', code: 'MS-20261204-004', sampleName: '急诊全血 B-512', analyte: '对乙酰氨基酚',
    matrix: '人全血', instrument: 'Agilent 6470 · LC-MS/MS',
    status: 'draft', analystId: ANALYST.id,
    createdAt: '2026-12-04 13:20:45', updatedAt: '2026-12-06 08:58:12',
    seedBase: 4404,
    ms1: { no: 1, at: '2026-12-04 13:32:19', profile: { warnIdx: [1, 6], shiftIdx: 9, extraB: true },
      calibrations: [
        { side: 'A', tid: 3, rtDelta: 0.026, at: '2026-12-06 08:40:22' },
        { side: 'B', tid: 4, rtDelta: -0.022, at: '2026-12-06 08:55:03' },
      ] },
    ms2: { no: 1, at: '2026-12-04 13:58:03', profile: { warnIdx: [4], shiftIdx: 2 },
      calibrations: [{ side: 'A', tid: 2, rtDelta: 0.019, at: '2026-12-06 08:58:12' }] },
    flow: 'draft',
  },
  {
    id: 'case-morph-05', code: 'MS-20261205-005', sampleName: '染毒毛发 H-091', analyte: '吗啡',
    matrix: '头发（段剪）', instrument: 'Waters Xevo TQ-S · LC-MS/MS',
    status: 'pending', analystId: ANALYST.id,
    createdAt: '2026-12-05 11:05:00', updatedAt: '2026-12-06 09:02:41',
    submittedAt: '2026-12-06 09:02:41',
    seedBase: 5505,
    ms1: { no: 1, at: '2026-12-05 11:20:36', profile: { warnIdx: [2, 5, 11], warnFactor: { 11: 2.4 }, shiftIdx: 8, extraA: true },
      calibrations: [{ side: 'B', tid: 8, rtDelta: -0.031, at: '2026-12-05 14:12:50' }] },
    ms2: { no: 1, at: '2026-12-05 11:47:21', profile: { warnIdx: [1, 4, 8], shiftIdx: 6, extraB: true, extraA: true },
      calibrations: [
        { side: 'A', tid: 6, rtDelta: 0.029, at: '2026-12-05 14:26:33' },
        { side: 'B', tid: 3, rtDelta: -0.017, at: '2026-12-05 14:31:09' },
      ] },
    flow: 'pending',
  },
  {
    id: 'case-querc-06', code: 'MS-20261206-006', sampleName: '槐花蕾提取物 P-024', analyte: '槲皮素',
    matrix: '植物乙醇提取物', instrument: 'Thermo Orbitrap Exploris 120 · HRMS',
    status: 'approved', analystId: ANALYST.id,
    createdAt: '2026-12-06 07:40:10', updatedAt: '2026-12-06 10:26:37',
    submittedAt: '2026-12-06 09:15:50', approvedAt: '2026-12-06 10:26:37',
    seedBase: 6606,
    ms1: { no: 1, at: '2026-12-06 07:58:44', profile: { warnIdx: [3], shiftIdx: null },
      calibrations: [{ side: 'A', tid: 7, rtDelta: 0.024, at: '2026-12-06 08:40:12' }] },
    ms2: { no: 1, at: '2026-12-06 08:22:09', profile: { warnIdx: [2, 7], shiftIdx: 5, extraB: true },
      calibrations: [{ side: 'B', tid: 5, rtDelta: -0.026, at: '2026-12-06 08:52:44' }] },
    flow: 'approved',
  },
]

/**
 * 把全部种子时间戳整体平移, 使最新一条记录距当前约 12 分钟,
 * 保证演示数据的"更新时间"永远早于真实当前时间、新建案件能排在最前。
 * 剧本内的相对先后与日期跨度保持不变。
 */
function shiftSeedTimestamps(database) {
  const cols = [
    ['users', 'created_at'],
    ['cases', 'created_at'], ['cases', 'updated_at'], ['cases', 'submitted_at'], ['cases', 'approved_at'],
    ['versions', 'created_at'],
    ['acquisitions', 'acquired_at'],
    ['peaks', 'updated_at'],
    ['review_actions', 'created_at'],
    ['audit_events', 'created_at'],
  ]
  const parseLocal = (s) => new Date(String(s).replace(' ', 'T')).getTime()
  let max = 0
  const scanned = cols.map(([t, c]) => database.prepare(`SELECT id, ${c} AS ts FROM ${t} WHERE ${c} IS NOT NULL`).all())
  for (const rows of scanned) for (const r of rows) max = Math.max(max, parseLocal(r.ts))
  const shift = Date.now() - max - 12 * 60 * 1000
  if (!Number.isFinite(shift) || Math.abs(shift) < 1000) return
  for (const [t, c] of cols) {
    const rows = database.prepare(`SELECT id, ${c} AS ts FROM ${t} WHERE ${c} IS NOT NULL`).all()
    const upd = database.prepare(`UPDATE ${t} SET ${c} = ? WHERE id = ?`)
    for (const r of rows) upd.run(nowStr(new Date(parseLocal(r.ts) + shift)), r.id)
  }
}

export function seedDatabase(database = db) {
  const flag = database.prepare('SELECT value FROM meta WHERE key = ?').get('seeded')
  if (flag?.value === '1') return { skipped: true }

  insertUser(ANALYST, '2026-11-01 09:00:00')
  insertUser(SUPERVISOR, '2026-11-01 09:05:00')

  const selfCheck = []

  for (const c of CASES) {
    database.prepare(
      `INSERT INTO cases (id,code,sample_name,analyte,matrix,instrument,analyst_id,status,
        current_ms1_version,current_ms2_version,submit_snapshot,created_at,updated_at,submitted_at,approved_at,signed_by,signature,sign_comment)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      c.id, c.code, c.sampleName, c.analyte, c.matrix, c.instrument, c.analystId, c.status,
      c.ms1.versions ? Math.max(...c.ms1.versions.map((v) => v.no)) : c.ms1.no,
      c.ms2.versions ? Math.max(...c.ms2.versions.map((v) => v.no)) : c.ms2.no,
      null, c.createdAt, c.updatedAt, c.submittedAt ?? null, c.approvedAt ?? null,
      c.flow === 'approved' ? SUPERVISOR.name : null,
      c.flow === 'approved' ? signatureDataUrl(SUPERVISOR.name) : null,
      c.flow === 'approved' ? '谱图叠加一致，峰表对齐与偏差复核无误，同意放行。' : null,
    )

    const seedLevel = (level, cfg, baseOffset) => {
      const vers = cfg.versions ?? [cfg]
      for (const v of vers) {
        const r = seedVersion(c.id, level, v, c.seedBase + baseOffset)
        selfCheck.push({ case: c.code, level, v: v.no, ...r })
        addAudit({
          id: `ae-${c.id}-${level.toLowerCase()}-v${v.no}-upload`, caseId: c.id,
          actorId: ANALYST.id, actorName: ANALYST.name, role: 'analyst',
          action: 'upload_version', entity: r.versionId,
          summary: `上传${level === 'MS1' ? '一级' : '二级'}谱图 ${c.code} · ${level} v${v.no}（A/B 两次采集，${v.note ?? '原始谱图'}）`,
          detail: { level, versionNo: v.no, warnRows: r.warnCount, alignedPairs: r.pairCount },
          at: v.at,
        })
        writeCalAudits(c.id, level, v)
      }
    }
    seedLevel('MS1', c.ms1, 0)
    seedLevel('MS2', c.ms2, 5000)

    // ---- 提交流转 ----
    if (c.flow === 'pending' || c.flow === 'approved' || c.flow === 'rejected') {
      const ms1Max = c.ms1.versions ? Math.max(...c.ms1.versions.map((v) => v.no)) : c.ms1.no
      const ms2Max = c.ms2.versions ? Math.max(...c.ms2.versions.map((v) => v.no)) : c.ms2.no
      const snap = {
        MS1: `ver-${c.id.replace(/^case-/, '')}-ms1-v${ms1Max}`,
        MS2: `ver-${c.id.replace(/^case-/, '')}-ms2-v${ms2Max}`,
      }
      // 退回案件的提交快照指向被退回的 v1(历史事实)
      if (c.flow === 'rejected') snap.MS1 = c.reject.versionId
      database.prepare('UPDATE cases SET submit_snapshot = ? WHERE id = ?').run(JSON.stringify(snap), c.id)
      addAction({
        id: `ra-${c.id}-submit`, caseId: c.id, type: 'submit', versionId: snap.MS1, level: 'MS1',
        actorId: ANALYST.id, actorName: ANALYST.name, role: 'analyst',
        comment: '一级、二级谱图已上传并完成峰表校准，两侧峰按保留时间对齐复核，请主管审核签字。',
        detail: { snapshot: snap }, at: c.submittedAt,
      })
      addAudit({
        id: `ae-${c.id}-submit`, caseId: c.id, actorId: ANALYST.id, actorName: ANALYST.name, role: 'analyst',
        action: 'submit', entity: `case-${c.id}`,
        summary: '分析员提交复核单，流转至「待复核」',
        detail: { snapshot: snap }, at: c.submittedAt,
      })
    }

    if (c.flow === 'rejected' && c.reject) {
      addAction({
        id: `ra-${c.id}-reject`, caseId: c.id, versionId: c.reject.versionId, level: c.reject.level,
        type: 'reject', actorId: SUPERVISOR.id, actorName: SUPERVISOR.name, role: 'supervisor',
        comment: c.reject.comment, detail: { attachedToVersion: c.reject.versionId }, at: c.reject.at,
      })
      addAudit({
        id: `ae-${c.id}-reject`, caseId: c.id, actorId: SUPERVISOR.id, actorName: SUPERVISOR.name, role: 'supervisor',
        action: 'reject', entity: c.reject.versionId,
        summary: `主管退回复核单，退回意见挂在 ${c.reject.level} v1 谱图版本上`,
        detail: { versionId: c.reject.versionId, level: c.reject.level, comment: c.reject.comment }, at: c.reject.at,
      })
    }

    if (c.flow === 'approved') {
      const sig = signatureDataUrl(SUPERVISOR.name)
      addAction({
        id: `ra-${c.id}-approve`, caseId: c.id, type: 'approve',
        actorId: SUPERVISOR.id, actorName: SUPERVISOR.name, role: 'supervisor',
        comment: '谱图叠加一致性良好，峰表对齐与丰度偏差复核通过，签字放行。',
        signature: sig, detail: { signedAt: c.approvedAt }, at: c.approvedAt,
      })
      addAudit({
        id: `ae-${c.id}-approve`, caseId: c.id, actorId: SUPERVISOR.id, actorName: SUPERVISOR.name, role: 'supervisor',
        action: 'approve', entity: `case-${c.id}`,
        summary: '主管复核通过并手写签字，复核单放行归档',
        detail: { comment: '谱图叠加一致，峰表对齐与偏差复核无误，同意放行。', signedAt: c.approvedAt }, at: c.approvedAt,
      })
    }
  }

  shiftSeedTimestamps(database)
  database.prepare('INSERT INTO meta (key,value) VALUES (?,?)').run('seeded', '1')
  return { skipped: false, selfCheck }
}
