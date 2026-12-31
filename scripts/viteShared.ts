import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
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

export function sharedAssetsInlineLimit(filePath: string, content: Buffer): boolean {
  // AVIF 已是高压缩二进制图片，内联成 base64 会白白膨胀 ~33%
  if (filePath.endsWith('.avif')) return false
  return content.length < 4096
}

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

const WALLPAPER_TS_FILE_RE = /(?:^|\/)entrypoints\/newtab\/shared\/wallpaper\/.*\.ts$/
const GLSL_TEMPLATE_MARKER_RE =
  /^\s*#version\s+300\s+es\b|^\s*#ifdef\s+\w+|\bprecision\s+(?:highp|mediump|lowp)\s+float\s*;|\buniform\s+(?:(?:highp|mediump|lowp)\s+)?(?:sampler2D|float|int|bool|vec[234]|ivec[234]|mat[234])\b|\b(?:void|float|vec[234]|mat[234])\s+[A-Za-z_]\w*\s*\([^)]*\)\s*\{/m

function minifyGlslChunk(
  raw: string,
  options: { isFirstQuasi: boolean; hasPrevExpr: boolean; hasNextExpr: boolean },
): string {
  const withoutBlockComments = raw.replace(/\/\*[\s\S]*?\*\//g, '')
  const lines = withoutBlockComments.split(/\r?\n/)
  const out: string[] = []
  let codeBuf: string[] = []

  const flushCode = () => {
    if (codeBuf.length === 0) return
    const compact = codeBuf
      .join(' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\s*([,;(){}[\]?:=<>])\s*/g, '$1')
      .replace(/\s*([*/])\s*/g, '$1')
      .replace(/(?<![+-])\s+([+-])\s+(?![+-])/g, '$1')
      .trim()
    if (compact) out.push(compact)
    codeBuf = []
  }

  for (const rawLine of lines) {
    const line = rawLine.replace(/\/\/.*$/, '').trim()
    if (!line) continue
    if (line.startsWith('#')) {
      flushCode()
      const isFileStartVersion =
        options.isFirstQuasi && out.length === 0 && line.startsWith('#version')
      const prevEndsWithNewline = out.length > 0 && out[out.length - 1]!.endsWith('\n')
      const leading = isFileStartVersion || prevEndsWithNewline ? '' : '\n'
      out.push(`${leading}${line}\n`)
    } else {
      codeBuf.push(line)
    }
  }
  flushCode()

  let result = out.join('')
  if (!result) return ''
  if (options.hasPrevExpr && /^\s/.test(raw) && /^[A-Za-z0-9_+-]/.test(result)) {
    result = ` ${result}`
  }
  if (options.hasNextExpr && /\s$/.test(raw) && /[A-Za-z0-9_+-]$/.test(result)) {
    result = `${result} `
  }
  return result
}

function skipQuotedString(code: string, start: number, quote: string): number {
  let i = start + 1
  while (i < code.length) {
    if (code[i] === '\\') {
      i += 2
      continue
    }
    if (code[i] === quote) return i + 1
    i++
  }
  return i
}

function skipTemplateExpression(code: string, start: number): number {
  let i = start
  let depth = 1
  while (i < code.length && depth > 0) {
    const ch = code[i]
    const next = code[i + 1]
    if (ch === '/' && next === '/') {
      const nl = code.indexOf('\n', i + 2)
      i = nl === -1 ? code.length : nl + 1
    } else if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2)
      i = end === -1 ? code.length : end + 2
    } else if (ch === "'" || ch === '"') {
      i = skipQuotedString(code, i, ch)
    } else if (ch === '`') {
      i = parseTemplateLiteral(code, i).end
    } else if (ch === '{') {
      depth++
      i++
    } else if (ch === '}') {
      depth--
      i++
    } else {
      i++
    }
  }
  return i
}

function parseTemplateLiteral(
  code: string,
  start: number,
): { end: number; quasis: string[]; exprs: string[] } {
  const quasis: string[] = []
  const exprs: string[] = []
  let i = start + 1
  let chunkStart = i
  while (i < code.length) {
    const ch = code[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === '`') {
      quasis.push(code.slice(chunkStart, i))
      return { end: i + 1, quasis, exprs }
    }
    if (ch === '$' && code[i + 1] === '{') {
      quasis.push(code.slice(chunkStart, i))
      const exprStart = i
      i = skipTemplateExpression(code, i + 2)
      exprs.push(code.slice(exprStart, i))
      chunkStart = i
      continue
    }
    i++
  }
  quasis.push(code.slice(chunkStart))
  return { end: i, quasis, exprs }
}

function minifyGlslTemplatesInCode(code: string): string | null {
  let out = ''
  let lastPos = 0
  let changed = false
  let i = 0

  while (i < code.length) {
    const ch = code[i]
    const next = code[i + 1]
    if (ch === '/' && next === '/') {
      const nl = code.indexOf('\n', i + 2)
      i = nl === -1 ? code.length : nl + 1
    } else if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2)
      i = end === -1 ? code.length : end + 2
    } else if (ch === "'" || ch === '"') {
      i = skipQuotedString(code, i, ch)
    } else if (ch === '`') {
      const { end, quasis, exprs } = parseTemplateLiteral(code, i)
      const combinedStatic = quasis.join('\n')
      if (GLSL_TEMPLATE_MARKER_RE.test(combinedStatic)) {
        let rebuilt = '`'
        for (let q = 0; q < quasis.length; q++) {
          rebuilt += minifyGlslChunk(quasis[q]!, {
            isFirstQuasi: q === 0,
            hasPrevExpr: q > 0,
            hasNextExpr: q < exprs.length,
          })
          if (q < exprs.length) rebuilt += exprs[q]!
        }
        rebuilt += '`'
        const original = code.slice(i, end)
        if (rebuilt !== original) {
          out += code.slice(lastPos, i) + rebuilt
          lastPos = end
          changed = true
        }
      }
      i = end
    } else {
      i++
    }
  }

  if (!changed) return null
  return out + code.slice(lastPos)
}

/**
 * 构建期压缩动态壁纸模块内所有 GLSL 着色器模板字符串中的注释与多余空白，
 * 保留开发期源码可读性与行号，降低所有动态壁纸分包的打包体积。
 */
function minifyWallpaperGlslPlugin(): Plugin {
  return {
    name: 'lemon-minify-wallpaper-glsl',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/')
      if (!WALLPAPER_TS_FILE_RE.test(normalized)) return null
      if (!code.includes('`')) return null
      const transformed = minifyGlslTemplatesInCode(code)
      return transformed ? { code: transformed, map: null } : null
    },
  }
}

/**
 * 构建期把 locales/zh-HK/*.json 裁剪为相对 locales/zh-TW/*.json 的增量差集，
 * 配合 shared/i18n.ts 中的 fallbackLng['zh-HK'] -> ['zh-TW', 'en'] 减少重复翻译体积，
 * 同时保持源码中的 zh-HK 语言包完整便于维护。
 */
function diffLocaleObject(
  target: Record<string, unknown>,
  fallback: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(target)) {
    if (!(key in fallback)) {
      result[key] = value
      continue
    }
    const baseValue = fallback[key]
    if (
      value &&
      baseValue &&
      typeof value === 'object' &&
      typeof baseValue === 'object' &&
      !Array.isArray(value) &&
      !Array.isArray(baseValue)
    ) {
      const nested = diffLocaleObject(
        value as Record<string, unknown>,
        baseValue as Record<string, unknown>,
      )
      if (Object.keys(nested).length > 0) result[key] = nested
      continue
    }
    if (JSON.stringify(value) !== JSON.stringify(baseValue)) {
      result[key] = value
    }
  }
  return result
}

const ZH_HK_LOCALE_RE = /(?:^|\/)locales\/zh-HK\/([^/]+\.json)$/

function pruneZhHkLocalePlugin(): Plugin {
  return {
    name: 'lemon-prune-zh-hk-locale',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      const cleanId = id.split('?')[0]!.replace(/\\/g, '/')
      const match = ZH_HK_LOCALE_RE.exec(cleanId)
      if (!match?.[1]) return null
      const twPath = path.join(PROJECT_ROOT, 'locales', 'zh-TW', match[1])
      if (!existsSync(twPath)) return null
      const hkJson = JSON.parse(code) as Record<string, unknown>
      const twJson = JSON.parse(readFileSync(twPath, 'utf8')) as Record<string, unknown>
      return {
        code: JSON.stringify(diffLocaleObject(hkJson, twJson)),
        map: null,
      }
    },
  }
}

const VUE_CORE_RE =
  /node_modules[\\/](?:vue|@vue|pinia|i18next|@vueuse|idb|webextension-polyfill)[\\/]/
const EP_LOCALE_RE = /node_modules[\\/]element-plus[\\/]es[\\/]locale[\\/]/
const EP_MODULE_RE = /node_modules[\\/]element-plus[\\/]/

/**
 * 合并多处复用的核心框架与 Element Plus 公共 chunk，减少空壳 style-*.js 和碎片化 CSS 带来的 ZIP 开销：
 * - vue-core 优先级高于 ep-common，避免 Element Plus 递归吞并 vue 导致 popup 被迫加载全量 EP JS/CSS；
 * - 语言包、WebDAV、动态壁纸、便签编辑器、莫奈 Worker、历史迁移与单页重型组件保持按需懒加载。
 */
function consolidateSharedChunksPlugin(): Plugin {
  return {
    name: 'lemon-consolidate-shared-chunks',
    apply: 'build',
    outputOptions(options) {
      if (options.format !== 'es' || options.codeSplitting === false) return null
      return {
        ...options,
        codeSplitting: {
          groups: [
            {
              name: 'vue-core',
              test: (id: string) => VUE_CORE_RE.test(id),
              minShareCount: 2,
              priority: 30,
            },
            {
              name: 'ep-common',
              test: (id: string) => EP_MODULE_RE.test(id) && !EP_LOCALE_RE.test(id),
              minShareCount: 2,
              priority: 20,
            },
          ],
        },
      }
    },
  }
}

export function createSharedVitePlugins({
  dts,
  platform,
}: {
  dts: boolean
  platform: 'extension' | 'web'
}): PluginOption[] {
  return [
    minifyWallpaperGlslPlugin(),
    pruneZhHkLocalePlugin(),
    consolidateSharedChunksPlugin(),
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
