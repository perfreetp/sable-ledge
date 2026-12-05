import { createSignal, createMemo, For } from 'solid-js';
import type { CityData, TransitRoute } from '../data/types';
import { state, actions } from '../state/store';
import { IconSearch } from './icons';

type Filter = 'all' | 1 | 2 | 3 | 'metro';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 1, label: '骨干' },
  { key: 2, label: '干线' },
  { key: 3, label: '支线' },
  { key: 'metro', label: '地铁' },
];

export default function LineList(props: { data: CityData; limit?: number; showSearch?: boolean }) {
  const [kw, setKw] = createSignal('');
  const [filter, setFilter] = createSignal<Filter>('all');

  const list = createMemo(() => {
    const k = kw().trim().toLowerCase();
    const f = filter();
    let arr = props.data.routes;
    if (f === 'metro') arr = arr.filter((r) => r.kind === 'metro');
    else if (f !== 'all') arr = arr.filter((r) => r.kind === 'bus' && r.tier === f);
    if (k) {
      arr = arr.filter((r) => r.name.toLowerCase().includes(k) || r.code.toLowerCase().includes(k));
    }
    // 地铁优先，其次层级、编号
    const rank = (r: TransitRoute) => (r.kind === 'metro' ? 0 : r.tier);
    return [...arr].sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      return a.code.localeCompare(b.code, 'zh-CN', { numeric: true });
    });
  });

  const visible = createMemo(() => (props.limit ? list().slice(0, props.limit) : list()));

  return (
    <div class="line-list">
      {props.showSearch !== false && (
        <label class="search-box">
          <IconSearch />
          <input
            type="search"
            placeholder="搜索线路名 / 编号，如 101、M1、快3"
            value={kw()}
            onInput={(e) => setKw(e.currentTarget.value)}
          />
          {kw() && <button class="search-clear" onClick={() => setKw('')} aria-label="清除">×</button>}
        </label>
      )}
      <div class="filter-chips">
        <For each={FILTERS}>
          {(f) => (
            <button
              type="button"
              class={`chip-btn ${filter() === f.key ? 'active' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          )}
        </For>
      </div>
      <div class="line-list-count">共 {list().length} 条线路{props.limit && list().length > props.limit ? `，显示前 ${props.limit} 条` : ''}</div>
      <ul class="line-items">
        <For each={visible()}>
          {(r) => (
            <li>
              <button
                type="button"
                class={`line-item ${state.selection.lineId === r.id ? 'active' : ''}`}
                onClick={() => actions.selectLine(state.selection.lineId === r.id ? null : r.id)}
                title={`${r.name} · ${r.stationIds.length} 站 · ${(r.lengthM / 1000).toFixed(1)} km`}
              >
                <span class="line-swatch" style={{ background: r.color }} />
                <span class="line-info">
                  <span class="line-name">{r.name}{r.planned && <em class="plan-tag">规划</em>}</span>
                  <span class="line-meta">
                    {r.kind === 'metro' ? '地铁' : r.tier === 1 ? '骨干公交' : r.tier === 2 ? '干线公交' : '支线公交'}
                    {' · '}{r.stationIds.length} 站 · {(r.lengthM / 1000).toFixed(1)}km
                  </span>
                </span>
                {state.selection.lineId === r.id && <span class="line-check">●</span>}
              </button>
            </li>
          )}
        </For>
        {visible().length === 0 && <li class="line-empty">没有匹配的线路</li>}
      </ul>
    </div>
  );
}
