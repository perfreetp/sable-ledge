import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const serverRoot = join(here, '..')
const dataDir = join(serverRoot, 'data')
mkdirSync(dataDir, { recursive: true })

export const db = new DatabaseSync(join(dataDir, 'msrw.sqlite'))
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      role       TEXT NOT NULL,          -- analyst | supervisor
      title      TEXT,
      color      TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cases (
      id                    TEXT PRIMARY KEY,
      code                  TEXT NOT NULL UNIQUE,
      sample_name           TEXT NOT NULL,
      analyte               TEXT NOT NULL,
      matrix                TEXT,
      instrument            TEXT,
      analyst_id            TEXT,
      status                TEXT NOT NULL DEFAULT 'draft', -- draft | pending | approved | rejected
      current_ms1_version   INTEGER NOT NULL DEFAULT 0,
      current_ms2_version   INTEGER NOT NULL DEFAULT 0,
      submit_snapshot       TEXT,
      created_at            TEXT NOT NULL,
      updated_at            TEXT NOT NULL,
      submitted_at          TEXT,
      approved_at           TEXT,
      signed_by             TEXT,
      signature             TEXT,
      sign_comment          TEXT
    );

    CREATE TABLE IF NOT EXISTS versions (
      id         TEXT PRIMARY KEY,
      case_id    TEXT NOT NULL,
      level      TEXT NOT NULL,           -- MS1 | MS2
      version_no INTEGER NOT NULL,
      source     TEXT NOT NULL DEFAULT 'seed', -- seed | upload
      note       TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (case_id, level, version_no)
    );

    CREATE TABLE IF NOT EXISTS acquisitions (
      id           TEXT PRIMARY KEY,
      version_id   TEXT NOT NULL,
      case_id      TEXT NOT NULL,
      level        TEXT NOT NULL,
      side         TEXT NOT NULL,        -- A | B 两次采集
      side_label   TEXT NOT NULL,
      acquired_at  TEXT,
      method       TEXT,
      point_count  INTEGER NOT NULL DEFAULT 0,
      rt_min       REAL,
      rt_max       REAL,
      points       TEXT NOT NULL DEFAULT '[]'  -- JSON: [[rt, intensity], ...]
    );

    CREATE TABLE IF NOT EXISTS peaks (
      id          TEXT PRIMARY KEY,
      acq_id      TEXT NOT NULL,
      version_id  TEXT NOT NULL,
      case_id     TEXT NOT NULL,
      level       TEXT NOT NULL,
      side        TEXT NOT NULL,
      seq         INTEGER NOT NULL,
      rt          REAL NOT NULL,
      height      REAL NOT NULL,
      area        REAL,
      abundance   REAL NOT NULL,          -- 归一化丰度百分比 0-100
      mz          REAL,
      assignment   TEXT,
      calibrated  INTEGER NOT NULL DEFAULT 0,
      updated_at  TEXT
    );

    CREATE TABLE IF NOT EXISTS review_actions (
      id          TEXT PRIMARY KEY,
      case_id     TEXT NOT NULL,
      version_id  TEXT,
      level       TEXT,
      type        TEXT NOT NULL,          -- submit | approve | reject
      actor_id    TEXT,
      actor_name  TEXT,
      role        TEXT,
      comment     TEXT,
      signature   TEXT,
      detail      TEXT,
      created_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id          TEXT PRIMARY KEY,
      case_id     TEXT NOT NULL,
      actor_id    TEXT,
      actor_name  TEXT,
      role        TEXT,
      action      TEXT NOT NULL,
      entity      TEXT,
      summary     TEXT NOT NULL,
      detail      TEXT,
      created_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_peaks_case ON peaks(case_id, level, version_id, side);
    CREATE INDEX IF NOT EXISTS idx_acq_case ON acquisitions(case_id);
    CREATE INDEX IF NOT EXISTS idx_audit_case ON audit_events(case_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_action_case ON review_actions(case_id, created_at);
  `)
}

export function resetAllTables() {
  db.exec(`
    DROP TABLE IF EXISTS audit_events;
    DROP TABLE IF EXISTS review_actions;
    DROP TABLE IF EXISTS peaks;
    DROP TABLE IF EXISTS acquisitions;
    DROP TABLE IF EXISTS versions;
    DROP TABLE IF EXISTS cases;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS meta;
  `)
  initSchema()
}

export function nowStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function genId(prefix) {
  return `${prefix}-${randomUUIDShort()}`
}

import { randomUUID } from 'node:crypto'
function randomUUIDShort() {
  return randomUUID().replace(/-/g, '').slice(0, 12)
}
