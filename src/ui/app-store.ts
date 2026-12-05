import { createInitialState } from '../core/defaults';
import { Store } from './store';

/** 应用唯一状态树（组件与控制器共享） */
export const appStore = new Store(createInitialState());
