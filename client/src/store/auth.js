import { create } from 'zustand';
import { get as httpGet } from '../lib/http.js';

/** 身份与角色:角色决定可见页面与数据范围(后端同样强制隔离) */
export const useAuthStore = create((set, get) => ({
  user: null,
  users: [],
  loading: false,
  initDone: false,

  async loadUsers() {
    const users = await httpGet('/api/users');
    set({ users });
    return users;
  },

  async login(userId) {
    if (!get().users.length) await get().loadUsers();
    const user = get().users.find((u) => u.id === userId);
    if (!user) throw new Error('用户不存在');
    localStorage.setItem('afu-user-id', userId);
    set({ user });
    return user;
  },

  logout() {
    localStorage.removeItem('afu-user-id');
    set({ user: null });
  },

  /** 启动时恢复会话 */
  async restore() {
    set({ loading: true });
    try {
      const users = await get().loadUsers();
      const savedId = localStorage.getItem('afu-user-id');
      const user = users.find((u) => u.id === savedId) || null;
      set({ user, initDone: true });
    } finally {
      set({ loading: false });
    }
  },
}));

export const ROLE_LABEL = { nurse: '麻醉随访护士', doctor: '麻醉医生', qc: '质控人员' };
export const ROLE_HOME = { nurse: '/workbench', doctor: '/doctor', qc: '/qc' };
