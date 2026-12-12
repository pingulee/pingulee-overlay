import { ref, watch } from 'vue'
export const hidePlayerNames = ref(localStorage.getItem('pinglee.hidePlayerNames') === '1')
watch(hidePlayerNames, (value) => localStorage.setItem('pinglee.hidePlayerNames', value ? '1' : '0'))
window.addEventListener('storage', (e) => {
  if (e.key === 'pinglee.hidePlayerNames') hidePlayerNames.value = e.newValue === '1'
})
export function playerName(name: string | null | undefined, id = ''): string {
  if (!hidePlayerNames.value) return name || '알 수 없음'
  let hash = 0
  for (const c of id || name || '') hash = (Math.imul(hash, 31) + c.charCodeAt(0)) | 0
  return `플레이어 ${String((hash >>> 0) % 10000).padStart(4, '0')}`
}
export function playerTitle(name: string, tag: string, id = ''): string {
  return hidePlayerNames.value ? playerName(name, id) : tag ? `${name}#${tag}` : name
}
