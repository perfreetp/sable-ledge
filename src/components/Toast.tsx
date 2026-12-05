import { Show } from 'solid-js';
import { toastMsg } from '../state/ui';

export default function Toast() {
  const msg = toastMsg();
  return (
    <div class="toast-host" aria-live="polite">
      <Show when={msg} keyed>
        {(m) => (
          <div class="toast">
            <span class="toast-dot" />
            {m.text}
          </div>
        )}
      </Show>
    </div>
  );
}
