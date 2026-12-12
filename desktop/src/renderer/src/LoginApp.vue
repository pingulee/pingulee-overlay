<script setup lang="ts">
// 로그인 창 전용: 로그인·서버 가입 안내만 보여 준다. 확인되면 메인 프로세스가 앱 창으로 바꾼다.
import { onMounted } from 'vue'
import { NConfigProvider } from 'naive-ui'
import { naiveTheme, themeOverrides } from './theme'
import LoginView from './views/LoginView.vue'
import { refresh } from './auth'

onMounted(refresh)
</script>

<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="themeOverrides">
    <div class="shell">
      <LoginView />
    </div>
  </n-config-provider>
</template>
