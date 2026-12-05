import { defineStore } from 'pinia'
import { api } from '../api'
import { IDENTITY_STORAGE_KEY, DEFAULT_IDENTITY_ID } from '../api/http'

/**
 * 当前模拟身份（三类角色 + 多个账号）。
 * 每次请求由 Axios 拦截器把 currentId 写入 X-User-Id；
 * 切换身份后各页面 watch currentId 重新拉取数据，权限边界由服务端强制执行。
 */
export const useIdentityStore = defineStore('identity', {
  state: () => ({
    users: [],
    currentId: (() => {
      try { return localStorage.getItem(IDENTITY_STORAGE_KEY) || DEFAULT_IDENTITY_ID } catch { return DEFAULT_IDENTITY_ID }
    })(),
    loaded: false,
  }),
  getters: {
    current(state) {
      return state.users.find((u) => u.id === state.currentId) || null
    },
    role() {
      return this.current?.role || null
    },
    isOperator() { return this.role === 'operator' },
    isCaptain() { return this.role === 'captain' },
    isMember() { return this.role === 'member' },
    // 队长能否管理某条报名（与服务端规则一致，仅用于 UI 显隐；真正鉴权在服务端）
    canManageRegistration() {
      return (reg) => {
        if (this.isOperator) return true
        if (this.isCaptain && reg) {
          return reg.captainId === this.currentId || reg.teamId === this.current?.team?.id
        }
        return false
      }
    },
  },
  actions: {
    async fetchUsers(force = false) {
      if (this.loaded && !force) return this.users
      this.users = await api.users()
      this.loaded = true
      // 若存储的 id 已不存在，回退默认
      if (!this.users.some((u) => u.id === this.currentId)) {
        this.setIdentity(DEFAULT_IDENTITY_ID)
      }
      return this.users
    },
    setIdentity(id) {
      if (id) {
        this.currentId = id
        try { localStorage.setItem(IDENTITY_STORAGE_KEY, id) } catch {}
      }
    },
    switchToRole(role) {
      const u = this.users.find((x) => x.role === role)
      if (u) this.setIdentity(u.id)
    },
  },
})
