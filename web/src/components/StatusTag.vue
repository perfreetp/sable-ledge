<template>
  <el-tag :type="type" :effect="effect" size="small" disable-transitions>
    {{ label }}
  </el-tag>
</template>

<script setup>
import { computed } from 'vue'
import { REG_STATUS_META, SEASON_STATUS_META, regStatusLabel, regStatusType } from '../constants/meta'

const props = defineProps({
  status: { type: String, default: '' },
  kind: { type: String, default: 'reg' }, // reg | season
  effect: { type: String, default: 'light' },
})

const label = computed(() => {
  if (props.kind === 'season') return SEASON_STATUS_META[props.status]?.label || props.status
  return REG_STATUS_META[props.status]?.label || regStatusLabel(props.status)
})
const type = computed(() => {
  if (props.kind === 'season') return SEASON_STATUS_META[props.status]?.type || 'info'
  return regStatusType(props.status)
})
</script>
