import { computed, ref } from 'vue'

/**
 * 三档断点（与 base.css 媒体查询一致）：
 *  desktop ≥1024px  完整侧边导航（左右两栏）
 *  tablet  768–1023px 图标栏
 *  mobile  <768px   顶部栏 + 底部标签栏 / 卡片化
 * 模块级单例，所有组件共享同一组响应式状态与监听器。
 */
const DESKTOP_MQ = '(min-width: 1024px)'
const TABLET_MQ = '(min-width: 768px) and (max-width: 1023.98px)'
const MOBILE_MQ = '(max-width: 767.98px)'

const isDesktop = ref(typeof window !== 'undefined' ? window.matchMedia(DESKTOP_MQ).matches : true)
const isTablet = ref(typeof window !== 'undefined' ? window.matchMedia(TABLET_MQ).matches : false)
const isMobile = ref(typeof window !== 'undefined' ? window.matchMedia(MOBILE_MQ).matches : false)

let listenersBound = false
function bind() {
  if (listenersBound || typeof window === 'undefined') return
  listenersBound = true
  const update = () => {
    isDesktop.value = window.matchMedia(DESKTOP_MQ).matches
    isTablet.value = window.matchMedia(TABLET_MQ).matches
    isMobile.value = window.matchMedia(MOBILE_MQ).matches
  }
  const mqs = [DESKTOP_MQ, TABLET_MQ, MOBILE_MQ].map((q) => window.matchMedia(q))
  mqs.forEach((mq) => {
    if (mq.addEventListener) mq.addEventListener('change', update)
    else if (mq.addListener) mq.addListener(update)
  })
  window.addEventListener('resize', update, { passive: true })
}
bind()

export function useBreakpoint() {
  return {
    isDesktop,
    isTablet,
    isMobile,
    isRail: computed(() => isDesktop.value || isTablet.value),
    isNarrow: computed(() => !isDesktop.value),
  }
}
