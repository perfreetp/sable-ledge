import { useState } from 'react';
import { Modal } from './Common.jsx';
import { SCORE_DIMS, REACTION_OPTIONS, KIND_LABEL } from '../lib/constants.js';
import { submitFollowup } from '../lib/data.js';
import { useAppStore } from '../store/app.js';

/** 护士登记 Aldrete 复苏评分 + 不良反应的弹窗 */
export default function SubmitModal({ followup, onClose, onDone }) {
  const [scores, setScores] = useState({
    s_activity: 0, s_respiration: 0, s_circulation: 0, s_consciousness: 0, s_spo2: 0,
  });
  const [reactions, setReactions] = useState([]);
  const [note, setNote] = useState('');
  const [reactionNote, setReactionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState(null);
  const showToast = useAppStore((s) => s.showToast);

  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const grade = total >= 9 ? 'good' : total >= 7 ? 'fair' : 'poor';
  const gradeText = { good: '优 · 符合出室标准', fair: '良 · 需继续观察', poor: '待改进 · 需加强监护' }[grade];

  const toggleReaction = (key) => {
    setReactions((r) => (r.includes(key) ? r.filter((x) => x !== key) : [...r, key]));
  };

  const onSubmit = async () => {
    setSubmitting(true);
    setErr(null);
    try {
      await submitFollowup(followup.id, { ...scores, reactions, note, reaction_note: reactionNote });
      showToast('评分登记成功,工作台与质控统计已同步刷新');
      onDone?.();
      onClose();
    } catch (e) {
      setErr(e);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`复苏评分登记 · ${followup.patient?.name || followup.patient_id}`}
      onClose={onClose}
      width={820}
      footer={(
        <>
          <button className="btn" onClick={onClose} disabled={submitting}>取消</button>
          <button className="btn primary" onClick={onSubmit} disabled={submitting}>
            {submitting ? '提交中…' : '✅ 提交评分'}
          </button>
        </>
      )}
    >
      <div className="small muted" style={{ marginBottom: 12 }}>
        任务 {followup.id} · {KIND_LABEL[followup.kind] || followup.title} ·
        床位 {followup.patient?.bed || '—'} · 手术 {followup.patient?.surgery || '—'}
      </div>

      <div className="aldrete-total">
        Aldrete 总分:<b>{total}</b> / 10
        <span className={`badge ${grade}`} style={{ marginLeft: 10 }}>{gradeText}</span>
      </div>

      <div className="score-dims">
        {SCORE_DIMS.map((dim) => (
          <div className="score-dim" key={dim.key}>
            <div className="nm">{dim.label}</div>
            <div className="seg">
              {[0, 1, 2].map((v) => (
                <button
                  key={v}
                  className={scores[dim.key] === v ? 'sel' : ''}
                  onClick={() => setScores((s) => ({ ...s, [dim.key]: v }))}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="small muted" style={{ marginBottom: 14 }}>
        每项 0-2 分:活动力 / 呼吸 / 循环 / 意识 / SpO₂,五项之和为 Aldrete 总分
      </div>

      <h3 style={{ fontSize: 14, margin: '16px 0 8px' }}>不良反应(可多选)</h3>
      <div className="chk-group">
        {REACTION_OPTIONS.map((r) => (
          <span
            key={r.key}
            className={`chk ${reactions.includes(r.key) ? 'sel' : ''}`}
            onClick={() => toggleReaction(r.key)}
          >
            {reactions.includes(r.key) ? '☑' : '☐'} {r.label}
          </span>
        ))}
      </div>

      <h3 style={{ fontSize: 14, margin: '16px 0 8px' }}>不良反应描述</h3>
      <textarea
        className="input"
        placeholder="如:术后 6h 出现轻度恶心,未呕吐,已予对症处理…"
        value={reactionNote}
        onChange={(e) => setReactionNote(e.target.value)}
      />

      <h3 style={{ fontSize: 14, margin: '16px 0 8px' }}>随访备注</h3>
      <textarea
        className="input"
        placeholder="复苏过程、护理措施、交接注意事项…"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />

      {err && (
        <div className="error-box" style={{ marginTop: 14 }}>
          <span>{err.offline ? '📡 断网状态下无法提交,请恢复网络后重试(表单内容已保留)' : `⚠️ ${err.message}`}</span>
        </div>
      )}
    </Modal>
  );
}
