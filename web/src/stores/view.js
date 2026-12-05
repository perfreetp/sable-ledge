import { defineStore } from 'pinia'

/**
 * 跨页面 / 跨路由保留的视图状态：
 * - 报名中心筛选条件（赛季、状态、分组、关键词、只看缺口）
 * - 赛季主页选中的赛季
 * - 从个人中心跳转报名页时请求打开的编辑抽屉
 * 路由切换不会重建 Pinia，配合 <keep-alive> 与路由滚动缓存，返回时筛选与位置都还原。
 */
export const useViewStore = defineStore('view', {
  state: () => ({
    homeSeasonId: 's7_autumn',
    regFilter: {
      seasonId: 's7_autumn',
      status: '',
      group: '',
      keyword: '',
      gapOnly: false,
    },
    adminTab: 'season',
    // 队员待确认参战数量（导航角标）
    pendingConfirmCount: 0,
    // 跨页打开报名抽屉的请求：{ id: registrationId, nonce }
    drawerRequest: null,
  }),
  actions: {
    setRegFilter(patch) {
      this.regFilter = { ...this.regFilter, ...patch }
    },
    resetRegFilter() {
      this.regFilter = { seasonId: this.regFilter.seasonId || 's7_autumn', status: '', group: '', keyword: '', gapOnly: false }
    },
    requestOpenDrawer(registrationId) {
      this.drawerRequest = { id: registrationId, nonce: Date.now() }
    },
    consumeDrawerRequest() {
      const req = this.drawerRequest
      this.drawerRequest = null
      return req
    },
  },
})
