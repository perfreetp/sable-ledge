import { defineStore } from 'pinia'

const THEME_KEY = 'eg_theme'
const SKIN_KEY = 'eg_skin'

// 与 tokens.css 中各组合的 --bg-app 底色保持一致，用于首屏/内联防闪白
export const BG_COLORS = {
  'light-nebula': '#f3f4fb',
  'dark-nebula': '#0d0f1e',
  'light-ember': '#faf4f1',
  'dark-ember': '#1a0f0c',
}
export function bgFor(mode, skin) {
  return BG_COLORS[`${mode}-${skin}`] || BG_COLORS['dark-nebula']
}

function readInitialMode() {
  const attr = document.documentElement.getAttribute('data-theme')
  if (attr === 'light' || attr === 'dark') return attr
  try {
    const v = localStorage.getItem(THEME_KEY)
    if (v === 'light' || v === 'dark') return v
  } catch {}
  return 'dark'
}
function readInitialSkin() {
  const attr = document.documentElement.getAttribute('data-skin')
  if (attr === 'nebula' || attr === 'ember') return attr
  try {
    const v = localStorage.getItem(SKIN_KEY)
    if (v === 'ember' || v === 'nebula') return v
  } catch {}
  return 'nebula'
}

/**
 * 主题 store：只切换 <html> 上的 data-theme / data-skin 属性与 CSS 变量，
 * 不做任何路由跳转、不重载页面、不改变布局尺寸，因此：
 *  - 不会闪白（index.html 内联引导脚本已提前设置底色）
 *  - 滚动位置不会跳动（无重排、无滚动重置）
 */
export const useThemeStore = defineStore('theme', {
  state: () => ({
    mode: readInitialMode(), // light | dark
    skin: readInitialSkin(), // nebula | ember
  }),
  getters: {
    isDark: (s) => s.mode === 'dark',
    isNebula: (s) => s.skin === 'nebula',
  },
  actions: {
    apply() {
      const root = document.documentElement
      root.setAttribute('data-theme', this.mode)
      root.setAttribute('data-skin', this.skin)
      // 同步内联底色，双保险防止任何时刻的白屏
      const bg = bgFor(this.mode, this.skin)
      root.style.backgroundColor = bg
      try {
        localStorage.setItem(THEME_KEY, this.mode)
        localStorage.setItem(SKIN_KEY, this.skin)
      } catch {}
      const meta = document.querySelector('meta[name="theme-color"]')
      if (meta) meta.setAttribute('content', bg)
    },
    setMode(mode) {
      if (mode !== 'light' && mode !== 'dark') return
      this.mode = mode
      this.apply()
    },
    toggleMode() {
      this.setMode(this.mode === 'dark' ? 'light' : 'dark')
    },
    setSkin(skin) {
      if (skin !== 'nebula' && skin !== 'ember') return
      this.skin = skin
      this.apply()
    },
  },
})
