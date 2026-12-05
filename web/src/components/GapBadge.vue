<template>
  <span class="gap-badge" :class="{ 'is-warn': warn }">
    <el-icon><WarningFilled v-if="!warn" /><Clock v-else /></el-icon>
    缺 {{ gap }} 人
  </span>
</template>

<script setup>
defineProps({
  gap: { type: Number, required: true },
  // 缺口较小（1 人）时用警告色而非危险色
  warn: { type: Boolean, default: false },
})
</script>
