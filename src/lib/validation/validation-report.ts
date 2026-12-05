import type { ImportResult } from './import-json';

/** 校验结果 → UI 问题清单（已在 import-json 内生成中文，这里做分组摘要） */
export function summarizeValidation(result: ImportResult): {
  title: string;
  items: string[];
  tone: 'success' | 'error';
} {
  if (result.ok) {
    return {
      title: '数据校验通过',
      items: [`已载入 ${result.document?.equipments.length ?? 0} 台器械`],
      tone: 'success',
    };
  }
  return {
    title: `发现 ${result.issues.length} 处数据问题`,
    items: result.issues,
    tone: 'error',
  };
}
