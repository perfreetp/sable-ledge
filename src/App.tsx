import TopBar from './components/TopBar';
import LeftPanel from './components/LeftPanel';
import MapCanvas from './components/MapCanvas';
import RightPanel from './components/RightPanel';
import StatusBar from './components/StatusBar';
import Toast from './components/Toast';

export default function App() {
  return (
    <div class="app">
      <TopBar />
      <div class="workspace">
        <LeftPanel />
        <MapCanvas />
        <RightPanel />
      </div>
      <StatusBar />
      <Toast />
    </div>
  );
}
