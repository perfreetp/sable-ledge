import { defineStore } from 'pinia'
import { api } from '../api'

/**
 * 赛季共享数据：赛季主页、报名中心、运营台共用同一份赛季列表与当前选中赛季，
 * 保证跨页面跳转时赛季选择保持一致。
 */
export const useSeasonStore = defineStore('season', {
  state: () => ({
    seasons: [],
    loaded: false,
    loading: false,
    currentId: 's7_autumn',
  }),
  getters: {
    current(state) {
      return state.seasons.find((s) => s.id === state.currentId) || null
    },
    openSeason(state) {
      return state.seasons.find((s) => s.status === 'open') || state.seasons[0] || null
    },
  },
  actions: {
    async fetchSeasons(force = false) {
      if (this.loaded && !force) return this.seasons
      this.loading = true
      try {
        this.seasons = await api.seasons()
        this.loaded = true
        if (!this.seasons.some((s) => s.id === this.currentId)) {
          this.currentId = this.openSeason?.id || this.seasons[0]?.id || ''
        }
        return this.seasons
      } finally {
        this.loading = false
      }
    },
    setCurrent(id) {
      if (id) this.currentId = id
    },
  },
})
