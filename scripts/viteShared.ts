import { fileURLToPath, URL } from 'node:url'

import Vue from '@vitejs/plugin-vue'
import postcss from 'postcss'
import AutoImport from 'unplugin-auto-import/vite'
import Icons from 'unplugin-icons/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import Markdown from 'unplugin-vue-markdown/vite'
import type { PluginOption } from 'vite'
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

export function createSharedVitePlugins({ dts }: { dts: boolean }): PluginOption[] {
  return [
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
