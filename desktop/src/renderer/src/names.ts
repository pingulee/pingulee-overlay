// 플레이어 이름 표시: 이름이 없으면 '알 수 없음', 툴팁은 '이름#태그'.
export function playerName(name: string | null | undefined, _id = ''): string {
  return name || '알 수 없음'
}
export function playerTitle(name: string, tag: string, _id = ''): string {
  return tag ? `${name}#${tag}` : name
}
// 없앤 '플레이어 이름 가리기' 저장값 정리
localStorage.removeItem('pinglee.hidePlayerNames')
