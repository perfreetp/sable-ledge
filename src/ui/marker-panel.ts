/**
 * <cc-marker-panel> —— 导出前的关键叙事节点管理：
 * 在当前帧打标记并配一句简短说明；支持定位、行内编辑、删除。
 */
import type { KeyMarker } from '../core/types';
import { dispatchCommand } from './store';
import { appStore } from './app-store';

export class MarkerPanel extends HTMLElement {
  private unsub: (() => void) | null = null;
  private listEl: HTMLElement | null = null;
  private noteInput: HTMLInputElement | null = null;
  private lastSig = '';

  connectedCallback(): void {
    this.innerHTML = `
      <section class="card">
        <div class="card-head"><span class="bar" style="background:linear-gradient(180deg,#a78bfa,#6d28d9)"></span><h2>关键节点 · 配文</h2><span class="tag">STORYBOARD</span></div>
        <div class="card-body">
          <div class="marker-add">
            <input class="marker-note-input" type="text" maxlength="80" placeholder="为当前帧添加一句说明（汇报 / 科普字幕）" />
            <button class="btn btn-primary" data-act="add">＋ 标记当前帧</button>
          </div>
          <div class="marker-list" data-list></div>
          <p class="card-note">节点会显示在时间轴上，并随「导出汇报 HTML」在对应帧截取三维画面、生成图文报告；「录制短片」时节点配文会作为字幕合成进视频。</p>
        </div>
      </section>
    `;
    this.listEl = this.querySelector('[data-list]')!;
    this.noteInput = this.querySelector('.marker-add input') as HTMLInputElement;
    this.querySelector('[data-act="add"]')!.addEventListener('click', () => this.addMarker());
    this.noteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.addMarker();
    });
    this.unsub = appStore.subscribe(() => this.sync());
    this.sync();
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private addMarker(): void {
    const note = this.noteInput!.value.trim();
    dispatchCommand({ type: 'marker-add', note });
    this.noteInput!.value = '';
  }

  private signature(markers: KeyMarker[]): string {
    return markers.map((m) => `${m.id}:${m.frame}:${m.note}`).join('|');
  }

  private sync(): void {
    const s = appStore.state;
    const sig = this.signature(s.markers);
    if (sig === this.lastSig) return; // 统计等无关更新不重建列表，保护行内编辑
    this.lastSig = sig;
    if (!this.listEl) return;

    const sorted = [...s.markers].sort((a, b) => a.frame - b.frame);
    if (sorted.length === 0) {
      this.listEl.innerHTML = `<div class="empty-hint">还没有关键节点<br/>播放到关键画面后，在上方输入说明并标记</div>`;
      return;
    }
    this.listEl.innerHTML = sorted
      .map(
        (m) => `
        <div class="marker-item" data-id="${m.id}">
          <button class="marker-frame" data-act="seek" title="跳到第 ${m.frame} 帧">${m.frame}</button>
          <div class="marker-body">
            <textarea class="marker-note-input" rows="2" maxlength="120" data-note>${m.note.replace(/</g, '&lt;')}</textarea>
          </div>
          <button class="marker-del" data-act="delete" title="删除节点">✕</button>
        </div>`,
      )
      .join('');

    this.listEl.querySelectorAll<HTMLTextAreaElement>('textarea[data-note]').forEach((ta) => {
      ta.addEventListener('change', () => {
        const id = (ta.closest('.marker-item') as HTMLElement).dataset.id!;
        const note = ta.value.trim();
        if (note) dispatchCommand({ type: 'marker-edit', id, note });
      });
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          ta.blur();
        }
      });
    });
    this.listEl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = (btn.closest('.marker-item') as HTMLElement).dataset.id!;
        if (btn.dataset.act === 'seek') dispatchCommand({ type: 'marker-seek', id });
        if (btn.dataset.act === 'delete') dispatchCommand({ type: 'marker-delete', id });
      });
    });
  }
}

customElements.define('cc-marker-panel', MarkerPanel);
