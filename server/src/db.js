import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = join(DATA_DIR, 'portal.db');

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

/** 安全分页参数 */
export function paging(url) {
  const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(5, parseInt(url.searchParams.get('pageSize') ?? '20', 10) || 20));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function jsonOrNull(v) {
  if (v == null) return null;
  try { return JSON.parse(v); } catch { return v; }
}

/** followups 行 -> 对外结构(JSON 字段解析) */
export function hydrateFollowup(row) {
  if (!row) return null;
  return {
    ...row,
    reactions: jsonOrNull(row.reactions) ?? [],
    photos: jsonOrNull(row.photos) ?? [],
  };
}

export function hydratePatient(row) {
  if (!row) return null;
  return row;
}
