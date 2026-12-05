import { A, useLocation } from '@solidjs/router';
import type { CityData } from '../data/types';
import { openReview } from '../state/ui';
import { fmtNum } from '../data/metrics';
import { IconMap, IconRoute, IconLayers, IconCompare, IconShare } from './icons';

const NAV = [
  { path: '/', label: '全市总览', icon: IconMap, desc: '线网一张图' },
  { path: '/district', label: '片区细看', icon: IconRoute, desc: '选线看接驳' },
  { path: '/layers', label: '图层口径', icon: IconLayers, desc: '开关与设置' },
  { path: '/compare', label: '对比视图', icon: IconCompare, desc: '双片区比选' },
];

export default function Header(props: { data: CityData | null }) {
  const loc = useLocation();
  const isActive = (p: string) => (p === '/' ? loc.pathname === '/' || loc.pathname === '/apply' : loc.pathname.startsWith(p));
  return (
    <header class="app-header">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="26" height="26">
            <circle cx="16" cy="16" r="15" fill="rgba(255,255,255,0.12)" />
            <path d="M7 21c4-1 5-9 9-9s5 6 9 5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" />
            <circle cx="7" cy="21" r="2.4" fill="#7dd3fc" />
            <circle cx="16" cy="12" r="2.6" fill="#fbbf24" />
            <circle cx="25" cy="17" r="2.4" fill="#f87171" />
          </svg>
        </span>
        <div class="brand-text">
          <h1>云州市公交地铁线网一张图</h1>
          <p>SolidJS × MapLibre GL JS · 层级抽稀标注 · 评审方案比选</p>
        </div>
      </div>

      <nav class="main-nav" aria-label="主导航">
        {NAV.map((n) => (
          <A href={n.path} class={`nav-item ${isActive(n.path) ? 'active' : ''}`} end={n.path === '/'}>
            <span class="nav-icon"><n.icon /></span>
            <span class="nav-label">
              <b>{n.label}</b>
              <small>{n.desc}</small>
            </span>
          </A>
        ))}
      </nav>

      <div class="header-right">
        {props.data && (
          <div class="header-stats" title="当前数据集规模">
            <span><b>{fmtNum(props.data.meta.counts.stations)}</b>站点</span>
            <span class="dot" />
            <span><b>{props.data.meta.counts.routes}</b>线路</span>
          </div>
        )}
        <button type="button" class="btn btn-primary review-btn" onClick={openReview}>
          <IconShare />
          <span>评审交付</span>
        </button>
      </div>
    </header>
  );
}
