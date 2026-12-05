import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { existsSync, createReadStream } from 'node:fs'
import { join, normalize, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { db, initSchema, resetAllTables, nowStr, serverRoot } from './db.js'
import { seedDatabase } from './seed.js'
import { detectPeaksFromPoints, buildTemplates, buildAcquisition } from './spectrum-util.js'

initSchema()
const seedResult = seedDatabase()
if (!seedResult.skipped) {
  const warn = seedResult.selfCheck.filter((s) => s.warnCount > 0)
  console.log(`[seed] 已写入 ${seedResult.selfCheck.length} 个谱图版本; 含黄行版本 ${warn.length} 个`)
  for (const s of seedResult.selfCheck) {
    console.log(`  - ${s.case} ${s.level} v${s.v}: 对齐 ${s.pairCount} 对, 黄行 ${s.warnCount}`)
  }
}

const PORT = Number(process.env.PORT || 3301)
const HOST = process.env.HOST || '127.0.0.1'
const DIST_DIR = join(serverRoot, '..', 'dist')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

// ---------------------------------------------------------------- helpers
function sendJson(res, status, body) {
  const buf = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
  })
  res.end(buf)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > 8 * 1024 * 1024) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (e) {
        reject(new Error('JSON 解析失败: ' + e.message))
      }
    })
    req.on('error', reject)
  })
}

const rowToCamel = (r) => {
  if (!r) return null
  const out = {}
  for (const [k, v] of Object.entries(r)) {
    const camel = k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
    out[camel] = v
  }
  return out
}

function getCaseOr404(id, res) {
  const row = db.prepare('SELECT * FROM cases WHERE id = ?').get(id)
  if (!row) {
    sendJson(res, 404, { error: `复核单不存在: ${id}` })
    return null
  }
  return row
}

function buildCaseDetail(caseRow) {
  const c = rowToCamel(caseRow)
  const analyst = db.prepare('SELECT * FROM users WHERE id = ?').get(c.analystId)
  c.analyst = analyst ? rowToCamel(analyst) : null
  if (c.submitSnapshot) {
    try { c.submitSnapshot = JSON.parse(c.submitSnapshot) } catch { /* keep */ }
  }

  const versions = db.prepare('SELECT * FROM versions WHERE case_id = ? ORDER BY level, version_no').all(c.id)
  c.versions = versions.map((vRow) => {
    const v = rowToCamel(vRow)
    const acqs = db.prepare('SELECT * FROM acquisitions WHERE version_id = ? ORDER BY side').all(v.id)
    v.acquisitions = acqs.map((aRow) => {
      const a = rowToCamel(aRow)
      try { a.points = JSON.parse(a.points) } catch { a.points = [] }
      a.peaks = db.prepare('SELECT * FROM peaks WHERE acq_id = ? ORDER BY seq').all(a.id).map(rowToCamel)
      return a
    })
    v.rejections = db
      .prepare("SELECT * FROM review_actions WHERE case_id = ? AND type = 'reject' AND version_id = ? ORDER BY created_at")
      .all(c.id, v.id)
      .map(rowToCamel)
    return v
  })

  c.actions = db.prepare('SELECT * FROM review_actions WHERE case_id = ? ORDER BY created_at').all(c.id).map(rowToCamel)
  c.audit = db.prepare('SELECT * FROM audit_events WHERE case_id = ? ORDER BY created_at').all(c.id).map(rowToCamel)
  return c
}

function writeAudit({ caseId, actorId, action, entity, summary, detail, at }) {
  const user = actorId ? db.prepare('SELECT * FROM users WHERE id = ?').get(actorId) : null
  db.prepare(
    `INSERT INTO audit_events (id,case_id,actor_id,actor_name,role,action,entity,summary,detail,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    `ae-${randomUUID().replace(/-/g, '').slice(0, 16)}`, caseId, actorId ?? null,
    user?.name ?? null, user?.role ?? null, action, entity ?? null, summary,
    detail ? JSON.stringify(detail) : null, at ?? nowStr(),
  )
}

/** 上传时未提供文件: 生成一对带可控差异的模拟采集数据 */
function mockSidePair(level) {
  const seedBase = Math.floor(Math.random() * 1_000_000)
  const templates = buildTemplates({ seed: seedBase, level })
  const profile = level === 'MS1'
    ? { warnIdx: [2, 6, 10], shiftIdx: 7, extraA: true, extraB: true }
    : { warnIdx: [1, 4, 8], shiftIdx: 5, extraA: true, extraB: true }
  const A = buildAcquisition({ templates, seed: seedBase + 1000, level, side: 'A', profile })
  const B = buildAcquisition({ templates, seed: seedBase + 2000, level, side: 'B', profile })
  const clean = (d) => ({
    points: d.points,
    peaks: d.peaks.map((p) => ({
      seq: p.seq, rt: p.rt, height: p.height, area: p.area, abundance: p.abundance,
      mz: p.mz ?? null, assignment: p.assignment,
    })),
  })
  return [clean(A), clean(B)]
}

/** 把上传的单侧谱图载荷规范成 { points, peaks } */
function normalizeSidePayload(payload, fallbackSeed) {
  if (!payload) return null
  let points = Array.isArray(payload.points) ? payload.points : []
  points = points
    .map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [Number(p.rt ?? p.x), Number(p.intensity ?? p.y ?? p.value)]))
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .sort((a, b) => a[0] - b[0])
  let peaks = Array.isArray(payload.peaks) ? payload.peaks : []
  peaks = peaks.map((p, i) => ({
    seq: Number(p.seq ?? i + 1),
    rt: Number(p.rt ?? p.retentionTime),
    height: Number(p.height ?? p.peakHeight ?? 0),
    area: Number(p.area ?? 0),
    abundance: Number(p.abundance ?? p.relAbundance ?? 0),
    mz: p.mz != null ? Number(p.mz) : null,
    assignment: p.assignment ?? p.name ?? `检出峰 P${String(i + 1).padStart(2, '0')}`,
  })).filter((p) => Number.isFinite(p.rt))
  if (!peaks.length && points.length) {
    peaks = detectPeaksFromPoints(points)
  }
  // 若给了峰但没给丰度, 按峰高归一
  if (peaks.length && peaks.every((p) => !p.abundance)) {
    const sum = peaks.reduce((s, p) => s + (p.height || 1), 0)
    peaks.forEach((p) => { p.abundance = Math.round(((p.height || 1) / sum) * 10000) / 100 })
  }
  return { points, peaks }
}

function insertVersionWithData(caseId, level, versionNo, { note, actorId, at, source, sideA, sideB }) {
  const versionId = `ver-${caseId.replace(/^case-/, '')}-${level.toLowerCase()}-v${versionNo}-${randomUUID().replace(/-/g, '').slice(0, 6)}`
  db.prepare(
    `INSERT INTO versions (id,case_id,level,version_no,source,note,created_by,created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
  ).run(versionId, caseId, level, versionNo, source ?? 'upload', note ?? null, actorId ?? null, at)

  const insertSide = (side, data, label) => {
    const acqId = `acq-${versionId}-${side}`
    const rts = data.points.map((p) => p[0])
    db.prepare(
      `INSERT INTO acquisitions (id,version_id,case_id,level,side,side_label,acquired_at,method,point_count,rt_min,rt_max,points)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      acqId, versionId, caseId, level, side, label, at,
      level === 'MS1' ? 'LC-MS/MS 一级全扫描 (ESI+)' : 'LC-MS/MS 二级子离子扫描 (MRM)',
      data.points.length, rts.length ? Math.min(...rts) : 0, rts.length ? Math.max(...rts) : 12,
      JSON.stringify(data.points),
    )
    for (const p of data.peaks) {
      db.prepare(
        `INSERT INTO peaks (id,acq_id,version_id,case_id,level,side,seq,rt,height,area,abundance,mz,assignment,calibrated,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        `pk-${acqId}-${String(p.seq).padStart(2, '0')}`, acqId, versionId, caseId, level, side,
        p.seq, p.rt, p.height, p.area ?? 0, p.abundance, p.mz ?? null, p.assignment ?? null, 0, null,
      )
    }
  }
  insertSide('A', sideA, '第一次采集 · 上传文件 A')
  insertSide('B', sideB, '第二次采集 · 上传文件 B')
  return versionId
}

// ---------------------------------------------------------------- API routes
async function handleApi(req, res, url) {
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const method = req.method

  if (method === 'OPTIONS') {
    res.writeHead(204, corsHeaders())
    res.end()
    return
  }

  // 健康检查
  if (path === '/api/health' && method === 'GET') {
    sendJson(res, 200, { ok: true, service: 'ms-review-workbench-api', name: '质谱谱图复核模拟服务', time: new Date().toISOString(), db: 'server/data/msrw.sqlite' })
    return
  }

  // 用户(角色)
  if (path === '/api/users' && method === 'GET') {
    sendJson(res, 200, { users: db.prepare('SELECT * FROM users ORDER BY id').all().map(rowToCamel) })
    return
  }

  // 谱图采集记录(每条 = 一次采集的谱线), 支持 limit —— 端点配置"每次加载谱图条数"
  if (path === '/api/spectra' && method === 'GET') {
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 8)))
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0))
    const caseId = url.searchParams.get('caseId')
    const where = []
    const params = []
    if (caseId) { where.push('a.case_id = ?'); params.push(caseId) }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
    const total = db.prepare(`SELECT COUNT(*) n FROM acquisitions a ${whereSql}`).get(...params).n
    const items = db.prepare(
      `SELECT a.id, a.case_id AS caseId, a.version_id AS versionId, a.level, a.side, a.side_label AS sideLabel,
              a.acquired_at AS acquiredAt, a.point_count AS pointCount, a.rt_min AS rtMin, a.rt_max AS rtMax,
              v.version_no AS versionNo, c.code AS caseCode, c.sample_name AS sampleName, c.analyte AS analyte, c.status AS caseStatus
       FROM acquisitions a
       JOIN versions v ON v.id = a.version_id
       JOIN cases c ON c.id = a.case_id
       ${whereSql}
       ORDER BY a.acquired_at DESC, a.id LIMIT ? OFFSET ?`,
    ).all(...params, limit, offset)
    sendJson(res, 200, { total, limit, offset, items })
    return
  }

  // 重置种子(自检/演示用)
  if (path === '/api/admin/reset' && method === 'POST') {
    resetAllTables()
    const r = seedDatabase()
    sendJson(res, 200, { ok: true, reset: true, versions: r.selfCheck?.length ?? 0 })
    return
  }

  // 复核单列表
  if (path === '/api/cases' && method === 'GET') {
    const status = url.searchParams.get('status')
    const q = (url.searchParams.get('q') || '').trim()
    const limit = url.searchParams.get('limit')
    const where = []
    const params = []
    if (status && status !== 'all') { where.push('c.status = ?'); params.push(status) }
    if (q) {
      where.push('(c.code LIKE ? OR c.sample_name LIKE ? OR c.analyte LIKE ?)')
      const like = `%${q}%`
      params.push(like, like, like)
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
    const rows = db.prepare(
      `SELECT c.*, u.name AS analyst_name, u.color AS analyst_color
       FROM cases c LEFT JOIN users u ON u.id = c.analyst_id
       ${whereSql} ORDER BY c.updated_at DESC ${limit ? 'LIMIT ' + Math.min(200, Math.max(1, Number(limit))) : ''}`,
    ).all(...params)
    const items = rows.map((r) => {
      const c = rowToCamel(r)
      c.analystName = r.analyst_name ?? null
      c.analystColor = r.analyst_color ?? null
      c.rejectionCount = db.prepare("SELECT COUNT(*) n FROM review_actions WHERE case_id=? AND type='reject'").get(c.id).n
      return c
    })
    const counts = {
      all: db.prepare('SELECT COUNT(*) n FROM cases').get().n,
      draft: db.prepare("SELECT COUNT(*) n FROM cases WHERE status='draft'").get().n,
      pending: db.prepare("SELECT COUNT(*) n FROM cases WHERE status='pending'").get().n,
      approved: db.prepare("SELECT COUNT(*) n FROM cases WHERE status='approved'").get().n,
      rejected: db.prepare("SELECT COUNT(*) n FROM cases WHERE status='rejected'").get().n,
    }
    sendJson(res, 200, { items, counts })
    return
  }

  // 新建复核单(分析员上传首批谱图)
  if (path === '/api/cases' && method === 'POST') {
    const body = await readBody(req)
    const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(body.actorId || 'u-analyst')
    if (!actor) return sendJson(res, 400, { error: '未知操作人' })
    const code = (body.code || '').trim() || `MS-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}-${String(Math.floor(100 + Math.random() * 900))}`
    if (db.prepare('SELECT id FROM cases WHERE code = ?').get(code)) {
      return sendJson(res, 409, { error: `复核单编号已存在: ${code}` })
    }
    if (!body.sampleName || !body.analyte) return sendJson(res, 400, { error: '样品名称与目标物为必填' })

    const caseId = `case-${randomUUID().replace(/-/g, '').slice(0, 10)}`
    const at = nowStr()
    db.prepare(
      `INSERT INTO cases (id,code,sample_name,analyte,matrix,instrument,analyst_id,status,
        current_ms1_version,current_ms2_version,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      caseId, code, body.sampleName, body.analyte, body.matrix || '未填写', body.instrument || '未填写',
      actor.id, 'draft', 0, 0, at, at,
    )

    const level = body.level === 'MS2' ? 'MS2' : 'MS1'
    let payloadA = normalizeSidePayload(body.A, 1)
    let payloadB = normalizeSidePayload(body.B, 2)
    if ((!payloadA || !payloadB) && body.mock !== false) {
      const [mA, mB] = mockSidePair(level)
      payloadA = payloadA ?? mA
      payloadB = payloadB ?? mB
    }
    if (!payloadA || !payloadB) return sendJson(res, 400, { error: '需要提供 A/B 两次采集的谱图数据(曲线或峰表)' })

    const versionId = insertVersionWithData(caseId, level, 1, {
      note: body.note || '分析员上传首批谱图', actorId: actor.id, at, source: 'upload', sideA: payloadA, sideB: payloadB,
    })
    db.prepare(level === 'MS1' ? 'UPDATE cases SET current_ms1_version=1, updated_at=? WHERE id=?' : 'UPDATE cases SET current_ms2_version=1, updated_at=? WHERE id=?').run(at, caseId)
    writeAudit({
      caseId, actorId: actor.id, action: 'create_case', entity: caseId,
      summary: `创建复核单 ${code}（${body.analyte}）`, at,
    })
    writeAudit({
      caseId, actorId: actor.id, action: 'upload_version', entity: versionId,
      summary: `上传${level === 'MS1' ? '一级' : '二级'}谱图 ${code} · ${level} v1（A/B 两次采集，A ${payloadA.peaks.length} 峰 / B ${payloadB.peaks.length} 峰）`,
      detail: { level, versionNo: 1, source: 'upload', peaksA: payloadA.peaks.length, peaksB: payloadB.peaks.length }, at,
    })
    const caseRow = getCaseOr404(caseId, res)
    return sendJson(res, 201, buildCaseDetail(caseRow))
  }

  // 单案件详情
  const caseMatch = path.match(/^\/api\/cases\/([^/]+)$/)
  if (caseMatch && method === 'GET') {
    const row = getCaseOr404(caseMatch[1], res)
    if (!row) return
    return sendJson(res, 200, buildCaseDetail(row))
  }

  // 上传新版本(某级别)
  const versionMatch = path.match(/^\/api\/cases\/([^/]+)\/versions$/)
  if (versionMatch && method === 'POST') {
    const caseId = versionMatch[1]
    const caseRow = getCaseOr404(caseId, res)
    if (!caseRow) return
    const body = await readBody(req)
    const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(body.actorId || 'u-analyst')
    if (!actor || actor.role !== 'analyst') return sendJson(res, 403, { error: '仅分析员可上传谱图版本' })
    const level = body.level === 'MS2' ? 'MS2' : 'MS1'
    const prev = db.prepare('SELECT MAX(version_no) n FROM versions WHERE case_id=? AND level=?').get(caseId, level).n || 0
    const versionNo = prev + 1
    let payloadA = normalizeSidePayload(body.A)
    let payloadB = normalizeSidePayload(body.B)
    if ((!payloadA || !payloadB) && body.mock !== false) {
      const [mA, mB] = mockSidePair(level)
      payloadA = payloadA ?? mA
      payloadB = payloadB ?? mB
    }
    if (!payloadA || !payloadB) return sendJson(res, 400, { error: '需要 A/B 两次采集数据' })
    const at = nowStr()
    const versionId = insertVersionWithData(caseId, level, versionNo, {
      note: body.note || `上传 ${level} v${versionNo}`, actorId: actor.id, at, source: 'upload', sideA: payloadA, sideB: payloadB,
    })
    db.prepare(
      level === 'MS1' ? 'UPDATE cases SET current_ms1_version=?, updated_at=? WHERE id=?' : 'UPDATE cases SET current_ms2_version=?, updated_at=? WHERE id=?',
    ).run(versionNo, at, caseId)
    writeAudit({
      caseId, actorId: actor.id, action: 'upload_version', entity: versionId,
      summary: `上传${level === 'MS1' ? '一级' : '二级'}谱图新版本 ${level} v${versionNo}（A ${payloadA.peaks.length} 峰 / B ${payloadB.peaks.length} 峰）`,
      detail: { level, versionNo, source: 'upload', note: body.note ?? null }, at,
    })
    return sendJson(res, 201, buildCaseDetail(db.prepare('SELECT * FROM cases WHERE id=?').get(caseId)))
  }

  // 校峰: 修改单个峰
  const peakMatch = path.match(/^\/api\/peaks\/([^/]+)$/)
  if (peakMatch && method === 'PUT') {
    const peakId = peakMatch[1]
    const peak = db.prepare('SELECT * FROM peaks WHERE id=?').get(peakId)
    if (!peak) return sendJson(res, 404, { error: '峰记录不存在' })
    const body = await readBody(req)
    const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(body.actorId || 'u-analyst')
    const fieldLabels = { rt: '保留时间', abundance: '丰度', height: '峰高', mz: 'm/z', assignment: '峰归属' }
    const changes = []
    const updates = []
    for (const f of ['rt', 'abundance', 'height', 'mz', 'assignment']) {
      if (body[f] !== undefined && body[f] !== null && String(body[f]) !== String(peak[f])) {
        changes.push({ field: f, label: fieldLabels[f], from: peak[f], to: body[f] })
        updates.push(`${f} = ?`)
      }
    }
    if (!changes.length) return sendJson(res, 200, rowToCamel(peak))
    const at = nowStr()
    updates.push('calibrated = 1', 'updated_at = ?')
    db.prepare(`UPDATE peaks SET ${updates.join(', ')} WHERE id = ?`).run(
      ...changes.map((ch) => ch.to), at, peakId,
    )
    const updated = db.prepare('SELECT * FROM peaks WHERE id=?').get(peakId)
    const changeText = changes.map((ch) => `${ch.label} ${ch.from} → ${ch.to}`).join('；')
    db.prepare('UPDATE cases SET updated_at=? WHERE id=?').run(at, peak.case_id)
    writeAudit({
      caseId: peak.case_id, actorId: actor?.id ?? 'u-analyst', action: 'calibrate_peak', entity: peakId,
      summary: `校峰：${peak.level} v${peak.version_id?.split('-v')[1] ?? ''} ${peak.side} 侧第 ${peak.seq} 号峰（${peak.assignment ?? '未命名'}）${changeText}`,
      detail: { peakId, level: peak.level, side: peak.side, seq: peak.seq, changes }, at,
    })
    return sendJson(res, 200, rowToCamel(updated))
  }

  // 提交复核单
  const submitMatch = path.match(/^\/api\/cases\/([^/]+)\/submit$/)
  if (submitMatch && method === 'POST') {
    const caseId = submitMatch[1]
    const caseRow = getCaseOr404(caseId, res)
    if (!caseRow) return
    if (caseRow.status === 'pending') return sendJson(res, 409, { error: '复核单已在待复核状态' })
    if (caseRow.status === 'approved') return sendJson(res, 409, { error: '复核单已放行归档' })
    const body = await readBody(req)
    const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(body.actorId || 'u-analyst')
    if (!actor || actor.role !== 'analyst') return sendJson(res, 403, { error: '仅分析员可提交复核单' })
    const at = nowStr()
    const snap = {
      MS1: db.prepare("SELECT id FROM versions WHERE case_id=? AND level='MS1' ORDER BY version_no DESC LIMIT 1").get(caseId)?.id ?? null,
      MS2: db.prepare("SELECT id FROM versions WHERE case_id=? AND level='MS2' ORDER BY version_no DESC LIMIT 1").get(caseId)?.id ?? null,
    }
    db.prepare("UPDATE cases SET status='pending', submitted_at=?, submit_snapshot=?, updated_at=? WHERE id=?").run(at, JSON.stringify(snap), at, caseId)
    db.prepare(
      `INSERT INTO review_actions (id,case_id,version_id,level,type,actor_id,actor_name,role,comment,detail,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(`ra-${randomUUID().replace(/-/g, '').slice(0, 12)}`, caseId, snap.MS1, 'MS1', 'submit',
      actor.id, actor.name, actor.role, body.note || '谱图与峰表已校准完成，提交主管复核。', JSON.stringify({ snapshot: snap }), at)
    writeAudit({
      caseId, actorId: actor.id, action: 'submit', entity: caseId,
      summary: '分析员提交复核单，状态变为「待复核」', detail: { note: body.note ?? null, snapshot: snap }, at,
    })
    return sendJson(res, 200, buildCaseDetail(db.prepare('SELECT * FROM cases WHERE id=?').get(caseId)))
  }

  // 主管复核: 通过签字 / 退回(带意见, 挂到指定谱图版本)
  const reviewMatch = path.match(/^\/api\/cases\/([^/]+)\/review$/)
  if (reviewMatch && method === 'POST') {
    const caseId = reviewMatch[1]
    const caseRow = getCaseOr404(caseId, res)
    if (!caseRow) return
    const body = await readBody(req)
    const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(body.actorId || 'u-supervisor')
    if (!actor || actor.role !== 'supervisor') return sendJson(res, 403, { error: '仅主管可执行复核签字/退回' })
    if (caseRow.status !== 'pending') return sendJson(res, 409, { error: `当前状态为 ${caseRow.status}，仅待复核单可执行复核` })
    const at = nowStr()
    const decision = body.decision === 'reject' ? 'reject' : 'approve'

    if (decision === 'reject') {
      const comment = (body.comment || '').trim()
      if (comment.length < 4) return sendJson(res, 400, { error: '退回必须填写复核意见（至少 4 个字）' })
      const level = body.level === 'MS2' ? 'MS2' : 'MS1'
      // 挂到指定版本: 优先 body.versionId, 否则该级别当前版本
      let versionId = body.versionId
      if (!versionId) {
        versionId = db.prepare('SELECT id FROM versions WHERE case_id=? AND level=? ORDER BY version_no DESC LIMIT 1').get(caseId, level)?.id ?? null
      }
      db.prepare("UPDATE cases SET status='rejected', updated_at=? WHERE id=?").run(at, caseId)
      db.prepare(
        `INSERT INTO review_actions (id,case_id,version_id,level,type,actor_id,actor_name,role,comment,detail,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(`ra-${randomUUID().replace(/-/g, '').slice(0, 12)}`, caseId, versionId, level, 'reject',
        actor.id, actor.name, actor.role, comment, JSON.stringify({ attachedToVersion: versionId, level }), at)
      writeAudit({
        caseId, actorId: actor.id, action: 'reject', entity: versionId ?? caseId,
        summary: `主管退回复核单，意见挂在 ${level} 谱图版本上：${comment.slice(0, 36)}${comment.length > 36 ? '…' : ''}`,
        detail: { comment, versionId, level }, at,
      })
      return sendJson(res, 200, buildCaseDetail(db.prepare('SELECT * FROM cases WHERE id=?').get(caseId)))
    }

    // approve
    const signature = (body.signature || '').trim()
    if (!signature) return sendJson(res, 400, { error: '签字后才能放行' })
    const comment = (body.comment || '').trim() || '复核通过，同意放行。'
    db.prepare("UPDATE cases SET status='approved', approved_at=?, signed_by=?, signature=?, sign_comment=?, updated_at=? WHERE id=?")
      .run(at, actor.name, signature, comment, at, caseId)
    db.prepare(
      `INSERT INTO review_actions (id,case_id,type,actor_id,actor_name,role,comment,signature,detail,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).run(`ra-${randomUUID().replace(/-/g, '').slice(0, 12)}`, caseId, 'approve',
      actor.id, actor.name, actor.role, comment, signature, JSON.stringify({ signedAt: at }), at)
    writeAudit({
      caseId, actorId: actor.id, action: 'approve', entity: caseId,
      summary: `主管 ${actor.name} 手写签字，复核通过并放行归档`, detail: { comment, signedAt: at }, at,
    })
    return sendJson(res, 200, buildCaseDetail(db.prepare('SELECT * FROM cases WHERE id=?').get(caseId)))
  }

  return null // 非 API 路由, 交给静态托管
}

// ---------------------------------------------------------------- static
async function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname)
  if (pathname === '/') pathname = '/index.html'
  // 防路径穿越
  const filePath = normalize(join(DIST_DIR, pathname))
  if (!filePath.startsWith(normalize(DIST_DIR))) {
    res.writeHead(403); res.end('Forbidden'); return
  }
  try {
    const st = await stat(filePath)
    if (st.isDirectory()) {
      const idx = join(filePath, 'index.html')
      if (existsSync(idx)) return streamFile(idx, res)
      res.writeHead(404); res.end('Not Found'); return
    }
    return streamFile(filePath, res)
  } catch {
    // SPA 回退
    const idx = join(DIST_DIR, 'index.html')
    if (existsSync(idx)) return streamFile(idx, res)
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('MS Review Workbench API running. 前端尚未构建: 请先运行 npm run dev (Vite 5180) 或 npm run build。')
  }
}

function streamFile(filePath, res) {
  const ext = extname(filePath).toLowerCase()
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
  createReadStream(filePath).pipe(res)
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`)
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders()); res.end(); return }
  try {
    if (url.pathname.startsWith('/api/')) {
      const handled = await handleApi(req, res, url)
      if (handled === null && !res.writableEnded) {
        sendJson(res, 404, { error: `接口不存在: ${req.method} ${url.pathname}` })
      }
      return
    }
    await serveStatic(req, res, url)
  } catch (err) {
    console.error('[server-error]', err)
    if (!res.writableEnded) sendJson(res, 500, { error: err.message || '服务器内部错误' })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`[msrw-api] 模拟接口服务已启动: http://${HOST}:${PORT}/api`)
  console.log(`[msrw-api] SQLite: ${join(serverRoot, 'data', 'msrw.sqlite')}`)
  if (existsSync(DIST_DIR)) console.log(`[msrw-api] 已托管构建产物: ${DIST_DIR}`)
  else console.log('[msrw-api] 未发现 dist/, 前端请使用 Vite dev (http://127.0.0.1:5180) 或先 npm run build')
})
