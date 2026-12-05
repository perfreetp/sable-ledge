/** 业务字典常量(与后端保持一致) */
export const GRADE_BANDS = [
  { key: 'good', label: '优(9-10分)', min: 9, max: 10 },
  { key: 'fair', label: '良(7-8分)', min: 7, max: 8 },
  { key: 'poor', label: '待改进(≤6分)', min: 0, max: 6 },
];

export function gradeOf(aldrete) {
  if (aldrete == null) return null;
  if (aldrete >= 9) return 'good';
  if (aldrete >= 7) return 'fair';
  return 'poor';
}

export const GRADE_LABEL = {
  good: '优', fair: '良', poor: '待改进',
};

export const REACTION_OPTIONS = [
  { key: 'pain', label: '切口疼痛' },
  { key: 'nausea', label: '恶心呕吐' },
  { key: 'shiver', label: '寒战' },
  { key: 'agitation', label: '躁动谵妄' },
  { key: 'hypoxemia', label: '低氧血症' },
  { key: 'hypertension', label: '高血压' },
  { key: 'urinary', label: '尿潴留' },
  { key: 'allergy', label: '过敏反应' },
];

export const REACTION_LABEL = Object.fromEntries(REACTION_OPTIONS.map((r) => [r.key, r.label]));

export const SCORE_DIMS = [
  { key: 's_activity', label: '活动力' },
  { key: 's_respiration', label: '呼吸' },
  { key: 's_circulation', label: '循环' },
  { key: 's_consciousness', label: '意识' },
  { key: 's_spo2', label: 'SpO₂' },
];

export const KIND_LABEL = {
  pacu_assess: 'PACU 节律评估',
  pacu_discharge: 'PACU 出室评估',
  followup_24h: '术后 24h 随访',
  followup_48h: '术后 48h 随访',
  followup_72h: '术后 72h 随访',
  daily_followup: '日常随访',
  task: '随访任务',
};

export function fmtTime(iso, withDate = true) {
  if (!iso) return '—';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return withDate ? `${date} ${time}` : time;
}

export function fmtDay(iso) {
  if (!iso) return '—';
  return iso.slice(0, 10);
}
