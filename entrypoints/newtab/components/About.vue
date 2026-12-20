<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import Chrome from '~icons/fa7-brands/chrome'
import Edge from '~icons/fa7-brands/edge'
import Firefox from '~icons/fa7-brands/firefox-browser'
import Github from '~icons/fa7-brands/github'

import { getAppName } from '@platform/runtime'

import { version } from '@/package.json'

import BiliBili from '@newtab/assets/bili_gray.svg?component'
import BaseDialog from '@newtab/components/BaseDialog.vue'
import { ensureWebOnlyStyles } from '@newtab/shared/featureUnavailable'

const { t } = useTranslation()
const isWeb = __LEMON_IS_WEB__
if (isWeb) void ensureWebOnlyStyles()
const appName = computed(() => (isWeb ? t('app.name') : getAppName()))
const year = new Date().getFullYear()

const opened = defineModel<boolean>({ required: true })
</script>

<template>
  <base-dialog v-model="opened" container-class="about__dialog noselect">
    <section>
      <div class="ext-icon">
        <a href="https://lemon.redlnn.top" target="_blank" rel="noopener noreferrer">
          <div class="ext-icon__container"></div>
        </a>
      </div>
      <h1 class="ext-name">{{ appName }}</h1>
      <div class="ext-version">{{ version }}</div>
      <div class="copyright">
        ©&nbsp;{{ year }}&nbsp;
        <el-link underline="never" href="https://redlnn.top"> Red_lnn </el-link>
      </div>
      <div v-if="isWeb" class="about-extension-card">
        <div class="about-extension-card__title">{{ t('about.extensionPromo.title') }}</div>
        <p class="about-extension-card__desc">{{ t('about.extensionPromo.description') }}</p>
        <div class="about-extension-card__actions">
          <a
            class="about-extension-card__cta"
            href="https://lemon.redlnn.top"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ t('about.extensionPromo.website') }}
          </a>
        </div>
      </div>
      <el-space class="ext-links" :size="12">
        <el-link
          :underline="'never'"
          target="_blank"
          href="https://chromewebstore.google.com/detail/bhbpmpflnpnkjanfgbjjhldccbckjohb"
        >
          <el-icon :size="20"><Chrome /></el-icon>
        </el-link>
        <el-link
          :underline="'never'"
          target="_blank"
          href="https://microsoftedge.microsoft.com/addons/detail/keikkgfgidagjlicckkangkfgnbdjdnh"
        >
          <el-icon :size="20"><Edge /></el-icon>
        </el-link>
        <el-link
          :underline="'never'"
          target="_blank"
          href="https://addons.mozilla.org/firefox/addon/lemon-new-tab/"
        >
          <el-icon :size="20"><Firefox /></el-icon>
        </el-link>
        <el-link underline="never" target="_blank" href="https://github.com/Redlnn/lemon-new-tab/">
          <el-icon :size="20"><Github /></el-icon>
        </el-link>
        <el-link :underline="'never'" target="_blank" href="https://space.bilibili.com/20858581">
          <el-icon :size="20"><bili-bili /></el-icon>
        </el-link>
      </el-space>
    </section>
  </base-dialog>
</template>

<style lang="scss">
.about__dialog {
  --about-icon-background: var(--el-fill-color-extra-light);

  .ext-icon {
    width: 100%;

    &__container {
      width: 55px;
      height: 55px;
      margin: 0 auto;
      background-color: var(--about-icon-background);
      background-image: url('@/assets/icon.svg');
      background-repeat: no-repeat;
      background-position: center;
      background-size: 80%;
      border: var(--el-border);
      border-radius: var(--le-radius-surface);
    }
  }

  .ext-name {
    font-size: var(--el-font-size-large);
    text-align: center;
  }

  .ext-version {
    width: min-content;
    padding: 3px 8px;
    margin: 0 auto;
    margin-bottom: 18px;
    font-size: var(--el-font-size-small);
    color: var(--el-color-primary);
    background-color: color-mix(in oklch, var(--el-color-primary-light-8), transparent 10%);
    border-radius: var(--le-radius-tiny);
  }

  .ext-links {
    display: flex;
    justify-content: center;
    margin: 18px 0;
  }

  .copyright {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);

    .el-link:not(:hover) {
      color: inherit;
    }
  }
}

html.colorful .about__dialog {
  --about-icon-background: var(--el-color-primary-light-8);
}
</style>
