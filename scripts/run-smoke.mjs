/**
 * 冒烟测试运行器：先注入浏览器垫片（localStorage / window.storage），
 * 再动态加载 esbuild 打包后的 API 层冒烟入口并执行，
 * 保证模块初始化时就能拿到垫片。
 */

// ---- Map 版 localStorage 垫片（必须在导入业务模块前安装） ----
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
  clear: () => store.clear(),
  key: (i) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size
  },
}

// ---- window 垫片：收集 storage 监听器，供跨页签同步断言手动派发 ----
const storageHandlers = []
globalThis.__storageHandlers = storageHandlers
globalThis.window = {
  addEventListener: (type, fn) => {
    if (type === 'storage') storageHandlers.push(fn)
  },
  removeEventListener: () => {},
}

const { runSmoke } = await import('./.smoke/smoke.mjs')

runSmoke().catch((e) => {
  console.error('冒烟测试自身异常：', e)
  process.exit(1)
})
