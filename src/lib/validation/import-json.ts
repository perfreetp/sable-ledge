import type { EquipmentDocument } from '../types/equipment';
import { documentSchema, type DocumentInput } from './equipment.schema';

export interface ImportResult {
  ok: boolean;
  document?: EquipmentDocument;
  /** 扁平化后的中文错误清单（含字段路径） */
  issues: string[];
}

/** 校验并归一化导入的 JSON 文本 */
export function importEquipmentJson(jsonText: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, issues: [`JSON 解析失败：${(e as Error).message}`] };
  }

  const parsed = documentSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, issues: parsed.error.issues.map(formatIssue) };
  }
  // zod 已在运行时保证形状与单位（schema 约定所有长度数值均为 mm），
  // Mm 仅为编译期品牌类型，故在此集中做一次类型归一化，隔离 zod 推导类型。
  return { ok: true, document: toDomain(parsed.data), issues: [] };
}

/** 把 zod 输出归一化为内部领域模型（当前同构，集中在此便于后续演进） */
export function toDomain(input: DocumentInput): EquipmentDocument {
  const doc: EquipmentDocument = {
    schemaVersion: 1,
    units: 'mm',
    equipments: input.equipments.map((e) => ({
      ...e,
      rotationDeg: e.rotationDeg ?? 0,
    })) as EquipmentDocument['equipments'],
    room: input.room as EquipmentDocument['room'],
  };
  return doc;
}

function formatIssue(issue: { path: PropertyKey[]; message: string }): string {
  const path = issue.path.length > 0 ? issue.path.join('.') : '(根)';
  return `[${path}] ${issue.message}`;
}
