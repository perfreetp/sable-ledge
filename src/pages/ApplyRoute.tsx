import { onMount } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { state } from '../state/store';

/** 评审链接落地页：store 初始化时已解码令牌并合并状态，这里跳转到目标页 */
export default function ApplyRoute() {
  const nav = useNavigate();
  onMount(() => {
    const p = state.page;
    const target = p === 'district' ? '/district'
      : p === 'layers' ? '/layers'
      : p === 'compare' ? '/compare'
      : '/';
    nav(target, { replace: true });
  });
  return (
    <div class="loading-screen">
      <div class="loading-card">
        <div class="loading-logo">
          <svg viewBox="0 0 32 32" width="56" height="56">
            <circle cx="16" cy="16" r="15" fill="none" stroke="#dbeafe" stroke-width="3" />
            <path d="M7 21c4-1 5-9 9-9s5 6 9 5" fill="none" stroke="#1d4ed8" stroke-width="2.4" stroke-linecap="round" />
            <circle cx="16" cy="12" r="2.8" fill="#f59e0b" />
          </svg>
        </div>
        <h2>正在载入评审方案…</h2>
        <p>恢复评审交付时的视图、图层开关、口径设置与选中线路</p>
      </div>
    </div>
  );
}
