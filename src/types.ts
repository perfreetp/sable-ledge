// 与 server/src 返回结构对应的前端类型

export type ThemeMode = 'light' | 'dark'
export type BrandKey = 'teal' | 'indigo'
export type CaseStatus = 'draft' | 'pending' | 'approved' | 'rejected'
export type Level = 'MS1' | 'MS2'
export type Side = 'A' | 'B'
export type UserRole = 'analyst' | 'supervisor'

export interface User {
  id: string
  name: string
  role: UserRole
  title: string
  color: string
  createdAt?: string
}

export interface Peak {
  id: string
  acqId: string
  versionId: string
  caseId: string
  level: Level
  side: Side
  seq: number
  rt: number
  height: number
  area: number
  abundance: number
  mz: number | null
  assignment: string | null
  calibrated: number
  updatedAt: string | null
  // 种子/上传生成时可能携带的模板标识(运行时数据无)
  tid?: number | string
}

export interface Acquisition {
  id: string
  versionId: string
  caseId: string
  level: Level
  side: Side
  sideLabel: string
  acquiredAt: string
  method: string
  pointCount: number
  rtMin: number
  rtMax: number
  points: [number, number][]
  peaks: Peak[]
}

export interface ReviewAction {
  id: string
  caseId: string
  versionId: string | null
  level: Level | null
  type: 'submit' | 'approve' | 'reject'
  actorId: string | null
  actorName: string | null
  role: UserRole | null
  comment: string | null
  signature: string | null
  detail: string | null
  createdAt: string
}

export interface AuditEvent {
  id: string
  caseId: string
  actorId: string | null
  actorName: string | null
  role: UserRole | null
  action: string
  entity: string | null
  summary: string
  detail: string | null
  createdAt: string
}

export interface SpectrumVersion {
  id: string
  caseId: string
  level: Level
  versionNo: number
  source: string
  note: string | null
  createdBy: string | null
  createdAt: string
  acquisitions: Acquisition[]
  rejections: ReviewAction[]
}

export interface CaseDetail {
  id: string
  code: string
  sampleName: string
  analyte: string
  matrix: string | null
  instrument: string | null
  analystId: string | null
  status: CaseStatus
  currentMs1Version: number
  currentMs2Version: number
  submitSnapshot: { MS1?: string; MS2?: string } | null
  createdAt: string
  updatedAt: string
  submittedAt: string | null
  approvedAt: string | null
  signedBy: string | null
  signature: string | null
  signComment: string | null
  analyst: User | null
  versions: SpectrumVersion[]
  actions: ReviewAction[]
  audit: AuditEvent[]
}

export interface CaseSummary {
  id: string
  code: string
  sampleName: string
  analyte: string
  matrix: string | null
  instrument: string | null
  analystId: string | null
  status: CaseStatus
  currentMs1Version: number
  currentMs2Version: number
  createdAt: string
  updatedAt: string
  submittedAt: string | null
  approvedAt: string | null
  signedBy: string | null
  signature: string | null
  signComment: string | null
  analystName: string | null
  analystColor: string | null
  rejectionCount: number
}

export interface CaseListResp {
  items: CaseSummary[]
  counts: Record<CaseStatus | 'all', number>
}

export interface SpectrumRecord {
  id: string
  caseId: string
  versionId: string
  level: Level
  side: Side
  sideLabel: string
  acquiredAt: string
  pointCount: number
  rtMin: number
  rtMax: number
  versionNo: number
  caseCode: string
  sampleName: string
  analyte: string
  caseStatus: CaseStatus
}

export interface SpectraResp {
  total: number
  limit: number
  offset: number
  items: SpectrumRecord[]
}

export interface HealthResp {
  ok: boolean
  service: string
  name: string
  time: string
  db: string
}

/** 对齐后的逐行比对结果(两侧峰表同序同行) */
export interface AlignedRow {
  key: string
  index: number
  left: Peak | null
  right: Peak | null
  rt: number | null
  rtDelta: number | null
  abundLeft: number | null
  abundRight: number | null
  abundDelta: number | null
  deviation: number | null
  warn: boolean
  onlySide: Side | null
}
