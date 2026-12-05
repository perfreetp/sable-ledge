import { db, paging, hydrateFollowup } from './db.js';

/** 模拟网络延迟:让骨架屏/加载态可被观察到 */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const apiLatency = () => sleep(180 + Math.random() * 320);

const send = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};
const ok = (res, data) => send(res, 200, { code: 0, data });
const fail = (res, code, message) => send(res, code, { code, message });

function getUser(userId) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
}

/** 角色数据范围:医生只看自己病人,护士看分配给自己的,质控看全部 */
function patientScope(user) {
  if (user.role === 'qc') return { sql: '', params: [] };
  const col = user.role === 'doctor' ? 'doctor_id' : 'nurse_id';
  return { sql: ` AND id IN (SELECT id FROM patients WHERE ${col} = ?)`, params: [user.id] };
}

function followupScope(user) {
  if (user.role === 'qc') return { sql: '', params: [] };
  const col = user.role === 'doctor' ? 'doctor_id' : 'nurse_id';
  return { sql: ` AND ${col} = ?`, params: [user.id] };
}

const GRADE_BANDS = [
  { key: 'good', label: '优(9-10分)', min: 9, max: 10 },
  { key: 'fair', label: '良(7-8分)', min: 7, max: 8 },
  { key: 'poor', label: '待改进(≤6分)', min: 0, max: 6 },
];

function gradeOf(aldrete) {
  if (aldrete == null) return null;
  if (aldrete >= 9) return 'good';
  if (aldrete >= 7) return 'fair';
  return 'poor';
}

function gradeWhere(grade) {
  const band = GRADE_BANDS.find((g) => g.key === grade);
  if (!band) return { sql: '', params: [] };
  return { sql: ' AND aldrete BETWEEN ? AND ?', params: [band.min, band.max] };
}

/** GET /api/users */
function listUsers(res) {
  const users = db.prepare('SELECT id, name, role, title, department FROM users ORDER BY id').all();
  ok(res, users);
}

/** GET /api/patients —— 角色范围 + 关键字 + 分页 */
function listPatients(res, url, user) {
  const q = (url.searchParams.get('q') ?? '').trim();
  const { page, pageSize, offset } = paging(url);
  const scope = patientScope(user);
  const where = ['1=1', scope.sql];
  const params = [...scope.params];
  if (q) {
    where.push(' AND (name LIKE ? OR mrn LIKE ? OR surgery LIKE ? OR bed LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  const total = db.prepare(`SELECT COUNT(*) c FROM patients WHERE ${where.join('')}`).get(...params).c;
  const rows = db.prepare(
    `SELECT * FROM patients WHERE ${where.join('')} ORDER BY surgery_date DESC, id LIMIT ? OFFSET ?`,
  ).all(...params, pageSize, offset);
  ok(res, { list: rows, page, pageSize, total, hasMore: offset + rows.length < total });
}

/** GET /api/patients/:id */
function patientDetail(res, id, user) {
  const row = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
  if (!row) return fail(res, 404, '病人不存在');
  if (user.role !== 'qc' && row[user.role === 'doctor' ? 'doctor_id' : 'nurse_id'] !== user.id) {
    return fail(res, 403, '无权查看该病人:数据按角色隔离');
  }
  const pendingCount = db
    .prepare("SELECT COUNT(*) c FROM followups WHERE patient_id = ? AND status='pending'")
    .get(id).c;
  const doneCount = db
    .prepare("SELECT COUNT(*) c FROM followups WHERE patient_id = ? AND status='done'")
    .get(id).c;
  ok(res, { ...row, pendingCount, doneCount });
}

/** GET /api/patients/:id/vitals —— 生命体征曲线数据 */
function patientVitals(res, id) {
  const rows = db.prepare('SELECT ts, hr, sbp, dbp, spo2, rr, temp FROM vitals WHERE patient_id = ? ORDER BY ts').all(id);
  ok(res, rows);
}

/** GET /api/patients/:id/photos */
function patientPhotos(res, id) {
  const rows = db.prepare('SELECT id, patient_id, url, label, taken_at, hue FROM photos WHERE patient_id = ? ORDER BY taken_at').all(id);
  ok(res, rows);
}

/** GET /api/followups —— 分页/角色/状态/病人/日期/档位筛选 */
function listFollowups(res, url, user) {
  const { page, pageSize, offset } = paging(url);
  const scope = followupScope(user);
  const where = ['1=1', scope.sql];
  const params = [...scope.params];

  const status = url.searchParams.get('status');
  if (status === 'pending' || status === 'done') {
    where.push(' AND status = ?');
    params.push(status);
  }
  const patientId = url.searchParams.get('patientId');
  if (patientId) {
    where.push(' AND patient_id = ?');
    params.push(patientId);
  }
  const date = url.searchParams.get('date');
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    where.push(" AND substr(scheduled_at,1,10) = ?");
    params.push(date);
  }
  const gw = gradeWhere(url.searchParams.get('grade'));
  if (gw.sql) {
    where.push(gw.sql, " AND status='done'");
    params.push(...gw.params);
  }
  const whereSql = where.join('');
  const total = db.prepare(`SELECT COUNT(*) c FROM followups WHERE ${whereSql}`).get(...params).c;
  const rows = db
    .prepare(`SELECT * FROM followups WHERE ${whereSql} ORDER BY scheduled_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, offset)
    .map(hydrateFollowup);

  // 顺带带出病人摘要,供列表直接渲染
  const patientIds = [...new Set(rows.map((r) => r.patient_id))];
  const patients = patientIds.length
    ? db.prepare(`SELECT id, name, mrn, bed, ward, surgery FROM patients WHERE id IN (${patientIds.map(() => '?').join(',')})`).all(...patientIds)
    : [];
  const patientMap = Object.fromEntries(patients.map((p) => [p.id, p]));

  ok(res, {
    list: rows.map((r) => ({ ...r, patient: patientMap[r.patient_id] ?? null })),
    page, pageSize, total, hasMore: offset + rows.length < total,
  });
}

/** GET /api/followups/:id */
function followupDetail(res, id, user) {
  const row = hydrateFollowup(db.prepare('SELECT * FROM followups WHERE id = ?').get(id));
  if (!row) return fail(res, 404, '随访任务不存在');
  if (user.role !== 'qc' && row[user.role === 'doctor' ? 'doctor_id' : 'nurse_id'] !== user.id) {
    return fail(res, 403, '无权查看该随访记录');
  }
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(row.patient_id);
  ok(res, { ...row, patient });
}

/** POST /api/followups/:id/submit —— 护士提交复苏评分 + 不良反应 */
function submitFollowup(res, id, user, body) {
  if (user.role !== 'nurse') return fail(res, 403, '仅麻醉随访护士可登记评分');
  const row = db.prepare('SELECT * FROM followups WHERE id = ?').get(id);
  if (!row) return fail(res, 404, '随访任务不存在');
  if (row.nurse_id !== user.id) return fail(res, 403, '该任务未分配给当前护士');
  if (row.status === 'done') return fail(res, 409, '该随访已完成,不可重复提交');

  const dims = ['s_activity', 's_respiration', 's_circulation', 's_consciousness', 's_spo2'];
  const scores = {};
  for (const k of dims) {
    const v = Number(body[k]);
    if (!Number.isInteger(v) || v < 0 || v > 2) return fail(res, 400, `${k} 必须是 0-2 的整数`);
    scores[k] = v;
  }
  const aldrete = dims.reduce((sum, k) => sum + scores[k], 0);
  const reactions = Array.isArray(body.reactions) ? body.reactions.filter((x) => typeof x === 'string') : [];
  const note = String(body.note ?? '').slice(0, 500);
  const reactionNote = String(body.reaction_note ?? '').slice(0, 500);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE followups SET status='done', completed_at=?, aldrete=?, s_activity=?, s_respiration=?,
     s_circulation=?, s_consciousness=?, s_spo2=?, reactions=?, reaction_note=?, note=? WHERE id=?`,
  ).run(now, aldrete, scores.s_activity, scores.s_respiration, scores.s_circulation,
    scores.s_consciousness, scores.s_spo2, JSON.stringify(reactions), reactionNote, note, id);

  const updated = hydrateFollowup(db.prepare('SELECT * FROM followups WHERE id = ?').get(id));
  ok(res, { followup: updated, grade: gradeOf(aldrete), submittedAt: now });
}

/** GET /api/stats/overview —— 质控整体完成情况(支持日期/档位筛选) */
function statsOverview(res, url) {
  const date = url.searchParams.get('date');
  const grade = url.searchParams.get('grade');
  const where = ['1=1'];
  const params = [];
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    where.push(" AND substr(scheduled_at,1,10) = ?");
    params.push(date);
  }
  const gw = gradeWhere(grade);
  if (gw.sql) { where.push(gw.sql, " AND status='done'"); params.push(...gw.params); }
  const whereSql = where.join('');

  const total = db.prepare(`SELECT COUNT(*) c FROM followups WHERE ${whereSql}`).get(...params).c;
  const done = db.prepare(`SELECT COUNT(*) c FROM followups WHERE ${whereSql} AND status='done'`).get(...params).c;
  const pending = db.prepare(`SELECT COUNT(*) c FROM followups WHERE ${whereSql} AND status='pending'`).get(...params).c;

  const gradeRows = db
    .prepare(`SELECT aldrete FROM followups WHERE ${whereSql} AND status='done'`)
    .all(...params);
  const gradeCount = { good: 0, fair: 0, poor: 0 };
  for (const r of gradeRows) gradeCount[gradeOf(r.aldrete)] += 1;

  const reactionRows = db
    .prepare(`SELECT reactions FROM followups WHERE ${whereSql} AND status='done' AND reactions != '[]'`)
    .all(...params);
  const reactionCount = {};
  for (const r of reactionRows) {
    for (const x of JSON.parse(r.reactions)) reactionCount[x] = (reactionCount[x] ?? 0) + 1;
  }

  // 近 14 天完成趋势
  const daily = db.prepare(
    `SELECT substr(scheduled_at,1,10) d,
            SUM(CASE WHEN status='done' THEN 1 ELSE 0 END) done_n,
            SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) pending_n,
            AVG(aldrete) avg_score
     FROM followups GROUP BY d ORDER BY d DESC LIMIT 14`,
  ).all().reverse();

  // 护士工作量
  const nurses = db.prepare(
    `SELECT u.id, u.name,
            SUM(CASE WHEN f.status='done' THEN 1 ELSE 0 END) done_n,
            SUM(CASE WHEN f.status='pending' THEN 1 ELSE 0 END) pending_n
     FROM users u LEFT JOIN followups f ON f.nurse_id = u.id
     WHERE u.role='nurse' GROUP BY u.id ORDER BY done_n DESC`,
  ).all();

  ok(res, {
    total, done, pending,
    completionRate: total ? Number((done / total * 100).toFixed(1)) : 0,
    gradeBands: GRADE_BANDS,
    gradeCount,
    reactionCount,
    daily,
    nurses,
    filters: { date: date ?? null, grade: grade ?? null },
  });
}

/** GET /api/bulk —— 优化关闭模式:一次性返回全量数据 */
async function bulkAll(res, url, user) {
  const scope = followupScope(user);
  const followups = db
    .prepare(`SELECT * FROM followups WHERE 1=1 ${scope.sql} ORDER BY scheduled_at DESC, id DESC`)
    .all(...scope.params)
    .map(hydrateFollowup);
  const patientScopeSql = patientScope(user);
  const patients = db
    .prepare(`SELECT * FROM patients WHERE 1=1 ${patientScopeSql.sql} ORDER BY surgery_date DESC`)
    .all(...patientScopeSql.params);
  const patientIds = [...new Set(patients.map((p) => p.id))];
  const vitals = patientIds.length
    ? db.prepare(`SELECT * FROM vitals WHERE patient_id IN (${patientIds.map(() => '?').join(',')}) ORDER BY ts`).all(...patientIds)
    : [];
  const photos = patientIds.length
    ? db.prepare(`SELECT * FROM photos WHERE patient_id IN (${patientIds.map(() => '?').join(',')}) ORDER BY taken_at`).all(...patientIds)
    : [];
  const stats = user.role === 'qc'
    ? (await statsOverviewAsync(url, user))
    : null;
  ok(res, { patients, followups, vitals, photos, stats, fetchedAt: new Date().toISOString() });
}

function statsOverviewAsync(url) {
  return new Promise((resolve) => {
    const fakeRes = { writeHead() {}, end(s) { resolve(JSON.parse(s).data); } };
    statsOverview(fakeRes, url);
  });
}

/** 路由入口 */
export async function handleApi(req, res, url, body) {
  // 健康检查不延迟,前端用它探测网络恢复
  if (url.pathname === '/api/health') return ok(res, { ok: true, ts: Date.now() });

  await apiLatency();

  const p = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const userId = req.headers['x-user-id'] || url.searchParams.get('userId') || 'u-n1';
  const user = getUser(userId);
  if (!user) return fail(res, 401, '用户不存在,请重新选择角色身份');

  try {
    if (req.method === 'GET' && url.pathname === '/api/users') return listUsers(res);
    if (req.method === 'GET' && url.pathname === '/api/bulk') return bulkAll(res, url, user);
    if (req.method === 'GET' && url.pathname === '/api/stats/overview') return statsOverview(res, url);
    if (req.method === 'GET' && url.pathname === '/api/followups') return listFollowups(res, url, user);
    if (req.method === 'GET' && url.pathname === '/api/patients') return listPatients(res, url, user);

    if (p[1] === 'followups' && p[3] === 'submit' && req.method === 'POST') {
      return submitFollowup(res, p[2], user, body ?? {});
    }
    if (p[1] === 'followups' && p[2] && req.method === 'GET' && p.length === 3) {
      return followupDetail(res, p[2], user);
    }
    if (p[1] === 'patients' && p[3] === 'vitals' && req.method === 'GET') return patientVitals(res, p[2]);
    if (p[1] === 'patients' && p[3] === 'photos' && req.method === 'GET') return patientPhotos(res, p[2]);
    if (p[1] === 'patients' && p[2] && req.method === 'GET' && p.length === 3) {
      return patientDetail(res, p[2], user);
    }
    return fail(res, 404, `接口不存在: ${req.method} ${url.pathname}`);
  } catch (err) {
    return fail(res, 500, `服务器内部错误: ${err.message}`);
  }
}

export { GRADE_BANDS, gradeOf };
