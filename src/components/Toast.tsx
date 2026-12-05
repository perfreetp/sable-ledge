// 全局轻提示：本地信号持有当前消息，keyed Show 内访问 kind 永不为 null；
// 每条新消息重建定时器，自动清除时带 id 校验，避免旧定时器清掉新提示。

import { createEffect, createSignal, onCleanup, Show } from 'solid-js';
import { ui, setUi, type ToastMsg } from '../store';

export default function Toast() {
  const [current, setCurrent] = createSignal<ToastMsg | null>(null);

  createEffect(() => {
    const t = ui.toast;
    if (!t) {
      setCurrent(null);
      return;
    }
    setCurrent(t);
    const timer = setTimeout(() => {
      if (ui.toast && ui.toast.id === t.id) setUi('toast', null);
    }, 4200);
    onCleanup(() => clearTimeout(timer));
  });

  return (
    <div class="toast-wrap" aria-live="polite">
      <Show when={current()} keyed>
        {(t) => (
          <div class={`toast toast-${t.kind}`} key={t.id} role="status">
            <span class="toast-ico">{t.kind === 'ok' ? '✓' : t.kind === 'warn' ? '!' : 'ℹ'}</span>
            <span>{t.text}</span>
          </div>
        )}
      </Show>
    </div>
  );
}
