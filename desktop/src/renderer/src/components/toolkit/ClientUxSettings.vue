<script setup lang="ts">
// 설정 > 클라이언트에 붙는 League Client / League Client UX 항목:
// 클라이언트 화면 다시 시작·끄기·띄우기, 클라이언트 종료.
// League Akari(MIT, Copyright (c) 2026 Hanxven) toolkit/client 의 leagueClient·leagueClientUx 항목과
// riotclient / process-control API 이식. (강제 종료 단축키·설정 잠금·창 크기는 이미 SettingsView 에 있다.)
import { ref } from 'vue'
import { tk, useRun, askConfirm } from '../../toolkit'
import { status } from '../../lcu'
import ToolkitOverlays from './ToolkitOverlays.vue'
import './toolkit.css'

const { t, run } = useRun()
const busy = ref('')

async function act(action: string, confirmKey?: string, titleKey?: string): Promise<void> {
  if (confirmKey && !(await askConfirm(t.value(titleKey || ''), t.value(confirmKey)))) return
  busy.value = action
  await run(() => tk(action), t.value('tk.done'))
  busy.value = ''
}
</script>

<template>
  <div class="tk">
    <div class="row">
      <div class="label">
        <div class="title">{{ t('tk.ux.restart') }}</div>
        <div class="desc">{{ t('tk.ux.restartDesc') }}</div>
      </div>
      <button class="action-btn" :disabled="!status.connected || !!busy" @click="act('restartUx')">
        {{ t('tk.ux.restartBtn') }}
      </button>
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('tk.ux.kill') }}</div>
        <div class="desc">{{ t('tk.ux.killDesc') }}</div>
      </div>
      <button
        class="action-btn"
        :disabled="!status.connected || !!busy"
        @click="act('killUx', 'tk.ux.killConfirm', 'tk.ux.kill')"
      >
        {{ t('tk.ux.killBtn') }}
      </button>
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('tk.ux.launch') }}</div>
        <div class="desc">{{ t('tk.ux.launchDesc') }}</div>
      </div>
      <button class="action-btn" :disabled="!status.connected || !!busy" @click="act('launchUx')">
        {{ t('tk.ux.launchBtn') }}
      </button>
    </div>

    <div class="group">{{ t('tk.ux.client') }}</div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('tk.ux.quit') }}</div>
        <div class="desc">{{ t('tk.ux.quitDesc') }}</div>
      </div>
      <button
        class="action-btn danger"
        :disabled="!status.connected || !!busy"
        @click="act('quitClient', 'tk.ux.quitConfirm', 'tk.ux.quit')"
      >
        {{ t('tk.ux.quitBtn') }}
      </button>
    </div>
    <ToolkitOverlays />
  </div>
</template>
