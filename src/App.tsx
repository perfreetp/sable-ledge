import { createSignal, onMount, Show } from 'solid-js';
import { HashRouter, Route, Navigate, type RouteSectionProps } from '@solidjs/router';
import type { CityData } from './data/types';
import { generateCity } from './data/city';
import { CityDataContext } from './data/context';
import { runtime } from './runtime';
import Header from './components/Header';
import LoadingScreen from './components/LoadingScreen';
import Toast from './components/Toast';
import ReviewDialog from './components/ReviewDialog';
import RouteSync from './components/RouteSync';
import OverviewPage from './pages/OverviewPage';
import DistrictPage from './pages/DistrictPage';
import LayersPage from './pages/LayersPage';
import ComparePage from './pages/ComparePage';
import ApplyRoute from './pages/ApplyRoute';

function Shell(props: { route: RouteSectionProps; data: CityData }) {
  return (
    <CityDataContext.Provider value={props.data}>
      <RouteSync />
      <div class="app-shell">
        <Header data={props.data} />
        <main class="app-main">{props.route.children}</main>
        <ReviewDialog data={props.data} />
        <Toast />
      </div>
    </CityDataContext.Provider>
  );
}

function RouterShell(props: { data: CityData }) {
  return (
    <HashRouter root={(route: RouteSectionProps) => <Shell route={route} data={props.data} />}>
      <Route path="/" component={OverviewPage} />
      <Route path="/district" component={DistrictPage} />
      <Route path="/layers" component={LayersPage} />
      <Route path="/compare" component={ComparePage} />
      <Route path="/apply" component={ApplyRoute} />
      <Route path="*" component={() => <Navigate href="/" />} />
    </HashRouter>
  );
}

export default function App() {
  const [data, setData] = createSignal<CityData | null>(null);

  onMount(() => {
    // 先让加载屏绘制一帧，再执行确定性数据生成
    window.setTimeout(() => {
      const t0 = performance.now();
      const d = generateCity();
      runtime.genMs = Math.round(performance.now() - t0);
      runtime.data = d;
      setData(d);
    }, 60);
  });

  return (
    <Show when={data()} fallback={<LoadingScreen />}>
      <RouterShell data={data() as CityData} />
    </Show>
  );
}
