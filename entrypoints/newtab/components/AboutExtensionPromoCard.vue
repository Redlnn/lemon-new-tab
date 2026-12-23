<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { ensureWebOnlyStyles, OFFICIAL_WEBSITE_URL } from '@newtab/shared/featureUnavailable'

void ensureWebOnlyStyles()
const { t } = useTranslation('web')
</script>

<template>
  <div class="about-extension-card">
    <div class="about-extension-card__title">{{ t('about.extensionPromo.title') }}</div>
    <p class="about-extension-card__desc">{{ t('about.extensionPromo.description') }}</p>
    <div class="about-extension-card__actions">
      <a
        class="about-extension-card__cta"
        :href="OFFICIAL_WEBSITE_URL"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ t('about.extensionPromo.website') }}
      </a>
    </div>
  </div>
</template>
