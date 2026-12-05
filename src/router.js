import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  { path: '/', redirect: '/ledger' },
  {
    path: '/ledger',
    name: 'ledger',
    component: () => import('@/views/LedgerView.vue'),
    meta: { title: '地块台账', icon: 'Files' }
  },
  {
    path: '/entry',
    name: 'entry',
    component: () => import('@/views/EntryView.vue'),
    meta: { title: '核对录入', icon: 'EditPen' }
  },
  {
    path: '/batch',
    name: 'batch',
    component: () => import('@/views/BatchView.vue'),
    meta: { title: '批量修订', icon: 'Operation' }
  },
  {
    path: '/submissions',
    name: 'submissions',
    component: () => import('@/views/SubmissionsView.vue'),
    meta: { title: '提交记录', icon: 'DocumentChecked' }
  }
]

export default createRouter({
  history: createWebHashHistory(),
  routes
})
