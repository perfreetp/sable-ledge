import { create } from 'zustand';

const MODE_KEY = 'afu-opt-mode'; // on = 优化开启(按需);off = 优化关闭(全量)

/** 全局应用状态:优化模式、断网、跨页面刷新信号、Toast */
export const useAppStore = create((set, get) => ({
  mode: localStorage.getItem(MODE_KEY) === 'off' ? 'off' : 'on',
  simOffline: false,
  online: navigator.onLine,
  // 数据版本号:护士提交后 +1,工作台与质控页订阅后自动重新拉取
  dataVersion: 0,
  toast: null,

  setMode(mode) {
    localStorage.setItem(MODE_KEY, mode);
    set({ mode });
    // 整页刷新:让 bundle 加载方式与性能采集都真实重新发生
    window.location.reload();
  },

  setSimOffline(v) {
    set({ simOffline: v, online: v ? false : navigator.onLine });
  },

  setOnline(v) { set({ online: v }); },

  bumpData() { set((s) => ({ dataVersion: s.dataVersion + 1 })); },

  showToast(message, ms = 2600) {
    set({ toast: { message, id: Date.now() } });
    setTimeout(() => {
      if (get().toast) set({ toast: null });
    }, ms);
  },
}));
