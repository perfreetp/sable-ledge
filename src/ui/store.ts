import type { AppState, Command } from '../core/types';

type Listener = (state: AppState) => void;

/** 极简响应式 store：组件订阅后在状态变化时重渲染 */
export class Store {
  readonly state: AppState;
  private listeners = new Set<Listener>();

  constructor(initial: AppState) {
    this.state = initial;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** 浅合并补丁并通知；也支持基于当前状态返回补丁的函数 */
  patch(p: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
    const next = typeof p === 'function' ? p(this.state) : p;
    Object.assign(this.state, next);
    this.listeners.forEach((fn) => fn(this.state));
  }

  /** 静默更新（不触发订阅，用于高频统计等） */
  silentMutate(fn: (s: AppState) => void): void {
    fn(this.state);
  }
}

/** 组件 → 控制器的命令总线（CustomEvent 风格的轻量 EventTarget） */
export const commandBus = new EventTarget();

export function dispatchCommand(cmd: Command): void {
  commandBus.dispatchEvent(new CustomEvent<Command>('command', { detail: cmd }));
}

export function onCommand(handler: (cmd: Command) => void): () => void {
  const listener = (e: Event): void => {
    handler((e as CustomEvent<Command>).detail);
  };
  commandBus.addEventListener('command', listener);
  return () => commandBus.removeEventListener('command', listener);
}
