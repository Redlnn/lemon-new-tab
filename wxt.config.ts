import { readFileSync } from 'node:fs'

import { defaultAllowedOrigins } from 'vite'
import { defineConfig } from 'wxt'

import {
  createPlatformDefine,
  createSharedResolveAlias,
  createSharedVitePlugins,
  EXTENSION_BUILD_TARGET,
  minifyThemeInitCode,
  sharedCssConfig,
} from './scripts/viteShared.ts'

const baseManifest = {
  name: '__MSG_extension_name__',
  author: 'Red_lnn<lemon@redlnn.top>',
  description: '__MSG_extension_description__',
  default_locale: 'en',
  icons: {
    16: '/icon-16.png',
    24: '/icon-24.png',
    32: '/icon-32.png',
    48: '/icon-48.png',
    64: '/icon-64.png',
    96: '/icon-96.png',
    128: '/icon-128.png',
    256: '/icon-256.png',
    512: '/icon-512.png',
  },
  host_permissions: [
    'https://www.bing.com/', // Bing 每日壁纸
    'https://api.bing.com/', // Bing 搜索建议
    'https://suggestion.baidu.com/', // 百度搜索建议
    'https://suggestqueries.google.com/', // Google 搜索建议
    'https://v2.jinrishici.com/', // 今日诗词 API
    'https://v1.hitokoto.cn/', // 一言 API
  ],
}

const firefoxManifest = {
  ...baseManifest,
  permissions: ['topSites', 'storage', 'bookmarks', 'activeTab', 'tabs', 'alarms'],
  optional_permissions: ['webRequest', 'history', '*://*/*'],
  chrome_settings_overrides: {
    homepage: 'newtab.html',
  },
  browser_specific_settings: {
    gecko: {
      id: '{25566b3f-eaeb-4f05-aac6-da1efc2dc1fd}',
      data_collection_permissions: {
        required: ['bookmarksInfo', 'browsingActivity'],
      },
    },
  },
}

const chromeManifest = {
  ...baseManifest,
  permissions: [
    'topSites',
    'storage',
    'favicon',
    'bookmarks',
    'activeTab',
    'tabs',
    'scripting',
    'alarms',
  ],
  optional_permissions: ['webRequest', 'history'],
  optional_host_permissions: ['*://*/*'],
}

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/webextension-polyfill'],
  imports: false,
  dev: { server: { host: '127.0.0.1', origin: '127.0.0.1' } },
  manifest: ({ browser }) => (browser === 'firefox' ? firefoxManifest : chromeManifest),
  hooks: {
    'build:publicAssets': (wxt, files) => {
      if (wxt.config.command === 'build') {
        const themeInitIdx = files.findIndex((file) => file.relativeDest === 'theme-init.js')
        if (themeInitIdx !== -1) {
          const entry = files[themeInitIdx]!
          const raw =
            'contents' in entry ? entry.contents : readFileSync(entry.absoluteSrc, 'utf8')
          files[themeInitIdx] = {
            relativeDest: 'theme-init.js',
            contents: minifyThemeInitCode(raw),
          }
        }
        return
      }
      if (wxt.config.command !== 'serve' || !wxt.server) return

      const devOrigin = `${wxt.server.origin}/`
      files.push({
        relativeDest: 'dev-worker-bootstrap.js',
        contents: `const workerUrl = new URL(import.meta.url).searchParams.get('url')
if (!workerUrl?.startsWith(${JSON.stringify(devOrigin)})) throw new Error('Invalid dev worker URL')
const queuedMessages = []
let ready = false
const queueMessage = (event) => {
  if (ready) return
  event.stopImmediatePropagation()
  queuedMessages.push(event)
}
self.addEventListener('message', queueMessage)
await import(workerUrl)
ready = true
self.removeEventListener('message', queueMessage)
const onmessage = self.onmessage
if (!onmessage) throw new Error('Dev worker did not register a message handler')
for (const event of queuedMessages) onmessage.call(self, event)`,
      })
    },
  },
  vite: () => ({
    server: {
      cors: {
        origin: [defaultAllowedOrigins, /^(?:chrome|moz)-extension:\/\//],
      },
    },
    plugins: createSharedVitePlugins({ dts: true, platform: 'extension' }),
    define: createPlatformDefine('extension'),
    build: {
      // 与 README 的最低浏览器版本保持一致。
      target: EXTENSION_BUILD_TARGET,
      sourcemap: false, // for HMP (@wxt-dev/module-vue 会自动添加)
      chunkSizeWarningLimit: 2000,
    },
    ssr: {
      noExternal: ['element-plus'],
    },
    resolve: {
      alias: createSharedResolveAlias('extension'),
    },
    css: sharedCssConfig,
  }),
})
