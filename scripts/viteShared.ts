import { fileURLToPath, URL } from 'node:url'

import Vue from '@vitejs/plugin-vue'
import postcss from 'postcss'
import AutoImport from 'unplugin-auto-import/vite'
import Icons from 'unplugin-icons/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import Markdown from 'unplugin-vue-markdown/vite'
import { minifySync, type Plugin, type PluginOption } from 'vite'
import svgLoader from 'vite-svg-loader'

import { changelogPlugin } from './changelog.ts'

export const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url))
export const EXTENSION_BUILD_TARGET = ['chrome125', 'edge125', 'firefox147']
export const WEB_BUILD_TARGET = ['chrome125', 'edge125', 'firefox147', 'safari18']

const elementPlusResolver = ElementPlusResolver({
  importStyle: 'sass',
})

// 将所有 Element Plus CSS 包裹在 @layer element-plus { } 中，以便未分层的用户样式始终优先（Vite 8+）
const elementPlusLayerPlugin: postcss.Plugin = {
  postcssPlugin: 'element-plus-layer',
  Once(root, { result }) {
    const from: string = (result.opts.from ?? '').replace(/\\/g, '/')
    if (!from.includes('/node_modules/element-plus/')) return
    if (!root.nodes?.length) return

    const nodes = root.nodes.map((n) => n.clone())
    root.removeAll()
    const layer = postcss.atRule({ name: 'layer', params: 'element-plus' })
    layer.append(...nodes)
    root.append(layer)
  },
}

const PLATFORM_CAPABILITY_CONSTANTS = new Set([
  'IS_WEB',
  'CAP_BOOKMARKS',
  'CAP_TOP_SITES',
  'CAP_BROWSER_HISTORY',
  'CAP_REMOTE_FAVICONS',
  'CAP_REMOTE_IMAGES',
  'CAP_YIYAN',
  'CAP_WEBDAV_SYNC',
  'CAP_RETIRED_CLOUD_SYNC',
  'CAP_OPEN_IN_NEW_WINDOW',
  'CAP_OPEN_IN_INCOGNITO',
  'CAP_EXTENSION_UPDATE',
  'CAP_PERMISSIONS',
  'CAP_FAVICON_CACHE_HINT',
])

const SCRIPT_SETUP_BLOCK_RE = /(<script\b[^>]*\bsetup\b[^>]*>)([\s\S]*?)(<\/script>)/g
const CAPABILITIES_IMPORT_RE =
  /import\s*\{([^}]*)\}\s*from\s*(['"])(@\/shared\/platform\/capabilities(?:\.ts)?)\2/g

/**
 * 构建期在 Vue SFC 编译前把平台能力常量内联为字面量，
 * 让 @vue/compiler-sfc 识别为 LITERAL_CONST 而不生成 unref()，从而由打包器彻底消除模板死分支。
 */
function inlinePlatformCapabilitiesInVuePlugin(platform: 'extension' | 'web'): Plugin {
  const isWeb = platform === 'web'
  return {
    name: 'lemon-inline-platform-capabilities-vue',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      if (!id.endsWith('.vue')) return null
      if (!code.includes('shared/platform/capabilities') && !code.includes('__LEMON_IS_WEB__')) {
        return null
      }

      let changed = false
      const transformed = code.replace(
        SCRIPT_SETUP_BLOCK_RE,
        (full, openTag: string, body: string, closeTag: string) => {
          let nextBody = body.replace(
            CAPABILITIES_IMPORT_RE,
            (importMatch, specifiersRaw: string, quote: string, source: string) => {
              const remaining: string[] = []
              const inlinedDecls: string[] = []

              for (const rawPart of specifiersRaw.split(',')) {
                const part = rawPart.trim()
                if (!part) continue
                if (/^type\s+/.test(part)) {
                  remaining.push(part)
                  continue
                }
                const match = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(part)
                const imported = match?.[1]
                const local = match?.[2] ?? imported
                if (imported && local && PLATFORM_CAPABILITY_CONSTANTS.has(imported)) {
                  const value = imported === 'IS_WEB' ? isWeb : !isWeb
                  inlinedDecls.push(`const ${local} = ${value}`)
                } else {
                  remaining.push(part)
                }
              }

              if (inlinedDecls.length === 0) return importMatch
              changed = true
              const importLine =
                remaining.length > 0
                  ? `import { ${remaining.join(', ')} } from ${quote}${source}${quote}\n`
                  : ''
              return `${importLine}${inlinedDecls.join('\n')}`
            },
          )

          if (nextBody.includes('__LEMON_IS_WEB__')) {
            nextBody = nextBody.replace(/\b__LEMON_IS_WEB__\b/g, String(isWeb))
            changed = true
          }

          return nextBody === body ? full : `${openTag}${nextBody}${closeTag}`
        },
      )

      return changed ? { code: transformed, map: null } : null
    },
  }
}

export function minifyThemeInitCode(source: string): string {
  const result = minifySync('theme-init.js', source)
  if (result.errors.length > 0) {
    throw new Error(
      `Failed to minify theme-init.js: ${result.errors.map((error) => error.message).join('; ')}`,
    )
  }
  return result.code
}

export function createSharedVitePlugins({
  dts,
  platform,
}: {
  dts: boolean
  platform: 'extension' | 'web'
}): PluginOption[] {
  return [
    inlinePlatformCapabilitiesInVuePlugin(platform),
    Vue({
      include: [/\.vue$/, /\.md$/],
    }), // 自己添加 @vitejs/plugin-vue 不使用 @wxt-dev/module-vue
    svgLoader(),
    Icons({ compiler: 'vue3' }),
    Markdown({
      include: [/CHANGELOG.*\.md$/],
      markdownItSetup(md) {
        md.use(changelogPlugin)
      },
    }),
    Markdown({
      include: [/\.md$/],
      exclude: [/CHANGELOG.*\.md$/],
    }),
    AutoImport({
      include: [
        /\.[tj]sx?$/, // .ts, .tsx, .js, .jsx
        /\.vue$/,
        /\.vue\?vue/, // .vue
        /\.vue\.[tj]sx?\?vue/, // .vue (vue-loader with experimentalInlineMatchResource enabled)
      ],
      imports: ['vue'],
      resolvers: [elementPlusResolver],
      viteOptimizeDeps: true,
      dts: dts ? 'types/auto-imports.d.ts' : false,
    }),
    Components({
      resolvers: [elementPlusResolver],
      dts: dts ? 'types/components.d.ts' : false,
    }),
  ]
}

export function createSharedResolveAlias(platform: 'extension' | 'web') {
  return {
    '@': fileURLToPath(new URL('..', import.meta.url)),
    '@newtab': fileURLToPath(new URL('../entrypoints/newtab', import.meta.url)),
    '@platform': fileURLToPath(new URL(`../shared/platform/${platform}`, import.meta.url)),
  }
}

export function createPlatformDefine(platform: 'extension' | 'web'): Record<string, string> {
  return {
    __LEMON_IS_WEB__: JSON.stringify(platform === 'web'),
  }
}

export const sharedCssConfig = {
  postcss: {
    plugins: [elementPlusLayerPlugin],
  },
  preprocessorOptions: {
    scss: {
      additionalData: `@use "@/assets/styles/element/index.scss" as *;`,
    },
  },
}
