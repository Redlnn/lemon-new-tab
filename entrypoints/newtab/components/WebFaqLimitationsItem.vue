<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

const { t } = useTranslation('web')
</script>

<template>
  <div class="faq-item">
    <div class="faq-item__title">{{ t('faq.webLimitations.title') }}</div>
    <div class="markdown-body">
      <p>{{ t('faq.webLimitations.content.intro') }}</p>
      <p>{{ t('faq.webLimitations.content.extensionTip') }}</p>
    </div>
  </div>
</template>
