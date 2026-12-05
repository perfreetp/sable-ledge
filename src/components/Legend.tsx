export default function Legend() {
  return (
    <div class="legend">
      <div class="legend-title">图例 · 按缩放层级展开</div>
      <div class="legend-grid">
        <span class="lg-item"><i class="lg-line" style={{ background: '#e4393c', height: '3px' }} />地铁线路</span>
        <span class="lg-item"><i class="lg-line" style={{ background: '#2563eb', height: '4px' }} />骨干公交</span>
        <span class="lg-item"><i class="lg-line" style={{ background: '#0891b2', height: '3px' }} />干线公交</span>
        <span class="lg-item"><i class="lg-line" style={{ background: '#65a30d', height: '2px' }} />支线/微循环</span>
        <span class="lg-item"><i class="lg-dot hub" />换乘枢纽</span>
        <span class="lg-item"><i class="lg-dot major" />主要站点</span>
        <span class="lg-item"><i class="lg-dot normal" />普通站点</span>
        <span class="lg-item"><i class="lg-ring" />步行接驳圈</span>
      </div>
    </div>
  );
}
