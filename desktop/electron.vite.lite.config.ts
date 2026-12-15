// 스펠 체크 앱(src/main/lite) 빌드 설정. 결과는 out-lite 에 만든다.
import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

const at = (path: string): string => resolve(__dirname, path)

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: { outDir: 'out-lite/main', rollupOptions: { input: { index: at('src/main/lite/index.ts') } } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: 'out-lite/preload',
      rollupOptions: {
        input: {
          lite: at('src/preload/lite.ts'),
          overlay: at('src/preload/overlay.ts'),
          features: at('src/preload/features.ts')
        }
      }
    }
  },
  renderer: {
    root: at('src/renderer'),
    plugins: [vue()],
    build: {
      outDir: at('out-lite/renderer'),
      emptyOutDir: true,
      rollupOptions: {
        input: {
          lite: at('src/renderer/lite.html'),
          overlay: at('src/renderer/overlay.html'),
          features: at('src/renderer/features.html')
        }
      }
    }
  }
})
