import type { JSX, ParentProps } from 'solid-js';

/** 开关行 */
export function Toggle(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  accent?: string;
  icon?: JSX.Element;
}) {
  return (
    <button
      type="button"
      class="toggle-row"
      role="switch"
      aria-checked={props.checked}
      onClick={() => props.onChange(!props.checked)}
    >
      <span class="toggle-label">
        {props.icon && <span class="toggle-icon" style={props.accent ? { color: props.accent } : undefined}>{props.icon}</span>}
        <span class="toggle-text">
          <span class="toggle-name">{props.label}</span>
          {props.hint && <span class="toggle-hint">{props.hint}</span>}
        </span>
      </span>
      <span class={`switch ${props.checked ? 'on' : ''}`}><span class="switch-knob" /></span>
    </button>
  );
}

/** 分段按钮组 */
export function Segmented<T extends string | number>(props: {
  options: { value: T; label: string; title?: string }[];
  value: T;
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div class={`segmented ${props.size === 'sm' ? 'sm' : ''}`} role="group">
      {props.options.map((o) => (
        <button
          type="button"
          class={`seg-btn ${props.value === o.value ? 'active' : ''}`}
          title={o.title}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 卡片面板（悬浮在地图上的那种） */
export function Panel(props: ParentProps<{ title?: string; subtitle?: string; class?: string; bodyClass?: string; actions?: JSX.Element }>) {
  return (
    <section class={`panel ${props.class ?? ''}`}>
      {props.title && (
        <header class="panel-head">
          <div class="panel-titles">
            <h2>{props.title}</h2>
            {props.subtitle && <p>{props.subtitle}</p>}
          </div>
          {props.actions}
        </header>
      )}
      <div class={`panel-body ${props.bodyClass ?? ''}`}>{props.children}</div>
    </section>
  );
}

/** 原生 select 的样式包装 */
export function Select(props: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label?: string;
  class?: string;
}) {
  return (
    <label class={`select-wrap ${props.class ?? ''}`}>
      {props.label && <span class="select-label">{props.label}</span>}
      <select value={props.value} onChange={(e) => props.onChange(e.currentTarget.value)}>
        {props.options.map((o) => <option value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** 迷你条形对比条 */
export function Bar(props: { value: number; max: number; color?: string; label?: string; display?: string }) {
  const pct = Math.max(2, Math.min(100, (props.value / (props.max || 1)) * 100));
  return (
    <div class="bar-row">
      {props.label && <span class="bar-label">{props.label}</span>}
      <span class="bar-track"><span class="bar-fill" style={{ width: `${pct}%`, background: props.color ?? '#1d4ed8' }} /></span>
      {props.display && <span class="bar-value">{props.display}</span>}
    </div>
  );
}
