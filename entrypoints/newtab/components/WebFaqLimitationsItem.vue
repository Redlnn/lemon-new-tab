<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

const { t } = useTranslation('web')
</script>

<template>
  <details class="faq-item" open>
    <summary class="faq-item__summary">
      <span class="faq-item__title">{{ t('faq.webLimitations.title') }}</span>
      <i class="faq-item__chevron" aria-hidden="true"></i>
    </summary>
    <div class="faq-item__body">
      <p>{{ t('faq.webLimitations.content.intro') }}</p>
      <p>{{ t('faq.webLimitations.content.extensionTip') }}</p>
    </div>
  </details>
  <details class="faq-item">
    <summary class="faq-item__summary">
      <span class="faq-item__title">{{ t('faq.webLoading.title') }}</span>
      <i class="faq-item__chevron" aria-hidden="true"></i>
    </summary>
    <div class="faq-item__body">
      <p>{{ t('faq.webLoading.content.reason') }}</p>
      <p>{{ t('faq.webLoading.content.after') }}</p>
      <p>{{ t('faq.webLoading.content.tip') }}</p>
    </div>
  </details>
</template>
