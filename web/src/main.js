import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'

import 'element-plus/dist/index.css'
import './styles/tokens.css'
import './styles/base.css'

import App from './App.vue'
import router from './router'
import { useThemeStore } from './stores/theme'
import { useIdentityStore } from './stores/identity'

const app = createApp(App)
const pinia = createPinia()

// 全局注册 Element Plus 图标
for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component)
}

app.use(pinia)
app.use(router)
app.use(ElementPlus, { locale: zhCn })

// 应用主题（引导脚本已设置属性，这里把 store 与 DOM/持久化对齐一次）
const themeStore = useThemeStore(pinia)
themeStore.apply()

// 预载身份列表（不阻塞挂载）
const identityStore = useIdentityStore(pinia)
identityStore.fetchUsers().catch(() => {})

app.mount('#app')
