import { ref, computed } from 'vue'

export type Lang = 'ko' | 'en' | 'zh'

type Dict = Record<string, string>

const ko: Dict = {
  'nav.history': '전적',
  'nav.ongoing': '진행 중인 게임',
  'nav.settings': '설정',
  'settings.account': '계정',
  'settings.program': '프로그램 설정',
  'settings.client': '클라이언트 설정',
  'settings.overlay': '오버레이',
  'settings.language': '언어',
  'settings.languageDesc': 'pinglee 전체에 쓸 언어를 선택하세요.',
  'settings.theme': '테마',
  'settings.themeDesc': '앱 색상 테마를 선택하세요.',
  'settings.autostart': '시작 시 pinglee 실행',
  'settings.autostartDesc': 'Windows에 로그인하면 pinglee를 자동으로 시작합니다.',
  'settings.tray': 'pinglee를 트레이로 최소화',
  'settings.trayDesc': '닫기 버튼을 누르면 앱이 완전히 종료되지 않고 트레이로 최소화됩니다.',
  'theme.dark': '다크',
  'theme.light': '라이트',
  'client.intro': '설치된 롤 클라이언트입니다. 누르면 실행됩니다.',
  'client.none': '설치된 롤 클라이언트를 찾지 못했습니다.',
  'ongoing.none': '클라이언트에 연결되지 않았습니다.',
  'history.none': '아직 전적이 없습니다.'
}

const en: Dict = {
  'nav.history': 'Match History',
  'nav.ongoing': 'Ongoing Game',
  'nav.settings': 'Settings',
  'settings.account': 'Account',
  'settings.program': 'App Settings',
  'settings.client': 'Client Settings',
  'settings.overlay': 'Overlay',
  'settings.language': 'Language',
  'settings.languageDesc': 'Choose the language used across pinglee.',
  'settings.theme': 'Theme',
  'settings.themeDesc': 'Choose the app color theme.',
  'settings.autostart': 'Launch pinglee at startup',
  'settings.autostartDesc': 'Starts pinglee automatically when you sign in to Windows.',
  'settings.tray': 'Minimize pinglee to tray',
  'settings.trayDesc': 'Closing the window minimizes to the tray instead of quitting.',
  'theme.dark': 'Dark',
  'theme.light': 'Light',
  'client.intro': 'Installed League clients. Click one to launch it.',
  'client.none': 'No League client found.',
  'ongoing.none': 'Not connected to the client.',
  'history.none': 'No matches yet.'
}

const zh: Dict = {
  'nav.history': '战绩',
  'nav.ongoing': '对局中',
  'nav.settings': '设置',
  'settings.account': '账户',
  'settings.program': '应用设置',
  'settings.client': '客户端设置',
  'settings.overlay': '覆盖层',
  'settings.language': '语言',
  'settings.languageDesc': '选择 pinglee 使用的语言。',
  'settings.theme': '主题',
  'settings.themeDesc': '选择应用的颜色主题。',
  'settings.autostart': '开机时启动 pinglee',
  'settings.autostartDesc': '登录 Windows 时自动启动 pinglee。',
  'settings.tray': '将 pinglee 最小化到托盘',
  'settings.trayDesc': '点击关闭按钮时，应用会最小化到托盘而不是退出。',
  'theme.dark': '深色',
  'theme.light': '浅色',
  'client.intro': '已安装的英雄联盟客户端，点击即可启动。',
  'client.none': '未找到已安装的英雄联盟客户端。',
  'ongoing.none': '未连接到客户端。',
  'history.none': '暂无战绩。'
}

const tables: Record<Lang, Dict> = { ko, en, zh }

export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ko', label: '한국어' },
  { code: 'zh', label: '中文' }
]

const stored = (localStorage.getItem('pinglee.lang') as Lang) || 'ko'
export const lang = ref<Lang>(stored)

export function setLang(value: Lang): void {
  lang.value = value
  localStorage.setItem('pinglee.lang', value)
}

export function useT() {
  return computed(() => (key: string) => tables[lang.value][key] ?? tables.en[key] ?? key)
}
