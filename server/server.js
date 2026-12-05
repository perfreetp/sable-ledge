/**
 * 电竞公会赛季活动运营平台 —— 本地模拟接口服务
 * 零第三方依赖：Node 内置 http + node:sqlite
 *
 * 启动：node server.js  （默认端口 8787，可用 PORT 覆盖）
 * 数据库：server/esports.db（首次启动自动建表并写入种子数据）
 *
 * 身份约定：所有 /api 请求通过请求头 X-User-Id 携带当前登录身份，
 * 前端 Axios 拦截器统一注入；服务端据此做角色与战队归属鉴权。
 */
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, 'esports.db');
const PORT = Number(process.env.PORT || 8797);

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

/* ------------------------------------------------------------------ */
/* 常量与种子数据                                                       */
/* ------------------------------------------------------------------ */

export const RANK_ORDER = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'king'];
export const RANK_LABELS = {
  bronze: '青铜', silver: '白银', gold: '黄金', platinum: '铂金',
  diamond: '钻石', master: '大师', king: '王者',
};
export const POSITIONS = ['top', 'jungle', 'mid', 'adc', 'support', 'sub'];
export const POSITION_LABELS = {
  top: '上单', jungle: '打野', mid: '中单', adc: '下路', support: '辅助', sub: '替补',
};

const now = new Date();
const iso = (d) => d.toISOString();
const dayShift = (days, hour = 20) => {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return iso(d);
};

const SEED_USERS = [
  // 运营
  { id: 'u_ops_1', name: '林岚', role: 'operator', title: '公会运营', avatar_color: '#7c6cff', team_id: null },
  // 队长（烈焰战队）
  { id: 'u_cap_1', name: '赵锋', role: 'captain', title: '烈焰战队队长', avatar_color: '#ff6b4a', team_id: 't_blaze' },
  // 队员（烈焰战队，待确认参战）
  { id: 'u_mem_1', name: '陈默', role: 'member', title: '烈焰战队 · 中单', avatar_color: '#36cfa0', team_id: 't_blaze' },
  { id: 'u_mem_2', name: '周野', role: 'member', title: '烈焰战队 · 打野', avatar_color: '#4aa8ff', team_id: 't_blaze' },
  // 队长（寒霜战队 —— 用于越权 403 演示）
  { id: 'u_cap_2', name: '苏寒', role: 'captain', title: '寒霜战队队长', avatar_color: '#4aa8ff', team_id: 't_frost' },
  // 队员（寒霜）
  { id: 'u_mem_3', name: '江离', role: 'member', title: '寒霜战队 · 上单', avatar_color: '#b07cff', team_id: 't_frost' },
];

const SEED_TEAMS = [
  { id: 't_blaze', name: '烈焰战队', tag: 'BLZ', logo_color: '#ff6b4a', motto: '烈火不熄，锋芒不止', captain_id: 'u_cap_1' },
  { id: 't_frost', name: '寒霜战队', tag: 'FST', logo_color: '#4aa8ff', motto: '静如霜雪，动若惊雷', captain_id: 'u_cap_2' },
  { id: 't_shadow', name: '暗影战队', tag: 'SHD', logo_color: '#9b7cff', motto: '影随心动', captain_id: null },
  { id: 't_thunder', name: '雷霆战队', tag: 'THD', logo_color: '#ffc24a', motto: '一击雷鸣', captain_id: null },
  { id: 't_venom', name: '毒牙战队', tag: 'VNM', logo_color: '#36cfa0', motto: '潜伏，然后致命', captain_id: null },
  { id: 't_star', name: '星辰战队', tag: 'STR', logo_color: '#ff7ac6', motto: '我们即星光', captain_id: null },
];

const SEED_SEASONS = [
  {
    id: 's7_autumn',
    name: '第七赛季 · 秋焰杯',
    code: 'S7-AUTUMN',
    status: 'open',
    register_deadline: dayShift(6, 22),
    start_at: dayShift(10, 19),
    end_at: dayShift(34, 21),
    rank_min: 'gold',
    group_rule: 'rank_band', // rank_band 按段位分组 | strength 按积分蛇形 | manual 运营指定
    group_rule_label: '按段位区间分组：黄金/铂金为 A 组，钻石及以上为 S 组',
    min_roster: 5,
    max_roster: 8,
    prize_pool: 50000,
    cover_color: '#7c6cff',
    description: '秋焰杯是公会年度核心赛季，面向全体在册战队。报名截止后冻结名单，小组赛采用双循环 BO1，淘汰赛 BO3。',
  },
  {
    id: 's6_summer',
    name: '第六赛季 · 盛夏争锋',
    code: 'S6-SUMMER',
    status: 'finished',
    register_deadline: dayShift(-40, 22),
    start_at: dayShift(-36, 19),
    end_at: dayShift(-6, 21),
    rank_min: 'silver',
    group_rule: 'strength',
    group_rule_label: '按上赛季积分蛇形分组，均衡各组实力',
    min_roster: 5,
    max_roster: 8,
    prize_pool: 30000,
    cover_color: '#ff9a3d',
    description: '第六赛季已圆满结束，恭喜烈焰战队夺得冠军。',
  },
];

// 报名记录：roster 为队员名单（含平台用户 id 关联，用于个人页确认）
const SEED_REGISTRATIONS = [
  {
    id: 'r_blaze_s7', season_id: 's7_autumn', team_id: 't_blaze', captain_id: 'u_cap_1',
    group_name: 'S组', status: 'submitted', contact: '赵锋', contact_phone: '138****0001',
    remark: '主力齐整，目标冠军。', submitted_at: dayShift(-2, 14),
    roster: [
      { id: 'm_b1', user_id: 'u_mem_1', player_name: '陈默', game_id: 'BlazeChen#0721', rank: 'diamond', position: 'mid', confirmed: 0, confirmed_at: null },
      { id: 'm_b2', user_id: 'u_mem_2', player_name: '周野', game_id: 'BlazeYe#1108', rank: 'diamond', position: 'jungle', confirmed: 0, confirmed_at: null },
      { id: 'm_b3', user_id: null, player_name: '赵锋', game_id: 'BlazeFeng#0001', rank: 'master', position: 'top', confirmed: 1, confirmed_at: dayShift(-2, 16) },
      { id: 'm_b4', user_id: null, player_name: '林小鹿', game_id: 'BlazeLu#2233', rank: 'platinum', position: 'adc', confirmed: 1, confirmed_at: dayShift(-2, 18) },
      { id: 'm_b5', user_id: null, player_name: '阿凯', game_id: 'BlazeKai#991', rank: 'platinum', position: 'support', confirmed: 0, confirmed_at: null },
    ],
  },
  {
    id: 'r_frost_s7', season_id: 's7_autumn', team_id: 't_frost', captain_id: 'u_cap_2',
    group_name: 'S组', status: 'approved', contact: '苏寒', contact_phone: '139****0002',
    remark: '卫冕亚军，再接再厉。', submitted_at: dayShift(-5, 11),
    roster: [
      { id: 'm_f1', user_id: 'u_mem_3', player_name: '江离', game_id: 'FrostLi#5566', rank: 'master', position: 'top', confirmed: 1, confirmed_at: dayShift(-4, 20) },
      { id: 'm_f2', user_id: null, player_name: '沈昼', game_id: 'FrostZhou#7788', rank: 'diamond', position: 'jungle', confirmed: 1, confirmed_at: dayShift(-4, 20) },
      { id: 'm_f3', user_id: null, player_name: '顾清音', game_id: 'FrostQing#3344', rank: 'diamond', position: 'mid', confirmed: 1, confirmed_at: dayShift(-3, 19) },
      { id: 'm_f4', user_id: null, player_name: '北岛', game_id: 'FrostDao#1212', rank: 'diamond', position: 'adc', confirmed: 1, confirmed_at: dayShift(-3, 19) },
      { id: 'm_f5', user_id: null, player_name: '温言', game_id: 'FrostYan#8899', rank: 'platinum', position: 'support', confirmed: 1, confirmed_at: dayShift(-3, 20) },
      { id: 'm_f6', user_id: null, player_name: '霜降', game_id: 'FrostShuang#0007', rank: 'diamond', position: 'sub', confirmed: 1, confirmed_at: dayShift(-2, 12) },
    ],
  },
  {
    id: 'r_shadow_s7', season_id: 's7_autumn', team_id: 't_shadow', captain_id: null,
    group_name: 'A组', status: 'approved', contact: '影队管理', contact_phone: '137****0003',
    remark: '', submitted_at: dayShift(-6, 9),
    roster: [
      { id: 'm_s1', user_id: null, player_name: '夜枭', game_id: 'ShdOwl#1010', rank: 'platinum', position: 'top', confirmed: 1, confirmed_at: dayShift(-5, 10) },
      { id: 'm_s2', user_id: null, player_name: '墨', game_id: 'ShdMo#2020', rank: 'gold', position: 'jungle', confirmed: 1, confirmed_at: dayShift(-5, 10) },
      { id: 'm_s3', user_id: null, player_name: '幽萤', game_id: 'ShdFirefly#3030', rank: 'platinum', position: 'mid', confirmed: 1, confirmed_at: dayShift(-5, 11) },
      { id: 'm_s4', user_id: null, player_name: '残月', game_id: 'ShdMoon#4040', rank: 'gold', position: 'adc', confirmed: 1, confirmed_at: dayShift(-4, 15) },
      { id: 'm_s5', user_id: null, player_name: '渡鸦', game_id: 'ShdRaven#5050', rank: 'gold', position: 'support', confirmed: 1, confirmed_at: dayShift(-4, 15) },
    ],
  },
  {
    id: 'r_thunder_s7', season_id: 's7_autumn', team_id: 't_thunder', captain_id: null,
    group_name: 'A组', status: 'submitted', contact: '雷队管理', contact_phone: '136****0004',
    remark: '还差一人，正在招募辅助。', submitted_at: dayShift(-1, 20),
    roster: [
      { id: 'm_t1', user_id: null, player_name: '惊雷', game_id: 'ThdBoom#6060', rank: 'platinum', position: 'top', confirmed: 1, confirmed_at: dayShift(-1, 22) },
      { id: 'm_t2', user_id: null, player_name: '电火花', game_id: 'ThdSpark#7070', rank: 'gold', position: 'jungle', confirmed: 0, confirmed_at: null },
      { id: 'm_t3', user_id: null, player_name: '轰鸣', game_id: 'ThdRoar#8080', rank: 'gold', position: 'mid', confirmed: 1, confirmed_at: dayShift(-1, 22) },
      { id: 'm_t4', user_id: null, player_name: '闪电', game_id: 'ThdBolt#9090', rank: 'gold', position: 'adc', confirmed: 1, confirmed_at: dayShift(-1, 23) },
    ],
  },
  {
    id: 'r_venom_s7', season_id: 's7_autumn', team_id: 't_venom', captain_id: null,
    group_name: 'A组', status: 'draft', contact: '毒队管理', contact_phone: '135****0005',
    remark: '名单整理中。', submitted_at: dayShift(0, 12),
    roster: [
      { id: 'm_v1', user_id: null, player_name: '青蛇', game_id: 'VnmSnake#1111', rank: 'gold', position: 'mid', confirmed: 0, confirmed_at: null },
      { id: 'm_v2', user_id: null, player_name: '蝎尾', game_id: 'VnmScorp#2222', rank: 'silver', position: 'adc', confirmed: 0, confirmed_at: null },
      { id: 'm_v3', user_id: null, player_name: '蛛网', game_id: 'VnmWeb#3333', rank: 'gold', position: 'support', confirmed: 0, confirmed_at: null },
    ],
  },
  {
    id: 'r_star_s7', season_id: 's7_autumn', team_id: 't_star', captain_id: null,
    group_name: 'S组', status: 'approved', contact: '星队管理', contact_phone: '134****0006',
    remark: '', submitted_at: dayShift(-8, 13),
    roster: [
      { id: 'm_st1', user_id: null, player_name: '天狼', game_id: 'StrSirius#01', rank: 'diamond', position: 'top', confirmed: 1, confirmed_at: dayShift(-7, 19) },
      { id: 'm_st2', user_id: null, player_name: '织女', game_id: 'StrVega#02', rank: 'diamond', position: 'mid', confirmed: 1, confirmed_at: dayShift(-7, 19) },
      { id: 'm_st3', user_id: null, player_name: '北斗', game_id: 'StrDipper#03', rank: 'master', position: 'jungle', confirmed: 1, confirmed_at: dayShift(-7, 20) },
      { id: 'm_st4', user_id: null, player_name: '流星', game_id: 'StrMeteor#04', rank: 'diamond', position: 'adc', confirmed: 1, confirmed_at: dayShift(-6, 21) },
      { id: 'm_st5', user_id: null, player_name: '银河', game_id: 'StrGalaxy#05', rank: 'diamond', position: 'support', confirmed: 1, confirmed_at: dayShift(-6, 21) },
    ],
  },
  // 上赛季已结束的报名（用于主页赛季切换）
  {
    id: 'r_blaze_s6', season_id: 's6_summer', team_id: 't_blaze', captain_id: 'u_cap_1',
    group_name: 'A组', status: 'approved', contact: '赵锋', contact_phone: '138****0001',
    remark: '冠军阵容。', submitted_at: dayShift(-45, 14),
    roster: [
      { id: 'm_b61', user_id: null, player_name: '赵锋', game_id: 'BlazeFeng#0001', rank: 'master', position: 'top', confirmed: 1, confirmed_at: dayShift(-44, 10) },
      { id: 'm_b62', user_id: null, player_name: '周野', game_id: 'BlazeYe#1108', rank: 'diamond', position: 'jungle', confirmed: 1, confirmed_at: dayShift(-44, 10) },
      { id: 'm_b63', user_id: 'u_mem_1', player_name: '陈默', game_id: 'BlazeChen#0721', rank: 'diamond', position: 'mid', confirmed: 1, confirmed_at: dayShift(-44, 11) },
      { id: 'm_b64', user_id: null, player_name: '林小鹿', game_id: 'BlazeLu#2233', rank: 'diamond', position: 'adc', confirmed: 1, confirmed_at: dayShift(-44, 11) },
      { id: 'm_b65', user_id: null, player_name: '阿凯', game_id: 'BlazeKai#991', rank: 'platinum', position: 'support', confirmed: 1, confirmed_at: dayShift(-44, 12) },
    ],
  },
];

// 积分榜（赛季 -> 队伍）。points 积分，w/l 胜/负，streak 连胜(正)/连负(负)
const SEED_STANDINGS = [
  { season_id: 's7_autumn', team_id: 't_blaze', rank_no: 1, points: 24, wins: 8, losses: 1, streak: 4, goals_for: 16, goals_against: 5 },
  { season_id: 's7_autumn', team_id: 't_frost', rank_no: 2, points: 21, wins: 7, losses: 2, streak: 2, goals_for: 14, goals_against: 7 },
  { season_id: 's7_autumn', team_id: 't_star', rank_no: 3, points: 18, wins: 6, losses: 3, streak: 1, goals_for: 13, goals_against: 8 },
  { season_id: 's7_autumn', team_id: 't_shadow', rank_no: 4, points: 12, wins: 4, losses: 5, streak: -1, goals_for: 9, goals_against: 11 },
  { season_id: 's7_autumn', team_id: 't_thunder', rank_no: 5, points: 9, wins: 3, losses: 6, streak: -2, goals_for: 8, goals_against: 13 },
  { season_id: 's7_autumn', team_id: 't_venom', rank_no: 6, points: 3, wins: 1, losses: 8, streak: -5, goals_for: 4, goals_against: 16 },
  { season_id: 's6_summer', team_id: 't_blaze', rank_no: 1, points: 30, wins: 10, losses: 0, streak: 10, goals_for: 20, goals_against: 4 },
  { season_id: 's6_summer', team_id: 't_frost', rank_no: 2, points: 24, wins: 8, losses: 2, streak: 3, goals_for: 17, goals_against: 8 },
  { season_id: 's6_summer', team_id: 't_shadow', rank_no: 3, points: 18, wins: 6, losses: 4, streak: 1, goals_for: 12, goals_against: 10 },
  { season_id: 's6_summer', team_id: 't_thunder', rank_no: 4, points: 12, wins: 4, losses: 6, streak: -1, goals_for: 10, goals_against: 14 },
  { season_id: 's6_summer', team_id: 't_venom', rank_no: 5, points: 6, wins: 2, losses: 8, streak: -3, goals_for: 6, goals_against: 17 },
  { season_id: 's6_summer', team_id: 't_star', rank_no: 6, points: 3, wins: 1, losses: 9, streak: -4, goals_for: 5, goals_against: 19 },
];

/* ------------------------------------------------------------------ */
/* 建表与种子                                                           */
/* ------------------------------------------------------------------ */

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('operator','captain','member')),
      title TEXT,
      avatar_color TEXT,
      team_id TEXT
    );
    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tag TEXT NOT NULL,
      logo_color TEXT,
      motto TEXT,
      captain_id TEXT
    );
    CREATE TABLE IF NOT EXISTS seasons (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      register_deadline TEXT NOT NULL,
      start_at TEXT,
      end_at TEXT,
      rank_min TEXT NOT NULL DEFAULT 'gold',
      group_rule TEXT NOT NULL DEFAULT 'rank_band',
      group_rule_label TEXT,
      min_roster INTEGER NOT NULL DEFAULT 5,
      max_roster INTEGER NOT NULL DEFAULT 8,
      prize_pool INTEGER DEFAULT 0,
      cover_color TEXT,
      description TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      season_id TEXT NOT NULL REFERENCES seasons(id),
      team_id TEXT NOT NULL REFERENCES teams(id),
      captain_id TEXT,
      group_name TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      contact TEXT,
      contact_phone TEXT,
      remark TEXT,
      submitted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS roster_members (
      id TEXT PRIMARY KEY,
      registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id),
      player_name TEXT NOT NULL,
      game_id TEXT,
      rank TEXT,
      position TEXT,
      confirmed INTEGER NOT NULL DEFAULT 0,
      confirmed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS standings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id TEXT NOT NULL REFERENCES seasons(id),
      team_id TEXT NOT NULL REFERENCES teams(id),
      rank_no INTEGER,
      points INTEGER DEFAULT 0,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      streak INTEGER DEFAULT 0,
      goals_for INTEGER DEFAULT 0,
      goals_against INTEGER DEFAULT 0,
      UNIQUE(season_id, team_id)
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      action TEXT,
      target TEXT,
      detail TEXT,
      created_at TEXT NOT NULL
    );
  `);
}

function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount > 0) return false;

  const tx = db.exec.bind(db);
  tx('BEGIN');
  try {
    const insUser = db.prepare('INSERT INTO users (id,name,role,title,avatar_color,team_id) VALUES (?,?,?,?,?,?)');
    for (const u of SEED_USERS) insUser.run(u.id, u.name, u.role, u.title, u.avatar_color, u.team_id);

    const insTeam = db.prepare('INSERT INTO teams (id,name,tag,logo_color,motto,captain_id) VALUES (?,?,?,?,?,?)');
    for (const t of SEED_TEAMS) insTeam.run(t.id, t.name, t.tag, t.logo_color, t.motto, t.captain_id);

    const insSeason = db.prepare(`INSERT INTO seasons
      (id,name,code,status,register_deadline,start_at,end_at,rank_min,group_rule,group_rule_label,
       min_roster,max_roster,prize_pool,cover_color,description,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const s of SEED_SEASONS) {
      insSeason.run(s.id, s.name, s.code, s.status, s.register_deadline, s.start_at, s.end_at,
        s.rank_min, s.group_rule, s.group_rule_label, s.min_roster, s.max_roster,
        s.prize_pool, s.cover_color, s.description, iso(new Date()));
    }

    const insReg = db.prepare(`INSERT INTO registrations
      (id,season_id,team_id,captain_id,group_name,status,contact,contact_phone,remark,submitted_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insMember = db.prepare(`INSERT INTO roster_members
      (id,registration_id,user_id,player_name,game_id,rank,position,confirmed,confirmed_at)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    for (const r of SEED_REGISTRATIONS) {
      insReg.run(r.id, r.season_id, r.team_id, r.captain_id, r.group_name, r.status,
        r.contact, r.contact_phone, r.remark, r.submitted_at, iso(new Date()), iso(new Date()));
      for (const m of r.roster) {
        insMember.run(m.id, r.id, m.user_id, m.player_name, m.game_id, m.rank, m.position,
          m.confirmed ? 1 : 0, m.confirmed_at);
      }
    }

    const insStand = db.prepare(`INSERT INTO standings
      (season_id,team_id,rank_no,points,wins,losses,streak,goals_for,goals_against)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    for (const st of SEED_STANDINGS) {
      insStand.run(st.season_id, st.team_id, st.rank_no, st.points, st.wins, st.losses,
        st.streak, st.goals_for, st.goals_against);
    }

    db.prepare('INSERT INTO audit_logs (id,actor_id,action,target,detail,created_at) VALUES (?,?,?,?,?,?)')
      .run(randomUUID(), 'system', 'seed', 'database', '初始种子数据写入', iso(new Date()));

    tx('COMMIT');
    return true;
  } catch (e) {
    tx('ROLLBACK');
    throw e;
  }
}

initSchema();
const seeded = seed();
if (seeded) console.log('[db] 首次启动，已写入种子数据 ->', DB_PATH);
else console.log('[db] 复用已有数据库 ->', DB_PATH);

/* ------------------------------------------------------------------ */
/* 业务查询与序列化                                                     */
/* ------------------------------------------------------------------ */

const dbGet = (sql, ...params) => db.prepare(sql).get(...params);
const dbAll = (sql, ...params) => db.prepare(sql).all(...params);
const dbRun = (sql, ...params) => db.prepare(sql).run(...params);

function rankLabel(key) { return RANK_LABELS[key] || key || '未定段'; }
function positionLabel(key) { return POSITION_LABELS[key] || key || '队员'; }

function publicUser(u) {
  if (!u) return null;
  const team = u.team_id ? dbGet('SELECT * FROM teams WHERE id=?', u.team_id) : null;
  return {
    id: u.id, name: u.name, role: u.role, title: u.title,
    avatarColor: u.avatar_color, teamId: u.team_id,
    team: team ? { id: team.id, name: team.name, tag: team.tag, logoColor: team.logo_color, motto: team.motto } : null,
  };
}

function serializeSeason(s) {
  if (!s) return null;
  const regCount = dbGet('SELECT COUNT(*) AS c FROM registrations WHERE season_id=?', s.id).c;
  const teamCount = dbGet('SELECT COUNT(DISTINCT team_id) AS c FROM registrations WHERE season_id=? AND status!=?', s.id, 'draft').c;
  return {
    id: s.id, name: s.name, code: s.code, status: s.status,
    registerDeadline: s.register_deadline, startAt: s.start_at, endAt: s.end_at,
    rankMin: s.rank_min, rankMinLabel: rankLabel(s.rank_min),
    groupRule: s.group_rule, groupRuleLabel: s.group_rule_label,
    minRoster: s.min_roster, maxRoster: s.max_roster,
    prizePool: s.prize_pool, coverColor: s.cover_color, description: s.description,
    registrationCount: regCount, teamCount,
  };
}

function serializeMember(m) {
  return {
    id: m.id, userId: m.user_id, playerName: m.player_name, gameId: m.game_id,
    rank: m.rank, rankLabel: rankLabel(m.rank), position: m.position,
    positionLabel: positionLabel(m.position),
    confirmed: !!m.confirmed, confirmedAt: m.confirmed_at,
  };
}

function serializeRegistration(r) {
  const team = dbGet('SELECT * FROM teams WHERE id=?', r.team_id);
  const season = dbGet('SELECT * FROM seasons WHERE id=?', r.season_id);
  const members = dbAll('SELECT * FROM roster_members WHERE registration_id=? ORDER BY rowid', r.id).map(serializeMember);
  const captain = r.captain_id ? publicUser(dbGet('SELECT * FROM users WHERE id=?', r.captain_id)) : null;
  const gap = Math.max(0, (season?.min_roster || 5) - members.length);
  const confirmedCount = members.filter((m) => m.confirmed).length;
  return {
    id: r.id, seasonId: r.season_id, seasonName: season?.name,
    teamId: r.team_id,
    team: team ? { id: team.id, name: team.name, tag: team.tag, logoColor: team.logo_color, motto: team.motto } : null,
    captainId: r.captain_id, captain,
    groupName: r.group_name, status: r.status,
    contact: r.contact, contactPhone: r.contact_phone, remark: r.remark,
    submittedAt: r.submitted_at, createdAt: r.created_at, updatedAt: r.updated_at,
    roster: members,
    rosterSize: members.length,
    minRoster: season?.min_roster || 5,
    maxRoster: season?.max_roster || 8,
    gapCount: gap,
    confirmedCount,
    rankMin: season?.rank_min,
  };
}

function serializeStanding(st) {
  const team = dbGet('SELECT * FROM teams WHERE id=?', st.team_id);
  return {
    rankNo: st.rank_no, teamId: st.team_id,
    team: team ? { id: team.id, name: team.name, tag: team.tag, logoColor: team.logo_color, motto: team.motto } : null,
    points: st.points, wins: st.wins, losses: st.losses, streak: st.streak,
    goalsFor: st.goals_for, goalsAgainst: st.goals_against,
    winRate: st.wins + st.losses > 0 ? Math.round((st.wins / (st.wins + st.losses)) * 100) : 0,
  };
}

function addAudit(actorId, action, target, detail) {
  dbPrepareLog(action, actorId, target, detail);
}
function dbPrepareLog(action, actorId, target, detail) {
  db.prepare('INSERT INTO audit_logs (id,actor_id,action,target,detail,created_at) VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), actorId || null, action, target || null, detail || null, iso(new Date()));
}

/* ------------------------------------------------------------------ */
/* HTTP 工具                                                            */
/* ------------------------------------------------------------------ */

function sendJson(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function ok(res, data) { sendJson(res, 200, { code: 0, data }); }
function fail(res, code, message, extra = {}) {
  sendJson(res, code, { code, message, ...extra });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) { reject(new Error('请求体过大')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON 解析失败')); }
    });
    req.on('error', reject);
  });
}

function getActor(req) {
  // 约定头：X-User-Id；同时兼容 query ?as=（仅便于浏览器直接调试）
  const id = req.headers['x-user-id'] || new URL(req.url, 'http://x').searchParams.get('as');
  if (!id) return null;
  return dbGet('SELECT * FROM users WHERE id=?', id) || null;
}

function requireActor(req, res) {
  const actor = getActor(req);
  if (!actor) { fail(res, 401, '未携带身份信息（X-User-Id），请先选择当前登录身份'); return null; }
  return actor;
}

// 路由匹配：/api/registrations/:id
function matchRoute(method, pathname, routes) {
  for (const route of routes) {
    if (route.method !== method) continue;
    const rp = route.pattern.split('/').filter(Boolean);
    const ap = pathname.split('/').filter(Boolean);
    if (rp.length !== ap.length) continue;
    const params = {};
    let matched = true;
    for (let i = 0; i < rp.length; i++) {
      if (rp[i].startsWith(':')) params[rp[i].slice(1)] = decodeURIComponent(ap[i]);
      else if (rp[i] !== ap[i]) { matched = false; break; }
    }
    if (matched) return { route, params };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 路由                                                                 */
/* ------------------------------------------------------------------ */

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

// 健康检查 / 元数据
route('GET', '/api/health', (_req, res) => ok(res, { service: 'esports-guild-api', time: new Date().toISOString(), db: DB_PATH }));

route('GET', '/api/meta', (_req, res) => ok(res, {
  ranks: RANK_ORDER.map((k) => ({ value: k, label: RANK_LABELS[k] })),
  positions: POSITIONS.map((k) => ({ value: k, label: POSITION_LABELS[k] })),
  roles: [
    { value: 'operator', label: '公会运营' },
    { value: 'captain', label: '战队队长' },
    { value: 'member', label: '参赛队员' },
  ],
}));

// 身份列表（供前端切换模拟身份）
route('GET', '/api/users', (_req, res) => {
  const users = dbAll('SELECT * FROM users ORDER BY role, id').map(publicUser);
  ok(res, users);
});

// 当前身份
route('GET', '/api/me', (req, res) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  ok(res, publicUser(actor));
});

// 赛季列表
route('GET', '/api/seasons', (req, res) => {
  const url = new URL(req.url, 'http://x');
  const status = url.searchParams.get('status');
  let rows = dbAll('SELECT * FROM seasons ORDER BY datetime(created_at) DESC');
  if (status) rows = rows.filter((s) => s.status === status);
  ok(res, rows.map(serializeSeason));
});

// 赛季详情
route('GET', '/api/seasons/:id', (req, res, params) => {
  const s = dbGet('SELECT * FROM seasons WHERE id=?', params.id);
  if (!s) return fail(res, 404, '赛季不存在');
  ok(res, serializeSeason(s));
});

// 运营：创建赛季
route('POST', '/api/seasons', async (req, res) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  if (actor.role !== 'operator') return fail(res, 403, '只有公会运营可以创建赛季活动');
  const body = await readBody(req).catch(() => null);
  if (!body) return fail(res, 400, '请求体格式错误');

  const name = (body.name || '').trim();
  const deadline = body.registerDeadline || body.register_deadline;
  if (!name) return fail(res, 400, '请填写赛季名称');
  if (!deadline || Number.isNaN(Date.parse(deadline))) return fail(res, 400, '请配置有效的报名截止时间');
  const minRoster = Number(body.minRoster || 5);
  const maxRoster = Number(body.maxRoster || 8);
  if (minRoster < 3 || maxRoster > 12 || minRoster > maxRoster) {
    return fail(res, 400, '名单人数配置无效（要求 3 ≤ 最少 ≤ 最多 ≤ 12）');
  }

  const id = body.id || `s_${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;
  if (dbGet('SELECT id FROM seasons WHERE id=?', id)) return fail(res, 409, '赛季 ID 已存在');
  const ts = iso(new Date());
  db.prepare(`INSERT INTO seasons
    (id,name,code,status,register_deadline,start_at,end_at,rank_min,group_rule,group_rule_label,
     min_roster,max_roster,prize_pool,cover_color,description,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, name, body.code || `S${Date.now().toString(36).toUpperCase()}`, body.status || 'open',
    new Date(deadline).toISOString(),
    body.startAt ? new Date(body.startAt).toISOString() : null,
    body.endAt ? new Date(body.endAt).toISOString() : null,
    RANK_ORDER.includes(body.rankMin) ? body.rankMin : 'gold',
    ['rank_band', 'strength', 'manual'].includes(body.groupRule) ? body.groupRule : 'rank_band',
    body.groupRuleLabel || '按段位区间自动分组',
    minRoster, maxRoster, Number(body.prizePool || 0),
    body.coverColor || '#7c6cff', body.description || '', ts,
  );
  addAudit(actor.id, 'season.create', id, `创建赛季「${name}」`);
  ok(res, serializeSeason(dbGet('SELECT * FROM seasons WHERE id=?', id)));
});

// 运营：更新赛季配置（报名截止 / 段位门槛 / 分组规则等）
route('PUT', '/api/seasons/:id', async (req, res, params) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  if (actor.role !== 'operator') return fail(res, 403, '只有公会运营可以修改赛季配置');
  const s = dbGet('SELECT * FROM seasons WHERE id=?', params.id);
  if (!s) return fail(res, 404, '赛季不存在');
  const body = await readBody(req).catch(() => null);
  if (!body) return fail(res, 400, '请求体格式错误');

  const next = {
    name: body.name ? String(body.name).trim() : s.name,
    code: body.code ?? s.code,
    status: body.status ?? s.status,
    register_deadline: body.registerDeadline ? new Date(body.registerDeadline).toISOString() : s.register_deadline,
    start_at: body.startAt !== undefined ? (body.startAt ? new Date(body.startAt).toISOString() : null) : s.start_at,
    end_at: body.endAt !== undefined ? (body.endAt ? new Date(body.endAt).toISOString() : null) : s.end_at,
    rank_min: RANK_ORDER.includes(body.rankMin) ? body.rankMin : s.rank_min,
    group_rule: ['rank_band', 'strength', 'manual'].includes(body.groupRule) ? body.groupRule : s.group_rule,
    group_rule_label: body.groupRuleLabel ?? s.group_rule_label,
    min_roster: body.minRoster != null ? Number(body.minRoster) : s.min_roster,
    max_roster: body.maxRoster != null ? Number(body.maxRoster) : s.max_roster,
    prize_pool: body.prizePool != null ? Number(body.prizePool) : s.prize_pool,
    cover_color: body.coverColor ?? s.cover_color,
    description: body.description ?? s.description,
  };
  if (next.min_roster < 3 || next.max_roster > 12 || next.min_roster > next.max_roster) {
    return fail(res, 400, '名单人数配置无效（要求 3 ≤ 最少 ≤ 最多 ≤ 12）');
  }
  db.prepare(`UPDATE seasons SET name=?,code=?,status=?,register_deadline=?,start_at=?,end_at=?,
    rank_min=?,group_rule=?,group_rule_label=?,min_roster=?,max_roster=?,prize_pool=?,cover_color=?,description=?
    WHERE id=?`).run(
    next.name, next.code, next.status, next.register_deadline, next.start_at, next.end_at,
    next.rank_min, next.group_rule, next.group_rule_label, next.min_roster, next.max_roster,
    next.prize_pool, next.cover_color, next.description, params.id,
  );
  addAudit(actor.id, 'season.update', params.id, `更新赛季「${next.name}」配置`);
  ok(res, serializeSeason(dbGet('SELECT * FROM seasons WHERE id=?', params.id)));
});

// 积分榜
route('GET', '/api/seasons/:id/standings', (req, res, params) => {
  const s = dbGet('SELECT id FROM seasons WHERE id=?', params.id);
  if (!s) return fail(res, 404, '赛季不存在');
  const rows = dbAll('SELECT * FROM standings WHERE season_id=? ORDER BY rank_no ASC', params.id);
  ok(res, rows.map(serializeStanding));
});

// 报名列表（支持 season / status / group / keyword / mine 筛选）
route('GET', '/api/registrations', (req, res) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const url = new URL(req.url, 'http://x');
  const seasonId = url.searchParams.get('seasonId');
  const status = url.searchParams.get('status');
  const group = url.searchParams.get('group');
  const keyword = (url.searchParams.get('keyword') || '').trim().toLowerCase();
  const mine = url.searchParams.get('mine') === '1';

  let rows = dbAll('SELECT * FROM registrations ORDER BY datetime(updated_at) DESC');
  if (seasonId) rows = rows.filter((r) => r.season_id === seasonId);
  if (status) rows = rows.filter((r) => r.status === status);
  if (group) rows = rows.filter((r) => r.group_name === group);
  if (mine) rows = rows.filter((r) => r.captain_id === actor.id || actor.team_id === r.team_id);

  let list = rows.map(serializeRegistration);
  if (keyword) {
    list = list.filter((r) =>
      r.team?.name.toLowerCase().includes(keyword) ||
      r.team?.tag.toLowerCase().includes(keyword) ||
      (r.captain?.name || '').toLowerCase().includes(keyword) ||
      r.roster.some((m) => m.playerName.toLowerCase().includes(keyword) || m.gameId.toLowerCase().includes(keyword)),
    );
  }
  ok(res, list);
});

// 我的报名（队长视角：自己战队的报名）
route('GET', '/api/registrations/mine', (req, res) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const rows = dbAll('SELECT * FROM registrations WHERE captain_id=? OR team_id=? ORDER BY datetime(updated_at) DESC',
    actor.id, actor.team_id || '__none__');
  ok(res, rows.map(serializeRegistration));
});

// 报名详情
route('GET', '/api/registrations/:id', (req, res, params) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const r = dbGet('SELECT * FROM registrations WHERE id=?', params.id);
  if (!r) return fail(res, 404, '报名记录不存在');
  ok(res, serializeRegistration(r));
});

// 队长/运营：创建报名（队长只能为自己绑定的战队报名）
route('POST', '/api/registrations', async (req, res) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const body = await readBody(req).catch(() => null);
  if (!body) return fail(res, 400, '请求体格式错误');

  const season = dbGet('SELECT * FROM seasons WHERE id=?', body.seasonId);
  if (!season) return fail(res, 404, '赛季不存在');

  let teamId = body.teamId;
  if (actor.role === 'captain') {
    if (!actor.team_id) return fail(res, 403, '当前队长账号未绑定战队，无法报名');
    teamId = actor.team_id; // 强制以自己战队名义
  } else if (actor.role === 'member') {
    return fail(res, 403, '参赛队员无权提交战队报名，请由战队队长操作');
  } else if (actor.role === 'operator') {
    if (!teamId) return fail(res, 400, '运营代报名需要指定 teamId');
  }
  const team = dbGet('SELECT * FROM teams WHERE id=?', teamId);
  if (!team) return fail(res, 404, '战队不存在');

  const deadlinePassed = new Date(season.register_deadline).getTime() < Date.now();
  if (deadlinePassed && actor.role !== 'operator') {
    return fail(res, 400, `报名已截止（截止时间 ${new Date(season.register_deadline).toLocaleString('zh-CN')}）`);
  }

  const exist = dbGet('SELECT id FROM registrations WHERE season_id=? AND team_id=?', season.id, teamId);
  if (exist) return fail(res, 409, '该战队在本赛季已有报名记录，请直接编辑原报名');

  const roster = Array.isArray(body.roster) ? body.roster : [];
  const id = `r_${season.id}_${team.id}`;
  const ts = iso(new Date());
  db.prepare(`INSERT INTO registrations
    (id,season_id,team_id,captain_id,group_name,status,contact,contact_phone,remark,submitted_at,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, season.id, team.id, actor.role === 'captain' ? actor.id : (body.captainId || team.captain_id || actor.id),
    body.groupName || '未分组', 'draft', body.contact || actor.name, body.contactPhone || '',
    body.remark || '', ts, ts, ts,
  );
  const insMember = db.prepare(`INSERT INTO roster_members (id,registration_id,user_id,player_name,game_id,rank,position,confirmed,confirmed_at)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const m of roster) {
    insMember.run(`m_${randomUUID().slice(0, 12)}`, id, m.userId || null, String(m.playerName || '').trim(),
      m.gameId || '', RANK_ORDER.includes(m.rank) ? m.rank : 'gold',
      POSITIONS.includes(m.position) ? m.position : 'sub', 0, null);
  }
  addAudit(actor.id, 'registration.create', id, `为「${team.name}」创建 ${season.name} 报名`);
  ok(res, serializeRegistration(dbGet('SELECT * FROM registrations WHERE id=?', id)));
});

/**
 * 更新报名（含名单）。
 * 鉴权核心：
 *  - operator 可改任意报名；
 *  - captain 只能改 captain_id = 自己 或 team_id = 自己绑定战队 的报名；
 *  - member 无权改报名。
 * 越权一律 403。
 */
route('PUT', '/api/registrations/:id', async (req, res, params) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const r = dbGet('SELECT * FROM registrations WHERE id=?', params.id);
  if (!r) return fail(res, 404, '报名记录不存在');

  const isOwnerCaptain = actor.role === 'captain' && (r.captain_id === actor.id || r.team_id === actor.team_id);
  const isOperator = actor.role === 'operator';
  if (!isOwnerCaptain && !isOperator) {
    addAudit(actor.id, 'registration.denied', r.id, `越权修改被拒绝（身份 ${actor.role}/${actor.id}）`);
    return fail(res, 403, '无权修改其他战队的报名：队长仅可操作自己战队的报名记录');
  }

  const body = await readBody(req).catch(() => null);
  if (!body) return fail(res, 400, '请求体格式错误');

  const season = dbGet('SELECT * FROM seasons WHERE id=?', r.season_id);
  const deadlinePassed = season && new Date(season.register_deadline).getTime() < Date.now();
  // 截止后队长冻结编辑；运营仍可调整
  if (deadlinePassed && isOwnerCaptain && body.freeze !== false) {
    return fail(res, 400, '报名已截止，名单已冻结；如需调整请联系公会运营');
  }

  const groupName = body.groupName ?? r.group_name;
  const contact = body.contact ?? r.contact;
  const contactPhone = body.contactPhone ?? r.contact_phone;
  const remark = body.remark ?? r.remark;
  const status = isOperator && body.status ? body.status : r.status;
  const submittedAt = (status === 'submitted' || status === 'approved') && !r.submitted_at ? iso(new Date()) : r.submitted_at;

  db.prepare(`UPDATE registrations SET group_name=?,status=?,contact=?,contact_phone=?,remark=?,
    submitted_at=?,updated_at=? WHERE id=?`).run(
    groupName, status, contact, contactPhone, remark, submittedAt, iso(new Date()), r.id,
  );

  // 名单全量替换（前端提交完整名单；保留已确认状态按 userId/游戏ID 匹配）
  if (Array.isArray(body.roster)) {
    const oldMembers = dbAll('SELECT * FROM roster_members WHERE registration_id=?', r.id);
    const oldByUser = new Map(oldMembers.filter((m) => m.user_id).map((m) => [m.user_id, m]));
    const oldByGame = new Map(oldMembers.map((m) => [m.game_id, m]));
    db.prepare('DELETE FROM roster_members WHERE registration_id=?').run(r.id);
    const ins = db.prepare(`INSERT INTO roster_members (id,registration_id,user_id,player_name,game_id,rank,position,confirmed,confirmed_at)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    for (const m of body.roster) {
      const name = String(m.playerName || '').trim();
      if (!name) continue;
      const prev = (m.userId && oldByUser.get(m.userId)) || (m.gameId && oldByGame.get(m.gameId));
      const confirmed = m.confirmed != null ? (m.confirmed ? 1 : 0) : (prev?.confirmed || 0);
      ins.run(m.id || `m_${randomUUID().slice(0, 12)}`, r.id, m.userId || prev?.user_id || null,
        name, m.gameId || '', RANK_ORDER.includes(m.rank) ? m.rank : 'gold',
        POSITIONS.includes(m.position) ? m.position : 'sub',
        confirmed, confirmed ? (prev?.confirmed_at || iso(new Date())) : null);
    }
  }

  addAudit(actor.id, 'registration.update', r.id,
    `${isOperator ? '运营' : '队长'}更新报名（状态=${status}，名单=${Array.isArray(body.roster) ? body.roster.length : '未改'}人）`);
  ok(res, serializeRegistration(dbGet('SELECT * FROM registrations WHERE id=?', r.id)));
});

// 队员：个人页确认参战（只能确认自己关联的名单条目）
route('POST', '/api/roster/:memberId/confirm', async (req, res, params) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const m = dbGet('SELECT * FROM roster_members WHERE id=?', params.memberId);
  if (!m) return fail(res, 404, '名单条目不存在');
  if (actor.role !== 'member' || m.user_id !== actor.id) {
    addAudit(actor.id, 'roster.confirm.denied', m.id, `越权确认被拒绝（${actor.id} -> member ${m.user_id}）`);
    return fail(res, 403, '只能由名单中的参赛队员本人确认参战');
  }
  if (m.confirmed) return ok(res, serializeMember(dbGet('SELECT * FROM roster_members WHERE id=?', m.id)));
  db.prepare('UPDATE roster_members SET confirmed=1, confirmed_at=? WHERE id=?').run(iso(new Date()), m.id);
  addAudit(actor.id, 'roster.confirm', m.id, `「${m.player_name}」确认参战`);
  ok(res, serializeMember(dbGet('SELECT * FROM roster_members WHERE id=?', m.id)));
});

// 队员：撤回确认（可选，便于演示切换）
route('POST', '/api/roster/:memberId/unconfirm', async (req, res, params) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const m = dbGet('SELECT * FROM roster_members WHERE id=?', params.memberId);
  if (!m) return fail(res, 404, '名单条目不存在');
  if (actor.role !== 'member' || m.user_id !== actor.id) return fail(res, 403, '只能操作本人的参战状态');
  db.prepare('UPDATE roster_members SET confirmed=0, confirmed_at=NULL WHERE id=?').run(m.id);
  ok(res, serializeMember(dbGet('SELECT * FROM roster_members WHERE id=?', m.id)));
});

// 个人中心：当前身份相关的全部参赛信息
route('GET', '/api/my/overview', (req, res) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  const me = publicUser(actor);
  let myMemberships = [];
  if (actor.role === 'member') {
    myMemberships = dbAll(`
      SELECT m.*, r.id AS reg_id, r.season_id, r.status AS reg_status, r.group_name,
             s.name AS season_name, s.register_deadline, s.status AS season_status,
             t.name AS team_name, t.tag AS team_tag, t.logo_color AS team_color
      FROM roster_members m
      JOIN registrations r ON r.id = m.registration_id
      JOIN seasons s ON s.id = r.season_id
      JOIN teams t ON t.id = r.team_id
      WHERE m.user_id=?
      ORDER BY datetime(s.created_at) DESC`, actor.id).map((row) => ({
      member: serializeMember({ id: row.id, user_id: row.user_id, player_name: row.player_name, game_id: row.game_id,
        rank: row.rank, position: row.position, confirmed: row.confirmed, confirmed_at: row.confirmed_at }),
      registrationId: row.reg_id, seasonId: row.season_id, seasonName: row.season_name,
      seasonStatus: row.season_status, registerDeadline: row.register_deadline,
      regStatus: row.reg_status, groupName: row.group_name,
      team: { name: row.team_name, tag: row.team_tag, logoColor: row.team_color },
    }));
  }
  const myRegistrations = dbAll('SELECT * FROM registrations WHERE captain_id=? OR team_id=? ORDER BY datetime(updated_at) DESC',
    actor.id, actor.team_id || '__none__').map(serializeRegistration);
  const pendingConfirmCount = myMemberships.filter((x) => !x.member.confirmed).length;
  ok(res, { user: me, memberships: myMemberships, registrations: myRegistrations, pendingConfirmCount });
});

// 运营：审计日志
route('GET', '/api/audit-logs', (req, res) => {
  const actor = requireActor(req, res);
  if (!actor) return;
  if (actor.role !== 'operator') return fail(res, 403, '只有公会运营可以查看操作日志');
  const rows = dbAll('SELECT * FROM audit_logs ORDER BY datetime(created_at) DESC LIMIT 100');
  ok(res, rows.map((l) => ({
    id: l.id, actorId: l.actor_id, action: l.action, target: l.target, detail: l.detail, createdAt: l.created_at,
    actor: l.actor_id ? publicUser(dbGet('SELECT * FROM users WHERE id=?', l.actor_id)) : null,
  })));
});

/* ------------------------------------------------------------------ */
/* 静态托管前端构建产物（可选：web/dist 存在时单端口提供完整平台）          */
/* ------------------------------------------------------------------ */

const DIST_DIR = join(__dirname, '..', 'web', 'dist');
const STATIC_MIME = {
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
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (!existsSync(DIST_DIR)) return false;
  let rel = decodeURIComponent(pathname.split('?')[0]);
  let filePath = normalize(join(DIST_DIR, rel));
  // 防目录穿越
  if (!filePath.startsWith(DIST_DIR)) { res.writeHead(403); res.end('Forbidden'); return true; }
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    // SPA 路由回退
    filePath = join(DIST_DIR, 'index.html');
  }
  if (!existsSync(filePath)) return false;
  const type = STATIC_MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  if (req.method === 'HEAD') { res.end(); return true; }
  const stream = createReadStream(filePath);
  stream.on('error', () => { if (!res.headersSent) { res.writeHead(404); res.end('Not Found'); } });
  stream.pipe(res);
  return true;
}

/* ------------------------------------------------------------------ */
/* 服务器                                                               */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  // CORS（本地开发 + 便于直连调试）
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-User-Id');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (pathname.startsWith('/api/')) {
    try {
      const matched = matchRoute(req.method, pathname, routes);
      if (!matched) return fail(res, 404, `接口不存在：${req.method} ${pathname}`);
      await matched.route.handler(req, res, matched.params);
    } catch (err) {
      console.error('[api error]', err);
      if (!res.headersSent) fail(res, 500, err.message || '服务器内部错误');
    }
    return;
  }

  // 非 API：若已构建前端（web/dist），由本服务直接托管（单端口 8797 即可运行完整平台）
  if (serveStatic(req, res, pathname)) return;

  // 否则返回 API 欢迎信息（开发模式下前端由 Vite 5173 提供）
  sendJson(res, 200, {
    service: 'esports-guild-api',
    message: '电竞公会赛季活动平台 API 运行中。开发模式请运行 web 目录下的 Vite（默认 5173，/api 代理到本服务）；或先执行 npm run build:web 后由本服务托管 dist。',
    endpoints: ['/api/health', '/api/users', '/api/me', '/api/meta', '/api/seasons', '/api/registrations', '/api/seasons/:id/standings'],
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  电竞公会赛季平台 API 已启动`);
  console.log(`  -> http://127.0.0.1:${PORT}`);
  console.log(`  -> 数据库 ${DB_PATH}\n`);
});

// 优雅退出
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { try { db.close(); } catch {} server.close(() => process.exit(0)); });
}
