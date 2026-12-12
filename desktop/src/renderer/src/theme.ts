import { ref, computed } from 'vue'
import { darkTheme, type GlobalThemeOverrides } from 'naive-ui'

const stored = localStorage.getItem('pinglee.theme') as 'dark' | 'light' | null
export const themeName = ref<'dark' | 'light'>(stored ?? 'dark')

export function setTheme(value: 'dark' | 'light'): void {
  themeName.value = value
  localStorage.setItem('pinglee.theme', value)
  applyShellVars()
}

export const isDark = computed(() => themeName.value === 'dark')
export const naiveTheme = computed(() => (isDark.value ? darkTheme : null))

// 보라색 포인트 색 (핑구리 오오라 색상 계열)
const ACCENT = '#a855f7'

export const themeOverrides = computed<GlobalThemeOverrides>(() => ({
  common: {
    primaryColor: ACCENT,
    primaryColorHover: '#b974f9',
    primaryColorPressed: '#9333ea',
    borderRadius: '8px',
    fontFamily: "'Pretendard', 'Malgun Gothic', system-ui, sans-serif"
  },
  // Python 판 ToggleSwitch 와 같은 색 (켜짐 초록, 꺼짐 회색)
  Switch: {
    railColorActive: '#22c55e',
    railColor: isDark.value ? '#3a3e48' : '#c9ccd4'
  }
}))

// 창 껍데기(.shell) 색은 CSS 변수로 직접 제어한다.
export function applyShellVars(): void {
  const root = document.documentElement.style
  if (isDark.value) {
    root.setProperty('--shell-bg', '#141416')
    root.setProperty('--shell-text', '#e4e4e7')
    root.setProperty('--shell-border', 'rgba(255,255,255,0.08)')
    root.setProperty('--header-bg', '#101012')
    root.setProperty('--nav-bg', '#121419')
    root.setProperty('--panel-bg', '#16181d')
    root.setProperty('--row-hover', 'rgba(255,255,255,0.06)')
    root.setProperty('--muted', 'rgba(255,255,255,0.5)')
  } else {
    root.setProperty('--shell-bg', '#f4f5f7')
    root.setProperty('--shell-text', '#1c1d21')
    root.setProperty('--shell-border', 'rgba(0,0,0,0.12)')
    root.setProperty('--header-bg', '#ffffff')
    root.setProperty('--nav-bg', '#ebedf1')
    root.setProperty('--panel-bg', '#ffffff')
    root.setProperty('--row-hover', 'rgba(0,0,0,0.05)')
    root.setProperty('--muted', 'rgba(0,0,0,0.5)')
  }
}
