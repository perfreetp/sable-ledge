<template>
  <el-dropdown trigger="click" :placement="placement" @command="onCommand">
    <button
      type="button"
      class="identity-trigger"
      :class="{ 'is-compact': compact }"
      :title="current ? `当前身份：${current.name}（${roleMeta.label}）` : '选择身份'"
    >
      <span class="identity-avatar" :style="{ background: avatarBg(current) }">
        {{ avatarInitial(current?.name) }}
      </span>
      <span class="id-meta" v-if="!compact">
        <span class="id-name">{{ current?.name || '未选择身份' }}</span>
        <span class="id-role">
          <span class="role-tag" :class="current?.role" v-if="current">{{ roleMeta.label }}</span>
          {{ current?.title || '点击选择模拟身份' }}
        </span>
      </span>
      <el-icon class="id-caret" v-if="!compact"><ArrowUp /></el-icon>
    </button>

    <template #dropdown>
      <el-dropdown-menu class="identity-dropdown">
        <div class="identity-menu-head">
          切换模拟身份<br />
          <span style="opacity:.7">所有接口请求将携带 <code>X-User-Id: {{ identity.currentId }}</code></span>
        </div>
        <el-dropdown-item
          v-for="u in identity.users"
          :key="u.id"
          :command="u.id"
          class="identity-menu-item"
        >
          <span class="identity-avatar" :style="{ background: avatarBg(u) }">{{ avatarInitial(u.name) }}</span>
          <span class="id-meta">
            <span class="id-name">
              {{ u.name }}
              <span class="role-tag" :class="u.role">{{ ROLE_META[u.role].label }}</span>
            </span>
            <span class="id-role">{{ u.title }}</span>
          </span>
          <el-icon v-if="u.id === identity.currentId" class="current-check"><Check /></el-icon>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup>
import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useIdentityStore } from '../stores/identity'
import { ROLE_META, avatarInitial } from '../constants/meta'

const props = defineProps({
  compact: { type: Boolean, default: false },
  placement: { type: String, default: 'top-start' },
})

const identity = useIdentityStore()
const current = computed(() => identity.current)
const roleMeta = computed(() => ROLE_META[current.value?.role] || { label: '未登录' })

function avatarBg(u) {
  if (u?.avatarColor) return `linear-gradient(135deg, ${u.avatarColor}, ${u.avatarColor}cc)`
  return 'var(--brand-gradient)'
}

function onCommand(id) {
  if (id === identity.currentId) return
  identity.setIdentity(id)
  const u = identity.users.find((x) => x.id === id)
  ElMessage.success(`已切换为「${u?.name} · ${ROLE_META[u?.role]?.label}」，请求身份头已更新`)
}
</script>

<style scoped>
.identity-trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-2);
  cursor: pointer;
  text-align: left;
  color: var(--text-1);
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.identity-trigger:hover { border-color: var(--brand); background: var(--brand-soft); }
.identity-trigger:active { transform: scale(0.985); }
.identity-trigger.is-compact {
  width: 40px;
  height: 40px;
  padding: 0;
  justify-content: center;
  border-radius: var(--radius-md);
}
.identity-avatar {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  flex: none;
  display: grid;
  place-items: center;
  color: #fff;
  font-weight: 800;
  font-size: var(--fs-sm);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18);
}
.is-compact .identity-avatar { width: 34px; height: 34px; font-size: var(--fs-xs); }
.id-meta { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.id-name {
  font-size: var(--fs-sm);
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
  gap: 6px;
}
.id-role {
  font-size: var(--fs-xs);
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
  gap: 6px;
}
.id-caret { color: var(--text-3); font-size: 14px; flex: none; }
.current-check { color: var(--brand); flex: none; }

:global(.identity-dropdown) { min-width: 280px; }
:global(.identity-menu-head) {
  padding: 6px 12px 8px;
  font-size: var(--fs-xs);
  color: var(--text-3);
  line-height: 1.7;
  border-bottom: 1px dashed var(--border-color);
  margin-bottom: 4px;
}
:global(.identity-menu-head code) {
  font-family: var(--font-family-num);
  color: var(--brand);
  background: var(--brand-soft);
  padding: 1px 6px;
  border-radius: 6px;
}
:global(.identity-menu-item) { padding: 7px 10px !important; }
:global(.identity-menu-item.is-current) { background: var(--brand-soft); }
</style>
