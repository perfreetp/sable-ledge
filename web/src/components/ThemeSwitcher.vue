<template>
  <el-popover :width="284" placement="top-start" trigger="click" :show-arrow="false" popper-class="theme-popover">
    <template #reference>
      <button
        type="button"
        class="theme-trigger"
        :class="{ 'is-compact': compact }"
        :title="`外观主题：${theme.isDark ? '暗色' : '亮色'} · ${skinLabel}`"
      >
        <span class="theme-icon-wrap">
          <el-icon><Brush /></el-icon>
        </span>
        <span class="theme-text" v-if="!compact">
          <span class="tt-label">外观主题</span>
          <span class="tt-value">
            <el-icon class="tt-mode-icon"><component :is="theme.isDark ? 'Moon' : 'Sunny'" /></el-icon>
            {{ theme.isDark ? '暗色' : '亮色' }} · {{ skinLabel }}
          </span>
        </span>
      </button>
    </template>

    <div class="theme-panel">
      <div class="theme-panel-title">显示模式（切换不刷新、不跳滚动）</div>
      <div class="mode-seg">
        <button type="button" :class="{ 'is-active': !theme.isDark }" @click="theme.setMode('light')">
          <el-icon><Sunny /></el-icon> 亮色
        </button>
        <button type="button" :class="{ 'is-active': theme.isDark }" @click="theme.setMode('dark')">
          <el-icon><Moon /></el-icon> 暗色
        </button>
      </div>

      <div class="theme-panel-title">品牌皮肤</div>
      <div class="skin-list">
        <button
          v-for="s in SKIN_OPTIONS"
          :key="s.value"
          type="button"
          class="skin-option"
          :class="{ 'is-active': theme.skin === s.value }"
          @click="theme.setSkin(s.value)"
        >
          <span class="skin-swatch" :style="{ background: s.swatch }"></span>
          <span class="skin-text">
            <span class="skin-name">{{ s.label }}</span>
            <span class="skin-desc">{{ s.desc }}</span>
          </span>
          <el-icon v-if="theme.skin === s.value" class="skin-check"><Check /></el-icon>
        </button>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
import { computed } from 'vue'
import { useThemeStore } from '../stores/theme'
import { SKIN_OPTIONS } from '../constants/meta'

defineProps({
  compact: { type: Boolean, default: false },
})

const theme = useThemeStore()
const skinLabel = computed(() => SKIN_OPTIONS.find((s) => s.value === theme.skin)?.label || '')
</script>

<style scoped>
.theme-trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-2);
  cursor: pointer;
  color: var(--text-1);
  text-align: left;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.theme-trigger:hover { border-color: var(--brand); background: var(--brand-soft); }
.theme-trigger:active { transform: scale(0.985); }
.theme-trigger.is-compact {
  width: 40px;
  height: 40px;
  padding: 0;
  justify-content: center;
  border-radius: var(--radius-md);
  background: var(--bg-surface);
}
.theme-icon-wrap {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  flex: none;
  display: grid;
  place-items: center;
  font-size: 18px;
  color: #fff;
  background: var(--brand-gradient);
  box-shadow: var(--shadow-brand);
}
.is-compact .theme-icon-wrap { width: 34px; height: 34px; font-size: 17px; }
.theme-text { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.tt-label { font-size: var(--fs-xs); color: var(--text-3); }
.tt-value {
  font-size: var(--fs-sm);
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.tt-mode-icon { font-size: 14px; color: var(--brand); }

/* 弹层内容（teleport 到 body，需全局选择器） */
:global(.theme-popover) { padding: 0 !important; }
:global(.theme-panel) { padding: 6px; }
:global(.theme-panel-title) {
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-weight: 700;
  letter-spacing: 0.1em;
  padding: 10px 12px 6px;
}
:global(.mode-seg) { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 0 8px 8px; }
:global(.mode-seg button) {
  display: flex; align-items: center; justify-content: center; gap: 6px;
  padding: 9px 0;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-2);
  color: var(--text-2);
  font-size: var(--fs-sm);
  font-weight: 700;
  cursor: pointer;
  transition: all var(--dur-fast) ease;
}
:global(.mode-seg button.is-active) {
  border-color: var(--brand);
  color: var(--brand);
  background: var(--brand-soft);
}
:global(.skin-list) { display: flex; flex-direction: column; gap: 6px; padding: 0 8px 8px; }
:global(.skin-option) {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 9px 12px; border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-2);
  color: var(--text-1);
  font-size: var(--fs-sm);
  font-weight: 600;
  cursor: pointer;
  transition: all var(--dur-fast) ease;
  text-align: left;
}
:global(.skin-option.is-active) { border-color: var(--brand); box-shadow: 0 0 0 2px var(--brand-soft); }
:global(.skin-swatch) { width: 26px; height: 26px; border-radius: 8px; flex: none; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25); }
:global(.skin-text) { display: flex; flex-direction: column; min-width: 0; }
:global(.skin-name) { font-weight: 700; }
:global(.skin-desc) { font-size: var(--fs-xs); color: var(--text-3); font-weight: 500; }
:global(.skin-check) { margin-left: auto; color: var(--brand); }
</style>
