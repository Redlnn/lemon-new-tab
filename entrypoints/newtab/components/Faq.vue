<script setup lang="ts">
import { platformAsyncComponents } from '@platform/asyncComponents'
import { TranslationComponent as i18next, useTranslation } from 'i18next-vue'
import Github from '~icons/fa7-brands/github'
import ContentCopyRound from '~icons/ic/round-content-copy'
import EmailRound from '~icons/ic/round-email'
import OpenInNewRound from '~icons/ic/round-open-in-new'

import { CAP_TOP_SITES, CAP_WEBDAV_SYNC, IS_WEB } from '@/shared/platform/capabilities'

import BaseDialog from '@newtab/components/BaseDialog.vue'

const opened = defineModel<boolean>({ required: true })
const { webFaqLimitationsItem: WebFaqLimitationsItem } = platformAsyncComponents

const { t } = useTranslation('faq')

function handleEmailClick() {
  navigator.clipboard.writeText('lemon@redlnn.top')
  ElMessage.success(t('help.emailCopied'))
}
</script>

<template>
  <base-dialog
    v-model="opened"
    :title="t('newtab:menu.help')"
    width="600px"
    container-class="faq__dialog"
  >
    <div class="faq-body">
      <section class="faq-section noselect">
        <div class="faq-section__header">
          <span class="faq-section__title">{{ t('help.title') }}</span>
        </div>
        <div class="faq-contact-grid">
          <a
            class="faq-contact-card"
            href="https://github.com/Redlnn/lemon-new-tab/issues/new"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span class="faq-contact-card__icon" aria-hidden="true">
              <Github />
            </span>
            <span class="faq-contact-card__meta">
              <span class="faq-contact-card__name">{{ t('help.github') }}</span>
              <span class="faq-contact-card__sub">Redlnn/lemon-new-tab</span>
            </span>
            <OpenInNewRound class="faq-contact-card__action" aria-hidden="true" />
          </a>

          <button type="button" class="faq-contact-card" @click="handleEmailClick">
            <span class="faq-contact-card__icon" aria-hidden="true">
              <EmailRound />
            </span>
            <span class="faq-contact-card__meta">
              <span class="faq-contact-card__name">{{ t('help.email') }}</span>
              <span class="faq-contact-card__sub">lemon@redlnn.top</span>
            </span>
            <ContentCopyRound class="faq-contact-card__action" aria-hidden="true" />
          </button>
        </div>
      </section>

      <section class="faq-section">
        <div class="faq-section__header noselect">
          <span class="faq-section__title">{{ t('title') }}</span>
          <span class="faq-section__subtitle">{{ t('subtitle') }}</span>
        </div>

        <div class="faq-list">
          <component :is="WebFaqLimitationsItem" v-if="IS_WEB && WebFaqLimitationsItem" />

          <details v-if="!IS_WEB" class="faq-item" open>
            <summary class="faq-item__summary">
              <span class="faq-item__title">{{ t('ext:faq.activateSearch.title') }}</span>
              <i class="faq-item__chevron" aria-hidden="true"></i>
            </summary>
            <div class="faq-item__body">
              <p>{{ t('ext:faq.activateSearch.content.intro') }}</p>
              <ul>
                <li>
                  <i18next :translation="t('ext:faq.activateSearch.content.chrome')">
                    <template #key>
                      <kbd class="faq-kbd">Tab</kbd>
                    </template>
                  </i18next>
                </li>
                <li>
                  <i18next :translation="t('ext:faq.activateSearch.content.firefox')">
                    <template #key>
                      <kbd class="faq-kbd">Tab</kbd>
                    </template>
                  </i18next>
                </li>
              </ul>
            </div>
          </details>

          <details class="faq-item">
            <summary class="faq-item__summary">
              <span class="faq-item__title">{{ t('items.performance.title') }}</span>
              <i class="faq-item__chevron" aria-hidden="true"></i>
            </summary>
            <div class="faq-item__body">
              <ul>
                <li>{{ t('items.performance.content.item1') }}</li>
                <li>{{ t('items.performance.content.item2') }}</li>
              </ul>
            </div>
          </details>

          <details v-if="CAP_TOP_SITES" class="faq-item">
            <summary class="faq-item__summary">
              <span class="faq-item__title">{{ t('ext:faq.restoreQuickLinks.title') }}</span>
              <i class="faq-item__chevron" aria-hidden="true"></i>
            </summary>
            <div class="faq-item__body">
              <p>{{ t('ext:faq.restoreQuickLinks.content') }}</p>
            </div>
          </details>

          <details v-if="!IS_WEB" class="faq-item">
            <summary class="faq-item__summary">
              <span class="faq-item__title">{{ t('ext:faq.chromeFooter.title') }}</span>
              <i class="faq-item__chevron" aria-hidden="true"></i>
            </summary>
            <div class="faq-item__body">
              <p>{{ t('ext:faq.chromeFooter.content.reason') }}</p>
              <p>{{ t('ext:faq.chromeFooter.content.step') }}</p>
              <p>
                {{ t('ext:faq.chromeFooter.content.reference') }}
                <a
                  href="https://github.com/Redlnn/lemon-new-tab/issues/30"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ t('ext:faq.chromeFooter.content.githubIssue') }}
                </a>
              </p>
            </div>
          </details>

          <details v-if="CAP_WEBDAV_SYNC" class="faq-item">
            <summary class="faq-item__summary">
              <span class="faq-item__title">{{ t('ext:faq.webdavProxy.title') }}</span>
              <i class="faq-item__chevron" aria-hidden="true"></i>
            </summary>
            <div class="faq-item__body">
              <p>{{ t('ext:faq.webdavProxy.content.reason') }}</p>
              <p>{{ t('ext:faq.webdavProxy.content.solution') }}</p>
            </div>
          </details>
        </div>
      </section>
    </div>
  </base-dialog>
</template>

<style lang="scss">
.faq__dialog {
  --faq-card-border: color-mix(in oklch, var(--el-border-color) 52%, transparent);
  --faq-card-hover-bg: color-mix(
    in oklch,
    var(--el-color-primary) 5%,
    var(--le-dialog-card-background)
  );
  --faq-card-hover-border: color-mix(in oklch, var(--el-color-primary) 42%, var(--el-border-color));
  --faq-icon-bg: color-mix(in oklch, var(--el-color-primary) 13%, transparent);
  --faq-icon-color: var(--el-color-primary-dark-2);
}

html.dark .faq__dialog {
  --faq-icon-color: var(--el-color-primary-light-3);
}

.faq-body {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 16px;
}

.faq-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.faq-section__header {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: baseline;
  justify-content: space-between;
  padding-inline: 2px;
}

.faq-section__title {
  font-size: var(--el-font-size-small);
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.faq-section__subtitle {
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-placeholder);
}

.faq-contact-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (width <= 500px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.faq-contact-card {
  display: flex;
  gap: 11px;
  align-items: center;
  min-width: 0;
  padding: 11px 13px;
  font-family: inherit;
  color: var(--el-text-color-primary);
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  background-color: var(--le-dialog-card-background);
  border: 1px solid var(--faq-card-border);
  border-radius: var(--le-radius-surface);
  transition:
    background-color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    transform var(--el-transition-duration-fast) ease;

  &:hover {
    background-color: var(--faq-card-hover-bg);
    border-color: var(--faq-card-hover-border);
    transform: translateY(-1px);
  }

  &:active {
    transform: scale(0.985);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.faq-contact-card__icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  font-size: 18px;
  color: var(--faq-icon-color);
  background-color: var(--faq-icon-bg);
  border-radius: var(--le-radius-inner);
}

.faq-contact-card__meta {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.faq-contact-card__name {
  font-size: var(--el-font-size-base);
  font-weight: 600;
  line-height: 1.3;
  color: var(--el-text-color-primary);
}

.faq-contact-card__sub {
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.3;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.faq-contact-card__action {
  flex-shrink: 0;
  width: 15px;
  height: 15px;
  color: var(--el-text-color-placeholder);
  transition: color var(--el-transition-duration-fast) ease;

  .faq-contact-card:hover & {
    color: var(--faq-icon-color);
  }
}

.faq-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.faq-item {
  background-color: var(--le-dialog-card-background);
  border-radius: var(--le-radius-surface);

  &::details-content {
    display: grid;
    grid-template-rows: 0fr;
    overflow: hidden;
    opacity: 0;
    transition:
      grid-template-rows var(--el-transition-duration) ease,
      opacity var(--el-transition-duration) ease,
      content-visibility var(--el-transition-duration) allow-discrete;
  }

  &[open]::details-content {
    grid-template-rows: 1fr;
    opacity: 1;
  }
}

.faq-item__summary {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 18px 20px;
  cursor: pointer;
  user-select: none;
  list-style: none;
  border-radius: var(--le-radius-surface);

  &::-webkit-details-marker {
    display: none;
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }
}

.faq-item__title {
  font-size: var(--el-font-size-base);
  font-weight: 600;
  line-height: 1.45;
  color: var(--el-text-color-primary);
}

.faq-item__chevron {
  display: block;
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  margin-right: 2px;
  color: var(--el-text-color-secondary);
  border-right: 1.5px solid currentcolor;
  border-bottom: 1.5px solid currentcolor;
  transform: translateY(-2px) rotate(45deg);
  transition:
    transform var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease;

  .faq-item[open] & {
    color: var(--el-color-primary);
    transform: translateY(2px) rotate(225deg);
  }
}

.faq-item__body {
  min-width: 0;
  min-height: 0;
  padding: 0 20px;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.65;
  color: var(--el-text-color-regular);
  overflow-wrap: break-word;
  transition: padding-bottom var(--el-transition-duration) ease;

  .faq-item[open] & {
    padding-bottom: 18px;
  }

  p {
    margin: 0 0 8px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-left: 1.2em;
    margin: 0 0 8px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  li::marker {
    color: var(--el-text-color-placeholder);
  }

  a {
    font-weight: 500;
    color: var(--faq-icon-color);
    text-decoration: none;
    border-radius: var(--le-radius-micro);

    &:hover {
      text-decoration: underline;
    }

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 2px;
    }
  }
}

.faq-kbd {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  margin-inline: 2px;
  font-family:
    ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  vertical-align: 0.05em;
  color: var(--el-text-color-primary);
  background-color: var(--le-dialog-control-background);
  border: 1px solid color-mix(in oklch, var(--el-border-color) 85%, transparent);
  border-bottom-width: 2px;
  border-radius: var(--le-radius-tiny);
}

@media (prefers-reduced-motion: reduce) {
  .faq-contact-card,
  .faq-item::details-content,
  .faq-item__body,
  .faq-item__chevron {
    transition: none;
  }

  .faq-contact-card:hover,
  .faq-contact-card:active {
    transform: none;
  }
}
</style>
