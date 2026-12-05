// 地图比例尺（按当前缩放选择整百米刻度）+ 指北针

import { createMemo } from 'solid-js';
import { ui } from '../store';

const NICE = [10, 20, 50, 100, 200, 500, 1000];

export default function ScaleBar() {
  const scale = createMemo(() => ui.zoomPct / 100); // 屏幕像素 / 世界米
  const choice = createMemo(() => {
    const pxPerM = scale() || 1;
    const targetPx = 96;
    const meters = targetPx / pxPerM;
    let best = NICE[0];
    for (const m of NICE) if (m <= meters) best = m;
    return { meters: best, px: Math.max(20, best * pxPerM) };
  });
  return (
    <>
      <div class="scale-bar">
        <div class="scale-line" style={{ width: `${choice().px}px` }}>
          <i />
          <i />
        </div>
        <span class="scale-text">{choice().meters >= 1000 ? `${choice().meters / 1000} km` : `${choice().meters} m`}</span>
      </div>
      <div class="north-arrow" title="北（坐标 Y 轴正向为图面下方）">
        <svg viewBox="0 0 40 40" width="40" height="40">
          <circle cx="20" cy="20" r="18" fill="rgba(10,18,32,0.62)" stroke="rgba(125,211,252,0.5)" />
          <path d="M20 7 L25 22 L20 19 L15 22 Z" fill="#e6edf7" />
          <path d="M20 33 L15 22 L20 25 L25 22 Z" fill="#64748b" />
          <text x="20" y="12.5" text-anchor="middle" font-size="8" fill="#7dd3fc" font-weight="700">N</text>
        </svg>
      </div>
    </>
  );
}
