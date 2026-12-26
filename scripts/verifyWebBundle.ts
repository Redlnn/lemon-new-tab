import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB_OUT_DIR = fileURLToPath(new URL('../.output/web', import.meta.url))

const FORBIDDEN_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'webextension-polyfill', regex: /\bwebextension-polyfill\b/ },
  { label: 'wxt/browser', regex: /\bwxt\/browser\b/ },
  { label: '#imports', regex: /['"]#imports['"]/ },
  { label: 'chrome.runtime', regex: /\bchrome\.runtime\b/ },
  { label: 'chrome.storage', regex: /\bchrome\.storage\b/ },
  { label: 'browser.runtime', regex: /\bbrowser\.runtime\b/ },
  { label: 'browser.bookmarks', regex: /\bbrowser\.bookmarks\b/ },
  { label: 'browser.topSites', regex: /\bbrowser\.topSites\b/ },
  { label: 'browser.history', regex: /\bbrowser\.history\b/ },
  { label: 'browser.permissions', regex: /\bbrowser\.permissions\b/ },
  { label: 'browser.windows', regex: /\bbrowser\.windows\b/ },
  { label: 'browser.tabs', regex: /\bbrowser\.tabs\b/ },
  { label: 'browser.storage', regex: /\bbrowser\.storage\b/ },
  { label: 'browser.extension', regex: /\bbrowser\.extension\b/ },
  { label: 'browser.i18n', regex: /\bbrowser\.i18n\b/ },
  { label: 'browser.webRequest', regex: /\bbrowser\.webRequest\b/ },
  { label: 'browser.alarms', regex: /\bbrowser\.alarms\b/ },
  { label: '/_favicon/', regex: /\/_favicon\// },
  { label: 'dev-worker-bootstrap.js', regex: /dev-worker-bootstrap\.js/ },
  { label: 'bookmark.worker', regex: /bookmark\.worker/ },
  // 混淆后不会改名的扩展运行时特征字符串
  { label: 'webdav-sync:', regex: /webdav-sync:/ },
  { label: 'bookmark-cache:', regex: /bookmark-cache:/ },
  { label: 'extensionUpdateNotice', regex: /\bextensionUpdateNotice\b/ },
  { label: 'isAllowedIncognitoAccess', regex: /\bisAllowedIncognitoAccess\b/ },
  { label: 'onBeforeRedirect', regex: /\bonBeforeRedirect\b/ },
  { label: 'chrome-extension://', regex: /chrome-extension:\/\// },
  { label: 'moz-extension://', regex: /moz-extension:\/\// },
  { label: 'HPImageArchive', regex: /\bHPImageArchive\b/ },
  { label: 'v2.jinrishici.com', regex: /v2\.jinrishici\.com/ },
  { label: 'v1.hitokoto.cn', regex: /v1\.hitokoto\.cn/ },
]

function walkFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      results.push(...walkFiles(full))
    } else {
      results.push(full)
    }
  }
  return results
}

function main() {
  if (!existsSync(WEB_OUT_DIR)) {
    throw new Error(`Web build directory not found: ${WEB_OUT_DIR}`)
  }

  const indexHtmlPath = path.join(WEB_OUT_DIR, 'index.html')
  if (!existsSync(indexHtmlPath)) {
    throw new Error(`Web entry HTML not found: ${indexHtmlPath}`)
  }

  if (existsSync(path.join(WEB_OUT_DIR, '_locales'))) {
    throw new Error('Web build output must not include extension _locales directory')
  }

  const indexHtml = readFileSync(indexHtmlPath, 'utf8')
  if (!/<title>[^<]+<\/title>/i.test(indexHtml)) {
    throw new Error('Web entry HTML must include a non-empty <title>')
  }
  if (!/<link\s+rel="modulepreload"/i.test(indexHtml)) {
    throw new Error('Web entry HTML must include modulepreload hints for startup chunks')
  }
  if (!/<link\s+rel="preload"\s+as="style"/i.test(indexHtml)) {
    throw new Error('Web entry HTML must include style preload hints for startup CSS')
  }
  if (!existsSync(path.join(WEB_OUT_DIR, 'sw.js'))) {
    throw new Error('Web build output must include sw.js')
  }

  const files = walkFiles(WEB_OUT_DIR)
  const violations: string[] = []
  const relativeFiles = files.map((file) => path.relative(WEB_OUT_DIR, file).replace(/\\/g, '/'))

  if (!relativeFiles.some((rel) => /assets\/newtab-.*\.js$/.test(rel))) {
    violations.push(
      'index: missing bundled i18n newtab locale chunks (check Vite root / glob paths)',
    )
  }
  if (!relativeFiles.some((rel) => /assets\/web-.*\.js$/.test(rel))) {
    violations.push('index: missing bundled i18n web locale chunks (check shared/i18n.ts glob)')
  }
  if (relativeFiles.some((rel) => /assets\/popup-.*\.js$/.test(rel))) {
    violations.push('index: web build must not bundle extension popup locale chunks')
  }
  if (!relativeFiles.some((rel) => /assets\/zh-cn-.*\.js$/i.test(rel))) {
    violations.push('index: missing bundled Element Plus / dayjs locale chunks')
  }

  for (const file of files) {
    const rel = path.relative(WEB_OUT_DIR, file).replace(/\\/g, '/')
    if (rel.includes('bookmark.worker')) {
      violations.push(`${rel}: forbidden extension worker file`)
    }
    if (!/\.(?:js|mjs|html|css)$/i.test(file)) continue
    const content = readFileSync(file, 'utf8')
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.regex.test(content)) {
        violations.push(`${rel}: matched forbidden symbol "${pattern.label}"`)
      }
    }
  }

  if (violations.length > 0) {
    throw new Error(
      `Web bundle gate failed with ${violations.length} violation(s):\n- ${violations.join('\n- ')}`,
    )
  }

  console.log(`[verify:web] Passed (${files.length} files scanned, 0 extension runtime symbols).`)
}

main()
