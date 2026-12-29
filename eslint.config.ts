import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import skipFormatting from 'eslint-config-prettier/flat'
import pluginOxlint from 'eslint-plugin-oxlint'
import pluginVue from 'eslint-plugin-vue'
import { globalIgnores } from 'eslint/config'

// To allow more languages other than `ts` in `.vue` files, uncomment the following lines:
// import { configureVueProject } from '@vue/eslint-config-typescript'
// configureVueProject({ scriptLangs: ['ts', 'tsx'] })
// More info at https://github.com/vuejs/eslint-config-typescript/#advanced-setup

export default defineConfigWithVueTs(
  {
    name: 'app/files-to-lint',
    files: ['**/*.{ts,mts,tsx,vue,js,cjs,mjs,jsx}'],
  },

  globalIgnores([
    '**/auto-imports.d.ts',
    '**/components.d.ts',
    '**/.output/*',
    '**/.wxt/*',
    '**/temp/*',
    '**/tmp/*',
  ]),

  ...pluginVue.configs['flat/essential'],
  vueTsConfigs.recommended,

  ...pluginOxlint.buildFromOxlintConfigFile('.oxlintrc.json'),

  {
    name: 'app/overrides',
    rules: {
      'no-var': 'error',
      '@typescript-eslint/no-unused-vars': 'warn',
      'prefer-const': 'error',
      'prefer-rest-params': 'error',
      'prefer-spread': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'TSAsExpression[expression.type="TSAsExpression"][expression.typeAnnotation.type="TSUnknownKeyword"]',
          message: 'Avoid double-casting via `as unknown as`; use type guards or narrower types.',
        },
        {
          selector: ':matches(BlockStatement, SwitchCase) > FunctionDeclaration',
          message:
            'Avoid function declarations inside blocks; use a const function expression instead.',
        },
      ],
      'vue/multi-word-component-names': 'off',
    },
  },
  {
    name: 'app/platform-boundary',
    files: ['shared/**/*.{ts,vue}', 'entrypoints/newtab/**/*.{ts,vue}'],
    ignores: [
      'shared/platform/contract.ts',
      'shared/platform/extension/**',
      'shared/platform/web/**',
      'shared/bookmarks/**',
      'shared/extensionUpdate.ts',
      'shared/webdavSync/bridge.ts',
      'shared/webdavSync/browserSetup.ts',
      'shared/webdavSync/browserVault.ts',
      'shared/webdavSync/notifications.ts',
      'shared/webdavSync/permissions.ts',
      'entrypoints/newtab/components/Bookmark/**',
      'entrypoints/newtab/components/PermissionDialog.vue',
    ],
    rules: {
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'wxt/browser', allowTypeImports: true },
            { name: 'wxt/utils/storage', allowTypeImports: true },
            { name: '#imports', allowTypeImports: true },
            { name: 'webextension-polyfill', allowTypeImports: true },
          ],
          patterns: [
            {
              group: ['@/shared/platform/extension/*', '@/shared/platform/web/*'],
              message:
                'Use @platform/* or @/shared/platform/capabilities instead of importing a concrete platform implementation directly.',
            },
          ],
        },
      ],
    },
  },
  {
    name: 'app/extension-direct-platform-boundary',
    files: [
      'entrypoints/background/**/*.{ts,vue}',
      'entrypoints/popup/**/*.{ts,vue}',
      'shared/bookmarks/**/*.{ts,vue}',
      'shared/extensionUpdate.ts',
      'shared/webdavSync/bridge.ts',
      'shared/webdavSync/browserSetup.ts',
      'shared/webdavSync/browserVault.ts',
      'shared/webdavSync/notifications.ts',
      'shared/webdavSync/permissions.ts',
      'entrypoints/newtab/components/Bookmark/**/*.{ts,vue}',
      'entrypoints/newtab/components/PermissionDialog.vue',
    ],
    rules: {
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/shared/platform/extension/*', '@/shared/platform/web/*'],
              message:
                'Use @platform/* or @/shared/platform/capabilities instead of importing a concrete platform implementation directly.',
            },
          ],
        },
      ],
    },
  },
  {
    name: 'app/web-platform-boundary',
    files: ['shared/platform/web/**/*.{ts,vue}'],
    rules: {
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            'wxt/browser',
            'wxt/utils/storage',
            '#imports',
            'webextension-polyfill',
            '@/shared/extensionUpdate',
          ],
          patterns: [
            '../extension/*',
            '@/shared/platform/extension/*',
            '@/shared/bookmarks/*',
            '@/shared/webdavSync/bridge*',
            '@/shared/webdavSync/browserSetup*',
            '@/shared/webdavSync/browserVault*',
            '@/shared/webdavSync/notifications*',
            '@/shared/webdavSync/permissions*',
          ],
        },
      ],
    },
  },
  {
    name: 'app/overrides-js',
    files: ['**/*.js', '**/*.cjs', '**/*.mjs', '**/*.cjx'],
    rules: {
      '@typescript-eslint/no-var-requires': 'warn',
    },
  },

  skipFormatting,
)
