// 설정 화면에서 열 페이지. 헤더 '설정' 탭은 프로그램, 오른쪽 위 계정 칩은 계정을 연다.
import { ref } from 'vue'

export type SettingsPage = 'account' | 'program' | 'client' | 'automation' | 'chat' | 'overlay'
export const settingsPage = ref<SettingsPage>('program')
