<script setup lang="ts">
import { ref } from 'vue'
import { status } from '../lcu'
import { useT } from '../i18n'
import SummonerCard from '../components/SummonerCard.vue'
import AuraLogo from '../components/AuraLogo.vue'
import ClientList from '../components/ClientList.vue'
// 전적 목록(큐 필터·더 불러오기·게임 상세)은 다른 플레이어 화면과 같은 MatchList 를 쓴다.
import MatchList from '../components/MatchList.vue'

const t = useT()
const list = ref<InstanceType<typeof MatchList> | null>(null)

function reload(): void {
  void list.value?.reload()
}
</script>

<template>
  <!-- 클라이언트가 안 켜져 있으면: Python 판처럼 오오라 로고 + 이름 + 버전 + 설치된 클라이언트 -->
  <div v-if="!status.connected" class="startup">
    <AuraLogo :logo-size="120" />
    <div class="brand-title">pingulee</div>
    <div class="brand-ver">v1.0.0</div>
    <ClientList class="clients" :none="t('client.none')" />
  </div>

  <div v-else class="history">
    <div class="head">
      <SummonerCard :status="status" />
      <button class="refresh" :disabled="list?.loading" @click="reload">
        {{ list?.loading ? t('history.loading') : t('history.refresh') }}
      </button>
    </div>

    <MatchList v-if="status.me" ref="list" :puuid="status.me.puuid" />
  </div>
</template>

<style scoped>
.startup {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 0 40px;
}
.brand-title {
  font-family: 'Comfortaa', sans-serif;
  font-weight: 700;
  font-size: 30px;
  letter-spacing: 0.5px;
  margin-top: -6px;
}
.brand-ver {
  font-size: 12px;
  color: var(--muted);
  margin-top: 6px;
}
.clients {
  margin-top: 40px;
}
.center {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.muted {
  color: var(--muted);
  font-size: 14px;
}
.history {
  padding: 24px 28px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.refresh {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 16px;
  border: 1px solid var(--shell-border);
  border-radius: 8px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.refresh:hover:not(:disabled) {
  background: var(--row-hover);
}
</style>
