<script setup lang="ts">
withDefaults(defineProps<{ maximizable?: boolean }>(), { maximizable: true })
const api = window.pinglee
</script>

<template>
  <div class="controls">
    <button class="ctrl" title="Minimize" @click="api.minimize()">
      <svg width="11" height="11" viewBox="0 0 11 11"><line x1="1" y1="6" x2="10" y2="6" /></svg>
    </button>
    <button v-if="maximizable" class="ctrl" title="Maximize" @click="api.toggleMaximize()">
      <svg width="11" height="11" viewBox="0 0 11 11"><rect x="1.5" y="1.5" width="8" height="8" rx="1.5" /></svg>
    </button>
    <button class="ctrl close" title="Close" @click="api.close()">
      <svg width="11" height="11" viewBox="0 0 11 11"><line x1="1.5" y1="1.5" x2="9.5" y2="9.5" /><line x1="9.5" y1="1.5" x2="1.5" y2="9.5" /></svg>
    </button>
  </div>
</template>

<style scoped>
.controls {
  display: flex;
  height: 48px;
}
.ctrl {
  width: 46px;
  height: 48px;
  border: 0;
  background: transparent;
  color: var(--shell-text);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0.8;
}
.ctrl svg {
  stroke: currentColor;
  stroke-width: 1.3;
  fill: none;
}
.ctrl:hover {
  background: var(--row-hover);
  opacity: 1;
}
.ctrl.close:hover {
  background: #c42b1c;
  color: #fff;
  border-top-right-radius: var(--radius);
}
</style>
