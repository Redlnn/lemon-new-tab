<script setup lang="ts">
import 'element-plus/theme-chalk/src/dialog.scss'
import '@newtab/styles/dialog.scss'
import { platformAsyncComponents } from '@platform/asyncComponents'
import { getAppName } from '@platform/runtime'
import { useLocale } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Chrome from '~icons/fa7-brands/chrome'
import Edge from '~icons/fa7-brands/edge'
import Firefox from '~icons/fa7-brands/firefox-browser'
import Github from '~icons/fa7-brands/github'
import CloseRound from '~icons/ic/round-close'
import HomeRound from '~icons/ic/round-home'

import { version } from '@/package.json'

import { isChinese } from '@/shared/i18n'
import { IS_WEB } from '@/shared/platform/capabilities'

import BiliBili from '@newtab/assets/bili_gray.svg?component'
import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import { OFFICIAL_WEBSITE_URL } from '@newtab/shared/featureUnavailable'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

const { t } = useTranslation()
const { t: tElement } = useLocale()
const { isComposing } = useImeAwareDialog()
const { aboutExtensionPromoCard: AboutExtensionPromoCard } = platformAsyncComponents
const appName = computed(() => (IS_WEB ? t('web:app.name') : getAppName()))
const year = new Date().getFullYear()

const opened = defineModel<boolean>({ required: true })

const socialLinks = computed(() => [
  {
    key: 'website',
    href: OFFICIAL_WEBSITE_URL,
    label: OFFICIAL_WEBSITE_URL.replace(/^https?:\/\//, ''),
    icon: HomeRound,
  },
  {
    key: 'chrome',
    href: 'https://chromewebstore.google.com/detail/bhbpmpflnpnkjanfgbjjhldccbckjohb',
    label: 'Chrome Web Store',
    icon: Chrome,
  },
  {
    key: 'edge',
    href: 'https://microsoftedge.microsoft.com/addons/detail/keikkgfgidagjlicckkangkfgnbdjdnh',
    label: 'Microsoft Edge Add-ons',
    icon: Edge,
  },
  {
    key: 'firefox',
    href: 'https://addons.mozilla.org/firefox/addon/lemon-new-tab/',
    label: 'Firefox Add-ons',
    icon: Firefox,
  },
  {
    key: 'github',
    href: 'https://github.com/Redlnn/lemon-new-tab/',
    label: 'GitHub',
    icon: Github,
  },
  ...(isChinese.value
    ? [
        {
          key: 'bilibili',
          href: 'https://space.bilibili.com/20858581',
          label: 'Bilibili',
          icon: BiliBili,
        },
      ]
    : []),
])
</script>

<template>
  <el-dialog
    v-model="opened"
    :width="IS_WEB ? 'min(360px, 90vw)' : 'min(320px, 90vw)'"
    class="about__dialog noselect"
    header-class="about-dialog__header"
    body-class="about-dialog__body"
    align-center
    :show-close="false"
    :draggable="!isOnlyTouchDevice"
    :close-on-press-escape="!isComposing"
  >
    <template #header="{ close }">
      <div
        role="button"
        tabindex="0"
        :aria-label="tElement('el.dialog.close')"
        class="base-dialog-close-btn about-dialog__close"
        @click="close"
        @keydown.enter="close"
        @keydown.space.prevent="close"
      >
        <CloseRound />
      </div>
    </template>

    <section class="about-card">
      <a
        class="about-card__icon-link"
        :href="OFFICIAL_WEBSITE_URL"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="appName"
      >
        <span class="about-card__icon" aria-hidden="true"></span>
      </a>

      <h1 class="about-card__name">
        <a
          class="about-card__name-link"
          :href="OFFICIAL_WEBSITE_URL"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ appName }}
        </a>
      </h1>

      <div class="about-card__version">v{{ version }}</div>

      <component :is="AboutExtensionPromoCard" v-if="IS_WEB && AboutExtensionPromoCard" />

      <div class="about-card__links">
        <a
          v-for="item in socialLinks"
          :key="item.key"
          class="about-card__link-btn"
          :href="item.href"
          target="_blank"
          rel="noopener noreferrer"
          :title="item.label"
          :aria-label="item.label"
        >
          <el-icon :size="18"><component :is="item.icon" /></el-icon>
        </a>
      </div>

      <div class="about-card__footer">
        <span>©&nbsp;{{ year }}&nbsp;</span>
        <a
          class="about-card__author"
          href="https://redlnn.top"
          target="_blank"
          rel="noopener noreferrer"
        >
          Red_lnn
        </a>
      </div>
    </section>
  </el-dialog>
</template>

<style lang="scss">
.about__dialog.el-dialog {
  --about-icon-background: var(--el-fill-color-blank);

  position: relative;
  padding: 0;
  overflow: hidden;
  background-color: var(--le-dialog-background, var(--le-dialog-surface-background));
  box-shadow: 0 0 15px 0 var(--le-bg-color-page-opacity-60);
  transition: background-color var(--el-transition-duration-fast) ease;

  &::before {
    position: absolute;
    inset: 0 0 auto;
    height: 140px;
    pointer-events: none;
    content: '';
    background: radial-gradient(
      ellipse 85% 90% at 50% 0%,
      color-mix(in oklab, var(--el-color-primary) 15%, transparent),
      transparent 75%
    );
  }
}

html.colorful .about__dialog.el-dialog {
  --about-icon-background: var(--le-colorful-surface-strong);
}

html.monet .about__dialog.el-dialog {
  --about-icon-background: var(--le-monet-icon-bg);
}

.about-dialog__header {
  position: absolute;
  inset: 0 0 auto;
  z-index: 2;
  height: 28px;
  padding: 0;
}

.about-dialog__close {
  top: 12px;
  right: 12px;
}

.about-dialog__body {
  position: relative;
  z-index: 1;
  padding: 50px 38px 32px;
}

.about-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.about-card__icon-link {
  display: inline-flex;
  border-radius: var(--le-radius-base);
  transition: transform var(--el-transition-duration-fast) ease;

  &:hover {
    transform: translateY(-2px) scale(1.03);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 3px;
  }
}

.about-card__icon {
  display: block;
  width: 60px;
  height: 60px;
  background-color: var(--about-icon-background);
  background-image: url('@/assets/icon.svg');
  background-repeat: no-repeat;
  background-position: center;
  background-size: 78%;
  border: 1px solid color-mix(in oklab, var(--el-border-color) 70%, transparent);
  border-radius: inherit;
  box-shadow: 0 8px 20px -6px color-mix(in oklab, var(--el-color-primary) 32%, transparent);
}

.about-card__name {
  margin: 12px 0 0;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--el-text-color-primary);
}

.about-card__name-link {
  color: inherit;
  text-decoration: none;
  border-radius: var(--le-radius-tiny);
  transition: color var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--el-color-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.about-card__version {
  padding: 2px 10px;
  margin-top: 6px;
  font-size: var(--el-font-size-extra-small);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
  color: var(--el-color-primary);
  background-color: color-mix(in oklab, var(--el-color-primary) 14%, transparent);
  border-radius: 999px;
}

.about-card__links {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px;
  justify-content: center;
  padding: 4px;
  margin-top: 10px;
  background-color: var(--le-dialog-control-background);
  border-radius: 999px;
  box-shadow: var(--el-box-shadow-light);
  transition: background-color var(--el-transition-duration-fast) ease;
}

.about-card__link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--el-text-color-regular);
  text-decoration: none;
  border-radius: 50%;
  transition:
    color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease,
    transform var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--el-color-primary);
    background-color: color-mix(in oklab, var(--el-color-primary) 16%, transparent);
  }

  &:active {
    transform: scale(0.92);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 1px;
  }
}

.about-card__footer {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 14px;
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-secondary);
}

.about-card__author {
  color: inherit;
  text-decoration: none;
  border-radius: var(--le-radius-tiny);
  transition: color var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--el-color-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}
</style>
