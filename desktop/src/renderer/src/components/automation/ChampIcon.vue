<script setup lang="ts">
// 챔피언 아이콘 (아이콘이 아직 없으면 이름 첫 글자)
import { computed } from 'vue'
import { championIconUrl, championNames } from '../../automation'
import { useT } from '../../i18n'

const props = withDefaults(defineProps<{ id: number; size?: number }>(), { size: 28 })
const url = computed(() => (props.id === -3 ? null : championIconUrl(props.id)))
const t = useT()
const name = computed(() =>
  props.id === -1
    ? t.value('automation.champ.none')
    : props.id === -3
      ? t.value('automation.champ.bravery')
      : championNames.value.get(props.id) || String(props.id)
)
</script>

<template>
  <span class="champ-icon" :style="{ width: size + 'px', height: size + 'px' }" :title="name">
    <img v-if="url" :src="url" alt="" />
    <span v-else class="fallback">{{ name.slice(0, 1) }}</span>
  </span>
</template>

<style scoped>
.champ-icon {
  display: inline-flex;
  flex: 0 0 auto;
  border-radius: 6px;
  overflow: hidden;
  background: var(--row-hover);
  align-items: center;
  justify-content: center;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.fallback {
  font-size: 11px;
  color: var(--muted);
}
</style>
