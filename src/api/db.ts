/**
 * 浏览器本地数据库：所有业务数据存于 localStorage（键 ycoop.db.v1），
 * 刷新 / 重启浏览器后仍在。首次打开写入一套贴近油茶合作社业务的演示种子数据。
 */
import type {
  Batch,
  GradePrice,
  Settlement,
  User,
} from './generated/contract-types'

export const DB_KEY = 'ycoop.db.v1'

export interface StoredUser extends User {
  password: string
}

export interface DB {
  version: 1
  users: StoredUser[]
  batches: Batch[]
  settlements: Settlement[]
  gradePrices: GradePrice[]
  settings: {
    /** 模拟刷新令牌接口的额外延迟（ms），让排队过程可见 */
    refreshDelayMs: number
    latencyMinMs: number
    latencyMaxMs: number
  }
  seq: { batch: number; settlement: number; pickup: number }
}

function iso(date: string, hour = 9, minute = 0): string {
  return new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`).toISOString()
}

function seedDB(): DB {
  const users: StoredUser[] = [
    { id: 'u-collector-01', username: 'shouguo', password: '123456', name: '周建国', role: 'collector', roleLabel: '收果员' },
    { id: 'u-mill-01', username: 'zhayou', password: '123456', name: '林秀兰', role: 'mill', roleLabel: '榨油坊记账员' },
    { id: 'u-chairman-01', username: 'lishizhang', password: '123456', name: '陈德海', role: 'chairman', roleLabel: '理事长' },
  ]

  const gradePrices: GradePrice[] = [
    { grade: '一级', unitPrice: 168 },
    { grade: '二级', unitPrice: 128 },
    { grade: '三级', unitPrice: 96 },
  ]

  const batches: Batch[] = [
    {
      id: 'b-0001',
      code: 'PC-20261128-001',
      plotName: '东坡一号地块',
      variety: '长林4号',
      harvestDate: '2026-11-28',
      fruitWeight: 1250,
      pickedWeight: 0,
      remainingWeight: 1250,
      status: 'pending',
      collectorId: 'u-collector-01',
      collectorName: '周建国',
      note: '霜降后采摘，果相饱满',
      pickups: [],
      pressing: null,
      createdAt: iso('2026-11-28', 8, 20),
      updatedAt: iso('2026-11-28', 8, 20),
    },
    {
      id: 'b-0002',
      code: 'PC-20261130-002',
      plotName: '西岭二号地块',
      variety: '长林53号',
      harvestDate: '2026-11-30',
      fruitWeight: 980,
      pickedWeight: 0,
      remainingWeight: 980,
      status: 'pending',
      collectorId: 'u-collector-01',
      collectorName: '周建国',
      note: '',
      pickups: [],
      pressing: null,
      createdAt: iso('2026-11-30', 7, 45),
      updatedAt: iso('2026-11-30', 7, 45),
    },
    {
      id: 'b-0003',
      code: 'PC-20261122-003',
      plotName: '南坑三号地块',
      variety: '赣无1号',
      harvestDate: '2026-11-22',
      fruitWeight: 2000,
      pickedWeight: 2000,
      remainingWeight: 0,
      status: 'pressing',
      collectorId: 'u-collector-01',
      collectorName: '周建国',
      note: '分两车运抵榨油坊',
      pickups: [
        { id: 'pk-0001', quantity: 1200, operatorName: '林秀兰', at: iso('2026-11-25', 10, 10), note: '第一车' },
        { id: 'pk-0002', quantity: 800, operatorName: '林秀兰', at: iso('2026-11-27', 15, 30), note: '第二车' },
      ],
      pressing: {
        oilOutput: 132,
        yieldRate: 0.066,
        grade: '二级',
        review: false,
        operatorName: '林秀兰',
        at: iso('2026-11-29', 17, 0),
        note: '压榨两遍，油品清亮',
      },
      createdAt: iso('2026-11-22', 9, 0),
      updatedAt: iso('2026-11-29', 17, 0),
    },
    {
      id: 'b-0004',
      code: 'PC-20261125-004',
      plotName: '北坳四号地块',
      variety: '湘林210',
      harvestDate: '2026-11-25',
      fruitWeight: 1500,
      pickedWeight: 1500,
      remainingWeight: 0,
      status: 'pressing',
      collectorId: 'u-collector-01',
      collectorName: '周建国',
      note: '',
      pickups: [{ id: 'pk-0003', quantity: 1500, operatorName: '林秀兰', at: iso('2026-11-28', 11, 0) }],
      pressing: {
        oilOutput: 306,
        yieldRate: 0.204,
        grade: '一级',
        review: true,
        operatorName: '林秀兰',
        at: iso('2026-12-01', 16, 20),
        note: '出油率偏高，疑似登记或投料口径有误，待复核',
      },
      createdAt: iso('2026-11-25', 8, 30),
      updatedAt: iso('2026-12-01', 16, 20),
    },
    {
      id: 'b-0007',
      code: 'PC-20261201-007',
      plotName: '南坑三号地块',
      variety: '长林4号',
      harvestDate: '2026-12-01',
      fruitWeight: 1600,
      pickedWeight: 700,
      remainingWeight: 900,
      status: 'pressing',
      collectorId: 'u-collector-01',
      collectorName: '周建国',
      note: '先领一半试榨',
      pickups: [{ id: 'pk-0004', quantity: 700, operatorName: '林秀兰', at: iso('2026-12-02', 9, 20), note: '首批试榨' }],
      pressing: null,
      createdAt: iso('2026-12-01', 8, 0),
      updatedAt: iso('2026-12-02', 9, 20),
    },
    {
      id: 'b-0005',
      code: 'PC-20261112-005',
      plotName: '东坡一号地块',
      variety: '长林4号',
      harvestDate: '2026-11-12',
      fruitWeight: 1800,
      pickedWeight: 1800,
      remainingWeight: 0,
      status: 'settled',
      collectorId: 'u-collector-01',
      collectorName: '周建国',
      note: '',
      pickups: [
        { id: 'pk-0005', quantity: 1000, operatorName: '林秀兰', at: iso('2026-11-14', 10, 0) },
        { id: 'pk-0006', quantity: 800, operatorName: '林秀兰', at: iso('2026-11-15', 14, 0) },
      ],
      pressing: {
        oilOutput: 117,
        yieldRate: 0.065,
        grade: '一级',
        review: false,
        operatorName: '林秀兰',
        at: iso('2026-11-16', 16, 30),
      },
      settlementId: 's-0001',
      createdAt: iso('2026-11-12', 8, 0),
      updatedAt: iso('2026-11-18', 10, 0),
    },
    {
      id: 'b-0006',
      code: 'PC-20261108-006',
      plotName: '西岭二号地块',
      variety: '长林53号',
      harvestDate: '2026-11-08',
      fruitWeight: 2400,
      pickedWeight: 2400,
      remainingWeight: 0,
      status: 'settled',
      collectorId: 'u-collector-01',
      collectorName: '周建国',
      note: '',
      pickups: [{ id: 'pk-0007', quantity: 2400, operatorName: '林秀兰', at: iso('2026-11-10', 9, 0) }],
      pressing: {
        oilOutput: 168,
        yieldRate: 0.07,
        grade: '二级',
        review: false,
        operatorName: '林秀兰',
        at: iso('2026-11-14', 15, 0),
      },
      settlementId: 's-0002',
      createdAt: iso('2026-11-08', 8, 0),
      updatedAt: iso('2026-11-16', 11, 0),
    },
  ]

  const settlements: Settlement[] = [
    {
      id: 's-0001',
      code: 'JS-20261118-001',
      batchId: 'b-0005',
      batchCode: 'PC-20261112-005',
      plotName: '东坡一号地块',
      variety: '长林4号',
      collectorName: '周建国',
      harvestDate: '2026-11-12',
      fruitWeight: 1800,
      pickedWeight: 1800,
      oilOutput: 117,
      yieldRate: 0.065,
      grade: '一级',
      review: false,
      unitPrice: 168,
      amount: 19656,
      chairmanName: '陈德海',
      settledAt: iso('2026-11-18', 10, 0),
      note: '按一级山茶油等级价结算',
    },
    {
      id: 's-0002',
      code: 'JS-20261116-002',
      batchId: 'b-0006',
      batchCode: 'PC-20261108-006',
      plotName: '西岭二号地块',
      variety: '长林53号',
      collectorName: '周建国',
      harvestDate: '2026-11-08',
      fruitWeight: 2400,
      pickedWeight: 2400,
      oilOutput: 168,
      yieldRate: 0.07,
      grade: '二级',
      review: false,
      unitPrice: 128,
      amount: 21504,
      chairmanName: '陈德海',
      settledAt: iso('2026-11-16', 11, 0),
      note: '',
    },
  ]

  return {
    version: 1,
    users,
    batches,
    settlements,
    gradePrices,
    settings: { refreshDelayMs: 900, latencyMinMs: 120, latencyMaxMs: 320 },
    seq: { batch: 7, settlement: 2, pickup: 7 },
  }
}

function memoryFallback(): DB {
  // localStorage 不可用时（极少数隐私环境）的内存兜底
  return seedDB()
}

let memoryDB: DB | null = null

export function loadDB(): DB {
  if (memoryDB) return memoryDB
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DB
      if (parsed && parsed.version === 1 && Array.isArray(parsed.batches)) {
        memoryDB = parsed
        return parsed
      }
    }
  } catch {
    /* fall through to seed */
  }
  const db = seedDB()
  saveDB(db)
  memoryDB = db
  return db
}

export function saveDB(db: DB = loadDB()): void {
  memoryDB = db
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  } catch {
    /* 内存模式 */
  }
}

export function resetDB(): DB {
  const db = seedDB()
  saveDB(db)
  return db
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

/** 生成业务单号，如 PC-20261206-008 / JS-20261206-003 */
export function businessCode(prefix: 'PC' | 'JS', seq: number): string {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  return `${prefix}-${ymd}-${String(seq).padStart(3, '0')}`
}
