// 底部状态条：数据规模、光标坐标、缩放、操作提示

import { ui } from '../store';

export default function StatusBar() {
  return (
    <footer class="statusbar">
      <div class="sb-left">
        <span class={`sb-dot ${ui.ready ? 'ok' : 'busy'}`} />
        {ui.ready ? '地图就绪 · WebGL / PixiJS + pixi-viewport' : '正在初始化地图…'}
        <span class="sb-sep">|</span>
        <span>网格 320×70 = 22,400 单元</span>
        <span class="sb-sep">|</span>
        <span>多波束测点 4,577 · IDW(k=12)</span>
      </div>
      <div class="sb-right">
        {ui.cursor ? (
          <span>
            光标 X {ui.cursor.x.toFixed(1)} / Y {ui.cursor.y.toFixed(1)} m · 格 i={ui.cursor.i}, j={ui.cursor.j}
          </span>
        ) : (
          <span>滚轮缩放 · 拖拽平移 · 点击网格查看明细</span>
        )}
        <span class="sb-sep">|</span>
        <span>缩放 {ui.zoomPct}%</span>
      </div>
    </footer>
  );
}
