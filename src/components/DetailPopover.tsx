// 选中网格的浮动明细卡（跟随图面坐标，内容与右侧明细一致）

import { Show } from 'solid-js';
import { ui } from '../store';
import { controller } from '../map/controller';
import { SUBSTRATE_CLASSES } from '../core/types';
import GradeBadge from './GradeBadge';

export default function DetailPopover(props: { pos: { x: number; y: number } | null }) {
  const s = () => ui.selected;
  return (
    <Show when={s() && props.pos}>
      {(pos) => {
        const sel = s()!;
        // 靠近顶部时卡片改为向下展开
        const below = pos().y < 190;
        return (
          <div
            class={`detail-pop ${below ? 'below' : 'above'}`}
            style={{ left: `${pos().x}px`, top: `${pos().y}px` }}
            onClick={(e) => e.stopPropagation()}
          >
            <div class="dp-head">
              <span class="dp-title">
                网格 #{sel.cell}
                <small>
                  i={sel.i} j={sel.j} · ({sel.x.toFixed(0)}, {sel.y.toFixed(0)})m
                </small>
              </span>
              <button class="icon-btn" onClick={() => controller.selectCell(null)} aria-label="关闭明细">
                ✕
              </button>
            </div>
            <div class="dp-grid">
              <div class="dp-item">
                <span class="dp-k">水深</span>
                <span class="dp-v">{sel.depth.toFixed(2)} m</span>
              </div>
              <div class="dp-item">
                <span class="dp-k">流速</span>
                <span class="dp-v">{sel.velocity.toFixed(2)} m/s</span>
              </div>
              <div class="dp-item">
                <span class="dp-k">底质</span>
                <span class="dp-v">
                  <i class="sub-chip" style={{ background: SUBSTRATE_CLASSES[sel.substrateCode]?.color }} />
                  {sel.substrateName}
                </span>
              </div>
              <div class="dp-item">
                <span class="dp-k">适宜等级</span>
                <GradeBadge size="sm" />
              </div>
            </div>
            <span class="dp-arrow" />
          </div>
        );
      }}
    </Show>
  );
}
