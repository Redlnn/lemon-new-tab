<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import OpenInNewRound from '~icons/ic/round-open-in-new'

import { version } from '@/package.json'

import { isChinese } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'

import BaseDialog from '@newtab/components/BaseDialog.vue'
import { defineTrackedAsyncComponent } from '@newtab/shared/asyncProgress'

const { t } = useTranslation()
const settings = useSettingsStore()

const opened = defineModel<boolean>({ required: true })

const ChangelogZh = defineTrackedAsyncComponent(() => import('@/docs/CHANGELOG.md'))
const ChangelogEn = defineTrackedAsyncComponent(() => import('@/docs/CHANGELOG_en.md'))

function handleClose() {
  settings.pluginVersion = version
  settings.readChangeLog = true
}
</script>

<template>
  <base-dialog
    v-model="opened"
    :title="t('changelog.title')"
    width="620px"
    container-class="changelog__dialog"
    @closed="handleClose"
  >
    <template #title-extra>
      <span class="changelog-version-pill">v{{ version }}</span>
    </template>

    <div class="changelog-content">
      <component :is="isChinese ? ChangelogZh : ChangelogEn" class="changelog-markdown" />

      <section class="changelog-archive">
        <div class="changelog-archive__header">
          <span class="changelog-archive__title">{{ t('changelog.otherVersions.title') }}</span>
          <p class="changelog-archive__desc">{{ t('changelog.otherVersions.description') }}</p>
        </div>
        <div class="changelog-archive__links">
          <a
            class="changelog-archive__link"
            href="https://github.com/Redlnn/lemon-new-tab/blob/master/docs/CHANGELOG.md"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>{{ t('changelog.otherVersions.linkZhCN') }}</span>
            <OpenInNewRound class="changelog-archive__link-icon" aria-hidden="true" />
          </a>
          <a
            class="changelog-archive__link"
            href="https://github.com/Redlnn/lemon-new-tab/blob/master/docs/CHANGELOG_en.md"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>{{ t('changelog.otherVersions.linkEn') }}</span>
            <OpenInNewRound class="changelog-archive__link-icon" aria-hidden="true" />
          </a>
        </div>
      </section>
    </div>
  </base-dialog>
</template>

<style lang="scss">
.changelog__dialog {
  --changelog-card-border: color-mix(in oklab, var(--el-border-color) 52%, transparent);
  --changelog-feat-color: var(--el-color-primary-dark-2);
  --changelog-feat-bg: color-mix(in oklab, var(--el-color-primary) 13%, transparent);
  --changelog-improve-color: #b45309;
  --changelog-improve-bg: color-mix(in oklab, #f59e0b 14%, transparent);
  --changelog-fix-color: #15803d;
  --changelog-fix-bg: color-mix(in oklab, #22c55e 14%, transparent);
}

html.dark .changelog__dialog {
  --changelog-feat-color: var(--el-color-primary-light-3);
  --changelog-improve-color: #fbbf24;
  --changelog-improve-bg: color-mix(in oklab, #f59e0b 18%, transparent);
  --changelog-fix-color: #4ade80;
  --changelog-fix-bg: color-mix(in oklab, #22c55e 18%, transparent);
}

.changelog-version-pill {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  font-size: var(--el-font-size-extra-small);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--changelog-feat-color);
  background-color: var(--changelog-feat-bg);
  border-radius: 999px;
}

.changelog-content {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 16px;
}

.changelog-markdown {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--el-text-color-primary);
  overflow-wrap: break-word;

  a {
    color: var(--el-color-primary-dark-2);
    text-decoration: none;
    border-radius: var(--le-radius-micro);
    transition: color var(--el-transition-duration-fast) ease;

    html.dark & {
      color: var(--el-color-primary-light-3);
    }

    &:hover {
      text-decoration: underline;
    }

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 2px;
    }
  }

  p {
    margin: 0 0 10px;
    color: var(--el-text-color-regular);

    &:last-child {
      margin-bottom: 0;
    }
  }

  strong {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  code {
    padding: 1px 6px;
    font-family:
      ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;
    font-size: 0.88em;
    color: var(--el-text-color-primary);
    background-color: color-mix(in oklab, var(--el-fill-color-darker) 55%, transparent);
    border-radius: var(--le-radius-tiny);
  }

  ul,
  ol {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-left: 1.15em;
    margin: 0 0 14px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  li {
    color: var(--el-text-color-regular);

    &::marker {
      color: var(--el-text-color-placeholder);
    }

    > p {
      margin-bottom: 4px;

      &:last-child {
        margin-bottom: 0;
      }
    }
  }

  blockquote {
    position: relative;
    padding: 8px 12px 8px 15px;
    margin: 8px 0 4px;
    overflow: hidden;
    font-size: var(--el-font-size-extra-small);
    line-height: 1.55;
    color: var(--el-text-color-secondary);
    background-color: color-mix(in oklab, var(--el-fill-color) 65%, transparent);
    border-radius: var(--le-radius-small);

    &::before {
      position: absolute;
      inset: 0 auto 0 0;
      width: 3px;
      content: '';
      background-color: color-mix(in oklab, var(--el-color-primary) 60%, transparent);
    }

    > p {
      margin: 0;
      color: inherit;
    }
  }
}

.changelog-preamble {
  padding: 0 2px;
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-secondary);

  blockquote {
    padding: 0;
    margin: 0;
    background-color: transparent;
    border-radius: 0;

    &::before {
      display: none;
    }
  }
}

.changelog-entry {
  padding: 18px 20px;
  background-color: var(--le-dialog-card-background);
  border: 1px solid var(--changelog-card-border);
  border-radius: var(--le-radius-surface);

  @media (width <= 500px) {
    padding: 14px 16px;
  }

  &--notice {
    position: relative;
    padding-left: 22px;
    overflow: hidden;
    background-color: color-mix(
      in oklab,
      var(--el-color-primary) 8%,
      var(--le-dialog-card-background)
    );
    border-color: color-mix(in oklab, var(--el-color-primary) 30%, var(--changelog-card-border));

    &::before {
      position: absolute;
      inset: 0 auto 0 0;
      width: 4px;
      content: '';
      background-color: var(--el-color-primary);
    }

    @media (width <= 500px) {
      padding-left: 18px;
    }
  }

  &--latest {
    border-color: color-mix(in oklab, var(--el-color-primary) 55%, var(--changelog-card-border));
  }
}

.changelog-entry__header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  margin: 0 0 14px;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--el-text-color-primary);
  border-bottom: 1px solid color-mix(in oklab, var(--el-border-color) 55%, transparent);

  &--notice {
    padding-bottom: 0;
    margin-bottom: 10px;
    border-bottom: none;
  }
}

.changelog-entry__version {
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
}

.changelog-entry__date {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  font-size: var(--el-font-size-extra-small);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
  background-color: color-mix(in oklab, var(--el-fill-color-darker) 48%, transparent);
  border-radius: 999px;
}

.changelog-group-title {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  margin: 14px 0 10px;
  font-size: var(--el-font-size-extra-small);
  font-weight: 600;
  line-height: 1;
  color: var(--el-text-color-primary);
  background-color: color-mix(in oklab, var(--el-fill-color-darker) 52%, transparent);
  border-radius: 999px;

  .changelog-entry__header + & {
    margin-top: 0;
  }

  &--feat {
    color: var(--changelog-feat-color);
    background-color: var(--changelog-feat-bg);
  }

  &--improve {
    color: var(--changelog-improve-color);
    background-color: var(--changelog-improve-bg);
  }

  &--fix {
    color: var(--changelog-fix-color);
    background-color: var(--changelog-fix-bg);
  }
}

.changelog-tag {
  display: inline-block;
  padding: 1px 6px;
  margin-right: 6px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.45;
  vertical-align: 0.04em;
  color: var(--el-text-color-secondary);
  background-color: color-mix(in oklab, var(--el-fill-color-darker) 48%, transparent);
  border-radius: var(--le-radius-tiny);
}

.changelog-archive {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  background-color: color-mix(in oklab, var(--le-dialog-card-background) 70%, transparent);
  border: 1px dashed color-mix(in oklab, var(--el-border-color) 85%, transparent);
  border-radius: var(--le-radius-surface);
}

.changelog-archive__header {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.changelog-archive__title {
  font-size: var(--el-font-size-base);
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.changelog-archive__desc {
  margin: 0;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.changelog-archive__links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.changelog-archive__link {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  font-size: var(--el-font-size-extra-small);
  font-weight: 500;
  color: var(--el-text-color-primary);
  text-decoration: none;
  background-color: var(--le-dialog-control-background);
  border: 1px solid var(--changelog-card-border);
  border-radius: 999px;
  transition:
    color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--changelog-feat-color);
    background-color: var(--changelog-feat-bg);
    border-color: color-mix(in oklab, var(--el-color-primary) 50%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.changelog-archive__link-icon {
  flex-shrink: 0;
  width: 13px;
  height: 13px;
  opacity: 0.75;
}
</style>
