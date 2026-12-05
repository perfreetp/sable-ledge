export default function LoadingScreen() {
  return (
    <div class="loading-screen">
      <div class="loading-card">
        <div class="loading-logo">
          <svg viewBox="0 0 32 32" width="56" height="56">
            <circle cx="16" cy="16" r="15" fill="none" stroke="#dbeafe" stroke-width="3" />
            <path d="M7 21c4-1 5-9 9-9s5 6 9 5" fill="none" stroke="#1d4ed8" stroke-width="2.4" stroke-linecap="round" />
            <circle cx="7" cy="21" r="2.6" fill="#38bdf8" />
            <circle cx="16" cy="12" r="2.8" fill="#f59e0b" />
            <circle cx="25" cy="17" r="2.6" fill="#ef4444" />
          </svg>
          <span class="loading-spinner" />
        </div>
        <h2>正在铺开运州市线网</h2>
        <p>生成 9 个片区 · 道路等级网络 · 地铁与 1200+ 公交线路 · 数万个站点…</p>
        <div class="loading-bar"><span /></div>
      </div>
    </div>
  );
}
