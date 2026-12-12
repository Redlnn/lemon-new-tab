<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import type { StyleValue } from 'vue'

import { useTranslation } from 'i18next-vue'
import ChevronLeft20Filled from '~icons/fluent/chevron-left-20-filled'
import ChevronRight20Filled from '~icons/fluent/chevron-right-20-filled'

import { isOnlyTouchDevice } from '@newtab/shared/touch'

import type { useQuickLinksPagination } from '../composables/useQuickLinksPagination'

const props = withDefaults(
  defineProps<{
    active: boolean
    pagination: ReturnType<typeof useQuickLinksPagination>
    allowLoop: boolean
    showNav: boolean
    navBtnPerfClass: string
    isDragging: boolean
    canSwipe: boolean
    canWheel: boolean
    gridStyle?: StyleValue
    prevAriaHidden?: boolean
    nextAriaHidden?: boolean
    hasPrev?: boolean
    hasNext?: boolean
    inactiveClass?: string
  }>(),
  {
    hasPrev: true,
    hasNext: true,
    inactiveClass: 'quick-links__scroll',
  },
)

const { t } = useTranslation()

const viewportRef = useTemplateRef<HTMLElement>('viewportRef')
const prevRef = useTemplateRef<HTMLElement>('prevRef')
const currentRef = shallowRef<HTMLElement | null>(null)
const nextRef = useTemplateRef<HTMLElement>('nextRef')

function setCurrentRef(el: HTMLElement | null) {
  currentRef.value = el
}

const animationClasses = computed(() => ({
  'quick-links__container--slide-left': props.pagination.slideDirection.value === 'left',
  'quick-links__container--slide-right': props.pagination.slideDirection.value === 'right',
  'quick-links__container--no-transition': props.pagination.noTransition.value,
}))

const currentPageClasses = computed(() =>
  props.active
    ? [
        'quick-links__container',
        'quick-links__container--page',
        'quick-links__container--current',
        animationClasses.value,
      ]
    : props.inactiveClass,
)

const prevDisabled = computed(
  () =>
    props.pagination.isAnimating.value ||
    (!props.allowLoop && props.pagination.currentPage.value === 0),
)
const nextDisabled = computed(
  () =>
    props.pagination.isAnimating.value ||
    (!props.allowLoop &&
      props.pagination.currentPage.value === props.pagination.totalPages.value - 1),
)

props.pagination.setupSwipe(
  viewportRef,
  prevRef,
  currentRef,
  nextRef,
  computed(() => props.isDragging),
  computed(() => props.canSwipe),
)

useEventListener(
  currentRef,
  'wheel',
  (event: WheelEvent) => {
    if (!props.canWheel || props.isDragging) return
    if (event.deltaY < 0 || event.deltaX < 0) props.pagination.prevPage()
    else if (event.deltaY > 0 || event.deltaX > 0) props.pagination.nextPage()
  },
  { passive: true },
)

defineExpose({ viewportElement: viewportRef })
</script>

<template>
  <div :class="{ 'quick-links__wrapper-inner': active }">
    <button
      v-if="active && showNav && !isOnlyTouchDevice"
      type="button"
      class="quick-links__nav-btn--prev"
      :aria-label="t('newtab:a11y.previousPage')"
      :class="[{ 'quick-links__nav-btn--disabled': prevDisabled }, navBtnPerfClass]"
      :disabled="prevDisabled"
      @click="pagination.prevPage()"
    >
      <el-icon :size="20"><chevron-left20-filled /></el-icon>
    </button>

    <div :style="active ? { overflow: 'hidden' } : undefined">
      <div ref="viewportRef" :class="{ 'quick-links__slide-viewport': active }">
        <div :class="{ 'quick-links__slide-track': active }">
          <template v-if="active">
            <div
              v-if="hasPrev"
              ref="prevRef"
              class="quick-links__container quick-links__container--page quick-links__container--prev"
              :class="animationClasses"
              :style="gridStyle"
              :aria-hidden="prevAriaHidden ? 'true' : undefined"
            >
              <slot name="prev" />
            </div>
            <div
              v-else
              class="quick-links__container quick-links__container--page quick-links__container--prev quick-links__container--placeholder"
              :aria-hidden="prevAriaHidden ? 'true' : undefined"
            />
          </template>

          <slot
            name="current"
            :classes="currentPageClasses"
            :set-ref="setCurrentRef"
            :grid-style="active ? gridStyle : undefined"
          >
            <div
              :ref="(el) => setCurrentRef(el as HTMLElement | null)"
              :class="currentPageClasses"
              :style="active ? gridStyle : undefined"
            >
              <slot />
            </div>
          </slot>

          <template v-if="active">
            <div
              v-if="hasNext"
              ref="nextRef"
              class="quick-links__container quick-links__container--page quick-links__container--next"
              :class="animationClasses"
              :style="gridStyle"
              :aria-hidden="nextAriaHidden ? 'true' : undefined"
            >
              <slot name="next" />
            </div>
            <div
              v-else
              class="quick-links__container quick-links__container--page quick-links__container--next quick-links__container--placeholder"
              :aria-hidden="nextAriaHidden ? 'true' : undefined"
            />
          </template>
        </div>
      </div>
    </div>

    <button
      v-if="active && showNav && !isOnlyTouchDevice"
      type="button"
      class="quick-links__nav-btn--next"
      :aria-label="t('newtab:a11y.nextPage')"
      :class="[{ 'quick-links__nav-btn--disabled': nextDisabled }, navBtnPerfClass]"
      :disabled="nextDisabled"
      @click="pagination.nextPage()"
    >
      <el-icon :size="20"><chevron-right20-filled /></el-icon>
    </button>
  </div>
</template>
