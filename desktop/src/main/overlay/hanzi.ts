import { createRequire } from 'module'

/**
 * 번체 한자를 간체로 바꾼다(글자 수는 그대로). Windows 중국어 글자 인식은 번체 화면을 간체로, 간체를 번체로 섞어 읽기도 해서
 * 채팅 알림과 챔피언 이름을 견주기 전에 한쪽으로 맞춘다. Windows 가 하는 변환이라 인터넷은 쓰지 않는다.
 */
type LCMap = (locale: string, flags: number, src: string, n: number, dst: Buffer, size: number, a: null, b: null, c: number) => number
const LCMAP_SIMPLIFIED_CHINESE = 0x02000000

let convert: LCMap | null | undefined
const known = new Map<string, string>()

export function simplified(text: string): string {
  if (!/[㐀-鿿]/.test(text)) return text
  const cached = known.get(text)
  if (cached !== undefined) return cached
  if (convert === undefined) {
    try {
      const koffi = createRequire(__filename)('koffi')
      convert = koffi
        .load('kernel32.dll')
        .func('int __stdcall LCMapStringEx(const char16_t *l, uint32_t f, const char16_t *s, int n, void *d, int m, void *v, void *r, intptr_t p)') as LCMap
    } catch {
      convert = null
    }
  }
  let out = text
  if (convert) {
    const buffer = Buffer.alloc(text.length * 2)
    if (convert('zh-CN', LCMAP_SIMPLIFIED_CHINESE, text, text.length, buffer, text.length, null, null, 0) === text.length) out = buffer.toString('utf16le')
  }
  if (known.size > 2000) known.clear()
  known.set(text, out)
  return out
}
