// 适宜性色带断点编辑器：拖拽三个断点即时改变等级阈值，图面经 store effect 即时重算

import { createSignal, For } from 'solid-js';
import { ui, setBreaks } from '../store';
import { GRADE_META, MIN_BREAK_GAP, normalizeBreaks, DEFAULT_BREAKS, STORY_BREAKS, type Breaks } from '../core/suitability';
import { controller } from '../map/controller';

const TICKS = [0, 25, 50, 75, 100];

export default function RampEditor() {
  const [trackEl, setTrackEl] = createSignal<HTMLDivElement | null>(null);
  const [dragging, setDragging] = createSignal<number | null>(null);

  const segmentWidths = () => {
    const b = ui.breaks;
    return [b[0], b[1] - b[0], b[2] - b[1], 100 - b[2]];
  };

  const valueFromEvent = (clientX: number): number => {
    const el = trackEl();
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.round(((clientX - rect.left) / rect.width) * 100);
  };

  const applyDrag = (idx: number, clientX: number) => {
    controller.cancelBreakTween();
    const v = valueFromEvent(clientX);
    const cur = ui.breaks;
    const next: Breaks = [...cur] as Breaks;
    if (idx === 0) next[0] = Math.max(0, Math.min(v, cur[1] - MIN_BREAK_GAP));
    else if (idx === 1) next[1] = Math.max(cur[0] + MIN_BREAK_GAP, Math.min(v, cur[2] - MIN_BREAK_GAP));
    else next[2] = Math.max(cur[1] + MIN_BREAK_GAP, Math.min(v, 100));
    setBreaks(next);
  };

  const startDrag = (idx: number, e: PointerEvent) => {
    e.preventDefault();
    controller.cancelBreakTween();
    setDragging(idx);
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => applyDrag(idx, ev.clientX);
    const up = (ev: PointerEvent) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      setDragging(null);
      try {
        handle.releasePointerCapture(ev.pointerId);
      } catch {
        /* noop */
      }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };

  const nudge = (idx: number, delta: number) => {
    controller.cancelBreakTween();
    const cur = ui.breaks;
    const next = normalizeBreaks(cur.map((v, k) => (k === idx ? v + delta : v)));
    setBreaks(next);
  };

  const onNumber = (idx: number, raw: string) => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    const cur = ui.breaks;
    const next: Breaks = [...cur] as Breaks;
    next[idx] = v;
    setBreaks(normalizeBreaks(next));
  };

  const handlePos = (idx: number) => `${ui.breaks[idx]}%`;

  return (
    <div class="ramp-editor">
      <div class="ramp-track" ref={setTrackEl}>
        <div class="ramp-bands">
          <For each={GRADE_META}>
            {(g, i) => <div class="ramp-band" style={{ width: `${segmentWidths()[i()]}%`, background: g.color }} title={g.name} />}
          </For>
        </div>
        <div class="ramp-ticks">
          <For each={TICKS}>{(t) => <span style={{ left: `${t}%` }}>{t}</span>}</For>
        </div>
        <For each={[0, 1, 2]}>
          {(idx) => (
            <button
              type="button"
              class={`ramp-handle ${dragging() === idx ? 'dragging' : ''}`}
              style={{ left: handlePos(idx) }}
              aria-label={`调整${GRADE_META[idx].name}与${GRADE_META[idx + 1].name}分界断点`}
              onPointerDown={(e) => startDrag(idx, e)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  nudge(idx, e.shiftKey ? -5 : -1);
                } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  nudge(idx, e.shiftKey ? 5 : 1);
                }
              }}
            >
              <span class="ramp-handle-grip" />
              <span class="ramp-handle-val">{ui.breaks[idx]}</span>
            </button>
          )}
        </For>
      </div>

      <div class="ramp-grade-labels">
        <For each={GRADE_META}>
          {(g, i) => (
            <div class="ramp-grade-label" style={{ color: g.color }}>
              <span class="rg-dot" style={{ background: g.color }} />
              <span class="rg-name">{g.name}</span>
              <span class="rg-range">
                {i() === 0 && `<${ui.breaks[0]}`}
                {i() === 1 && `${ui.breaks[0]}–${ui.breaks[1]}`}
                {i() === 2 && `${ui.breaks[1]}–${ui.breaks[2]}`}
                {i() === 3 && `≥${ui.breaks[2]}`}
              </span>
            </div>
          )}
        </For>
      </div>

      <div class="ramp-numbers">
        <For each={[0, 1, 2]}>
          {(idx) => (
            <label class="ramp-num">
              <span class="rn-tag" style={{ background: GRADE_META[idx].color }}>
                {GRADE_META[idx].name.slice(0, 2)}
              </span>
              <input
                type="number"
                min={0}
                max={100}
                value={ui.breaks[idx]}
                onInput={(e) => onNumber(idx, (e.target as HTMLInputElement).value)}
              />
            </label>
          )}
        </For>
      </div>

      <div class="ramp-presets">
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          onClick={() => {
            void controller.animateBreaks([...DEFAULT_BREAKS] as Breaks, 420);
          }}
        >
          重置默认阈值
        </button>
        <button
          type="button"
          class="btn btn-warn btn-sm"
          onClick={() => {
            void controller.animateBreaks([...STORY_BREAKS] as Breaks, 650);
          }}
        >
          案例：收紧不适宜线
        </button>
      </div>
      <p class="ramp-hint">拖动色带上的断点（或用方向键微调），图面分级着色与斑块红框即时重算。</p>
    </div>
  );
}
