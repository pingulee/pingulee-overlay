<script setup lang="ts">
// 룬 페이지 편집기 (핵심 룬 4칸, 보조 룬 2칸, 능력치 3칸).
// League Akari(MIT, Copyright (c) 2026 Hanxven) auto-champ-config/RuneV2Edit.vue 를 옮김.
import { ref, computed, watch } from 'vue'
import { NModal } from 'naive-ui'
import { useT } from '../../i18n'
import { gameData, assetUrl } from '../../automation'
import type { RunesConfig } from '../../../../preload/automation'

const props = defineProps<{ show: boolean; value: RunesConfig | null; title: string }>()
const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'save', v: RunesConfig): void
}>()
const t = useT()

const styles = computed(() => (gameData.value?.styles || []).filter((s) => s.slots.some((x) => x.type === 'kKeyStone')))
const perkMap = computed(() => new Map((gameData.value?.perks || []).map((p) => [p.id, p])))

const primaryStyleId = ref<number | null>(null)
const subStyleId = ref<number | null>(null)
const primary = ref<(number | null)[]>([null, null, null, null])
const secondary = ref<{ slot: number; id: number }[]>([])
const shards = ref<(number | null)[]>([null, null, null])

const primaryStyle = computed(() => styles.value.find((s) => s.id === primaryStyleId.value) || null)
const subStyle = computed(() => styles.value.find((s) => s.id === subStyleId.value) || null)
const primarySlots = computed(() =>
  (primaryStyle.value?.slots || []).filter((s) => s.type === 'kKeyStone' || s.type === 'kMixedRegularSplashable')
)
const subSlots = computed(() => (subStyle.value?.slots || []).filter((s) => s.type === 'kMixedRegularSplashable'))
const shardSlots = computed(() => (primaryStyle.value?.slots || []).filter((s) => s.type === 'kStatMod'))
const subChoices = computed(() =>
  styles.value.filter(
    (s) =>
      s.id !== primaryStyleId.value &&
      (!primaryStyle.value?.allowedSubStyles.length || primaryStyle.value.allowedSubStyles.includes(s.id))
  )
)

watch(
  () => props.show,
  (open) => {
    if (!open) return
    const v = props.value
    primaryStyleId.value = v?.primaryStyleId ?? styles.value[0]?.id ?? null
    subStyleId.value = v?.subStyleId ?? null
    const ids = v?.selectedPerkIds || []
    primary.value = [0, 1, 2, 3].map((i) => ids[i] ?? null)
    secondary.value = []
    const subs = (styles.value.find((s) => s.id === v?.subStyleId)?.slots || []).filter(
      (s) => s.type === 'kMixedRegularSplashable'
    )
    for (const id of ids.slice(4, 6)) {
      const slot = subs.findIndex((s) => s.perks.includes(id))
      if (slot !== -1) secondary.value.push({ slot, id })
    }
    shards.value = [6, 7, 8].map((i) => ids[i] ?? null)
  }
)

function choosePrimaryStyle(id: number): void {
  if (id === primaryStyleId.value) return
  primaryStyleId.value = id
  primary.value = [null, null, null, null]
  if (subStyleId.value === id) {
    subStyleId.value = null
    secondary.value = []
  }
  // 능력치 줄은 스타일마다 같은 경우가 많으니 남길 수 있는 것은 남긴다
  shards.value = shards.value.map((v, i) => (v && shardSlots.value[i]?.perks.includes(v) ? v : null))
}

function chooseSubStyle(id: number): void {
  if (id === subStyleId.value) return
  subStyleId.value = id
  secondary.value = []
}

function chooseSecondary(slot: number, id: number): void {
  const rest = secondary.value.filter((s) => s.slot !== slot)
  const next = [...rest, { slot, id }]
  secondary.value = next.length > 2 ? next.slice(next.length - 2) : next
}

const valid = computed(
  () =>
    primaryStyleId.value != null &&
    subStyleId.value != null &&
    primary.value.every((x) => x != null) &&
    secondary.value.length === 2 &&
    shards.value.every((x) => x != null)
)

function save(): void {
  if (!valid.value) return
  const sec = [...secondary.value].sort((a, b) => a.slot - b.slot).map((s) => s.id)
  emit('save', {
    primaryStyleId: primaryStyleId.value!,
    subStyleId: subStyleId.value!,
    selectedPerkIds: [...(primary.value as number[]), ...sec, ...(shards.value as number[])]
  })
  emit('update:show', false)
}

function perkName(id: number): string {
  const p = perkMap.value.get(id)
  return p ? `${p.name}\n${p.shortDesc.replace(/<[^>]+>/g, '')}` : String(id)
}
</script>

<template>
  <n-modal :show="show" @update:show="(v: boolean) => emit('update:show', v)">
    <div class="auto-modal">
      <div class="modal-head">
        <div class="modal-title">{{ title }}</div>
      </div>
      <div v-if="!styles.length" class="auto-empty">{{ t('automation.needClient') }}</div>
      <div v-else class="cols">
        <div class="col">
          <div class="col-title">{{ t('automation.cc.primary') }}</div>
          <div class="styles">
            <button
              v-for="s in styles"
              :key="s.id"
              class="style"
              :class="{ on: s.id === primaryStyleId }"
              :title="s.name"
              @click="choosePrimaryStyle(s.id)"
            >
              <img v-if="assetUrl(s.iconPath)" :src="assetUrl(s.iconPath)!" alt="" />
            </button>
          </div>
          <div v-for="(slot, i) in primarySlots" :key="i" class="slot" :class="{ keystone: i === 0 }">
            <button
              v-for="id in slot.perks"
              :key="id"
              class="perk"
              :class="{ on: primary[i] === id }"
              :title="perkName(id)"
              @click="primary[i] = id"
            >
              <img v-if="assetUrl(perkMap.get(id)?.iconPath)" :src="assetUrl(perkMap.get(id)?.iconPath)!" alt="" />
            </button>
          </div>
        </div>
        <div class="col">
          <div class="col-title">{{ t('automation.cc.secondary') }}</div>
          <div class="styles">
            <button
              v-for="s in subChoices"
              :key="s.id"
              class="style"
              :class="{ on: s.id === subStyleId }"
              :title="s.name"
              @click="chooseSubStyle(s.id)"
            >
              <img v-if="assetUrl(s.iconPath)" :src="assetUrl(s.iconPath)!" alt="" />
            </button>
          </div>
          <div v-for="(slot, i) in subSlots" :key="i" class="slot">
            <button
              v-for="id in slot.perks"
              :key="id"
              class="perk"
              :class="{ on: secondary.some((s) => s.id === id) }"
              :title="perkName(id)"
              @click="chooseSecondary(i, id)"
            >
              <img v-if="assetUrl(perkMap.get(id)?.iconPath)" :src="assetUrl(perkMap.get(id)?.iconPath)!" alt="" />
            </button>
          </div>
          <div class="col-title shards-title">{{ t('automation.cc.shards') }}</div>
          <div v-for="(slot, i) in shardSlots" :key="'s' + i" class="slot small">
            <button
              v-for="id in slot.perks"
              :key="id"
              class="perk"
              :class="{ on: shards[i] === id }"
              :title="perkName(id)"
              @click="shards[i] = id"
            >
              <img v-if="assetUrl(perkMap.get(id)?.iconPath)" :src="assetUrl(perkMap.get(id)?.iconPath)!" alt="" />
            </button>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        <span v-if="!valid" class="auto-empty hint">{{ t('automation.cc.invalid') }}</span>
        <span style="flex: 1" />
        <button class="action-btn" @click="emit('update:show', false)">{{ t('automation.cancel') }}</button>
        <button class="action-btn primary" :disabled="!valid" @click="save">{{ t('automation.save') }}</button>
      </div>
    </div>
  </n-modal>
</template>

<style scoped>
.auto-modal {
  width: min(720px, 92vw);
}
.cols {
  display: flex;
  gap: 18px;
  overflow: auto;
}
.col {
  flex: 1;
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  padding: 12px;
}
.col-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 8px;
}
.shards-title {
  margin-top: 14px;
}
.styles {
  display: flex;
  gap: 6px;
  margin-bottom: 10px;
}
.style,
.perk {
  width: 36px;
  height: 36px;
  padding: 3px;
  border: 1px solid transparent;
  border-radius: 50%;
  background: var(--row-hover);
  cursor: pointer;
  opacity: 0.45;
  filter: grayscale(0.8);
}
.style:hover,
.perk:hover {
  opacity: 0.85;
  filter: none;
}
.style.on,
.perk.on {
  border-color: #a855f7;
  opacity: 1;
  filter: none;
  box-shadow: 0 0 0 2px rgba(168, 85, 247, 0.25);
}
.style img,
.perk img {
  width: 100%;
  height: 100%;
}
.slot {
  display: flex;
  gap: 8px;
  justify-content: center;
  padding: 6px 0;
}
.slot.keystone .perk {
  width: 44px;
  height: 44px;
}
.slot.small .perk {
  width: 28px;
  height: 28px;
}
.hint {
  align-self: center;
}
</style>
