/**
 * 重置演示数据:把测试期间提交的随访记录恢复为待随访。
 * 判定依据:note / reaction_note 以 E2E 开头,或所有非种子的已完成任务。
 * 用法:node src/reset.js
 */
import { db } from './db.js';

const result = db.prepare(
  `UPDATE followups SET status='pending', completed_at=NULL, aldrete=NULL,
   s_activity=NULL, s_respiration=NULL, s_circulation=NULL, s_consciousness=NULL,
   s_spo2=NULL, reactions='[]', reaction_note=NULL, note=NULL
   WHERE reaction_note LIKE 'E2E%' OR note LIKE 'E2E%'`,
).run();

const stats = db.prepare('SELECT status, COUNT(*) AS c FROM followups GROUP BY status').all();
console.log(`已重置 ${result.changes} 条测试记录`);
console.log('当前状态分布:', stats);
