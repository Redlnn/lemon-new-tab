import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'

import {
  createPlatformDefine,
  createSharedResolveAlias,
  createSharedVitePlugins,
  PROJECT_ROOT,
  sharedCssConfig,
  WEB_BUILD_TARGET,
} from './scripts/viteShared.ts'

const WEB_OUT_DIR = fileURLToPath(new URL('./.output/web', import.meta.url))
const WEB_ENTRY_HTML = fileURLToPath(new URL('./web/index.html', import.meta.url))

function webEntryAndPublicPlugin(): Plugin {
  let outDir = WEB_OUT_DIR
  let devBase = '/'
  return {
    name: 'lemon-web-entry-and-public',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
      const rawBase = config.base || '/'
      if (rawBase === './' || rawBase === '.') {
        devBase = '/'
      } else {
        const leading = rawBase.startsWith('/') ? rawBase : `/${rawBase}`
        devBase = leading.endsWith('/') ? leading : `${leading}/`
      }
    },
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const rawUrl = req.url ?? '/'
        const queryIndex = rawUrl.indexOf('?')
        const pathname = queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl
        const search = queryIndex >= 0 ? rawUrl.slice(queryIndex) : ''
        const bareBase = devBase !== '/' ? devBase.slice(0, -1) : null
        if (
          pathname === '/' ||
          pathname === '/index.html' ||
          pathname === devBase ||
          pathname === `${devBase}index.html` ||
          (bareBase !== null && pathname === bareBase)
        ) {
          req.url = `${devBase}web/index.html${search}`
        }
        next()
      })
    },
    closeBundle() {
      const nestedDir = path.join(outDir, 'web')
      const nestedHtml = path.join(nestedDir, 'index.html')
      if (existsSync(nestedHtml)) {
        const html = readFileSync(nestedHtml, 'utf8').replace(/\b(src|href)="\.\.\//g, '$1="./')
        writeFileSync(path.join(outDir, 'index.html'), html, 'utf8')
        rmSync(nestedDir, { recursive: true, force: true })
      }
      rmSync(path.join(outDir, '_locales'), { recursive: true, force: true })
    },
  }
}

export default defineConfig({
  root: PROJECT_ROOT,
  base: process.env.VITE_BASE ?? './',
  publicDir: fileURLToPath(new URL('./public', import.meta.url)),
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  plugins: [...createSharedVitePlugins({ dts: false }), webEntryAndPublicPlugin()],
  define: createPlatformDefine('web'),
  build: {
    outDir: WEB_OUT_DIR,
    emptyOutDir: true,
    target: WEB_BUILD_TARGET,
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        index: WEB_ENTRY_HTML,
      },
    },
  },
  resolve: {
    alias: createSharedResolveAlias('web'),
  },
  css: sharedCssConfig,
})
