import { render } from 'solid-js/web';
import 'maplibre-gl/dist/maplibre-gl.css';
import './app.css';
import App from './App';
import { getMapApi } from './map/registry';
import { state, actions } from './state/store';
import { runtime } from './runtime';

render(() => <App />, document.getElementById('root')!);

// 冒烟测试 / 控制台调试钩子
declare global {
  interface Window { __atlas?: unknown }
}
window.__atlas = { getMapApi, state, actions, runtime };
