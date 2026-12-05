/** 骨架屏占位集合:列表行、卡片、标题、详情区块 */
export function SkLine({ width = '100%', height = 14 }) {
  return <span className="skeleton sk-line" style={{ width, height, display: 'block' }} />;
}

export function SkCard() {
  return <div className="skeleton sk-card" />;
}

export function SkRows({ rows = 6 }) {
  return (
    <div className="card" style={{ padding: 0 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div className="skel-row" key={i}>
          <span className="skeleton" style={{ width: 42, height: 42, borderRadius: '50%' }} />
          <div style={{ flex: 1 }}>
            <SkLine width={`${55 + (i % 3) * 12}%`} />
            <SkLine width={`${30 + (i % 4) * 10}%`} height={12} />
          </div>
          <span className="skeleton" style={{ width: 64, height: 22, borderRadius: 999 }} />
        </div>
      ))}
    </div>
  );
}

export function SkTable({ rows = 8, cols = 5 }) {
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} style={{ display: 'flex', gap: 14, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
          {Array.from({ length: cols }).map((__, c) => (
            <span key={c} className="skeleton" style={{ flex: 1, height: 14, width: `${60 + ((r + c) % 4) * 8}%` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SkDetail() {
  return (
    <div className="page-fade">
      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        {Array.from({ length: 4 }).map((_, i) => <SkCard key={i} />)}
      </div>
      <div className="card">
        <span className="skeleton sk-title" />
        <div className="skeleton" style={{ height: 260, borderRadius: 10 }} />
      </div>
      <div className="card">
        <span className="skeleton sk-title" />
        <div className="grid grid-3">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton skel-photo" />)}
        </div>
      </div>
    </div>
  );
}
