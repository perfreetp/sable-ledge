// 适宜等级徽章：直接订阅 ui.selected，保证情景切换 / 阈值重算后等级与分数即时刷新

import { Show } from 'solid-js';
import { ui } from '../store';
import { GRADE_META } from '../core/suitability';

export default function GradeBadge(props: { size?: 'sm' | 'md'; showScore?: boolean }) {
  const grade = () => ui.selected?.grade ?? -1;
  const meta = () => (grade() >= 0 && grade() <= 3 ? GRADE_META[grade()] : null);
  const cls = () => `grade-badge ${props.size === 'sm' ? 'sm' : ''}`;
  return (
    <Show when={meta()} fallback={<span class={`${cls()} nodata`}>非淹没</span>}>
      {(m) => (
        <span class={cls()} style={{ background: m().color }}>
          {m().name}
          {props.showScore !== false && ui.selected && ui.selected.score >= 0
            ? ` ${Math.round(ui.selected.score)}分`
            : ''}
        </span>
      )}
    </Show>
  );
}
