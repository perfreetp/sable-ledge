import { DocumentState } from './document.svelte';
import { ViewState } from './view.svelte';

/** 应用级单例状态，面板与画布共享，避免层层 props 透传 */
export const docState = new DocumentState();
export const viewState = new ViewState();
