<script setup lang="ts">
// 도구 탭의 확인 창과 짧은 알림. ToolkitView 와 설정 > 클라이언트에 하나씩 둔다.
import { useT } from '../../i18n'
import { confirmState, answerConfirm, toast } from '../../toolkit'

const t = useT()
</script>

<template>
  <Teleport to="body">
    <div v-if="confirmState.show" class="tk-backdrop" @click.self="answerConfirm(false)">
      <div class="tk-dialog" role="dialog" aria-modal="true">
        <div class="tk-dialog-title">{{ confirmState.title }}</div>
        <div class="tk-dialog-body">{{ confirmState.content }}</div>
        <div class="tk-dialog-actions">
          <button class="tk-btn" @click="answerConfirm(false)">{{ t('tk.cancel') }}</button>
          <button class="tk-btn" :class="confirmState.danger ? 'danger' : 'primary'" @click="answerConfirm(true)">
            {{ t('tk.confirm') }}
          </button>
        </div>
      </div>
    </div>
    <div v-if="toast" class="tk-toast" :class="toast.kind">{{ toast.text }}</div>
  </Teleport>
</template>

<style scoped>
.tk-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
}
.tk-dialog {
  width: 400px;
  max-width: calc(100vw - 40px);
  background: var(--nav-bg);
  color: var(--shell-text);
  border: 1px solid var(--shell-border);
  border-radius: 12px;
  padding: 20px 22px 16px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
  font-family: 'Pretendard', sans-serif;
}
.tk-dialog-title {
  font-size: 15px;
  font-weight: 700;
}
.tk-dialog-body {
  font-size: 13px;
  color: var(--muted);
  margin-top: 10px;
  line-height: 1.55;
  white-space: pre-line;
}
.tk-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
.tk-btn {
  height: 32px;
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
.tk-btn:hover {
  background: var(--row-hover);
}
.tk-btn.primary {
  background: #a855f7;
  border-color: #a855f7;
  color: #fff;
}
.tk-btn.primary:hover {
  background: #9333ea;
}
.tk-btn.danger {
  background: #f0143c;
  border-color: #f0143c;
  color: #fff;
}
.tk-btn.danger:hover {
  background: #d0102f;
}
.tk-toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 1001;
  max-width: 420px;
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  background: var(--nav-bg);
  color: var(--shell-text);
  border: 1px solid #a855f7;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
}
.tk-toast.warn {
  border-color: #f59e0b;
  color: #fbbf24;
}
</style>
