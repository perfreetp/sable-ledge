import { createSignal } from 'solid-js';

/** 全局 UI 瞬时状态（不持久化） */
export const [reviewOpen, setReviewOpen] = createSignal(false);
export const [toastMsg, setToastMsg] = createSignal<{ id: number; text: string } | null>(null);

let toastSeq = 0;
export function showToast(text: string, ms = 2600) {
  const id = ++toastSeq;
  setToastMsg({ id, text });
  setTimeout(() => {
    if (toastMsg()?.id === id) setToastMsg(null);
  }, ms);
}

export function openReview() {
  setReviewOpen(true);
}
export function closeReview() {
  setReviewOpen(false);
}
