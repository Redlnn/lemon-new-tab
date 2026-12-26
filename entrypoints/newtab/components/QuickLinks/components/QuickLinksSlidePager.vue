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
    canNavigate: boolean
    gridStyle?: StyleValue
    adjacentAriaHidden?: boolean
    hasPrev?: boolean
    hasNext?: boolean
  }>(),
  {
    hasPrev: true,
    hasNext: true,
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
    : 'quick-links__scroll',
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

const activeViewportRef = computed(() => (props.active ? viewportRef.value : null))
const activeCurrentRef = computed(() => (props.active ? currentRef.value : null))

props.pagination.setupSwipe(
  activeViewportRef,
  prevRef,
  currentRef,
  nextRef,
  computed(() => props.isDragging),
  computed(() => props.canNavigate),
)

useEventListener(
  activeCurrentRef,
  'wheel',
  (event: WheelEvent) => {
    if (!props.canNavigate || props.isDragging) return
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

    <div :class="{ 'quick-links__slide-clip': active }">
      <div ref="viewportRef" :class="{ 'quick-links__slide-viewport': active }">
        <div
          :class="{
            'quick-links__slide-track': active,
            'quick-links__slide-track--sliding': active && pagination.isSliding.value,
          }"
        >
          <div
            v-if="active"
            ref="prevRef"
            class="quick-links__container quick-links__container--page quick-links__container--prev"
            :class="hasPrev ? animationClasses : 'quick-links__container--placeholder'"
            :style="hasPrev ? gridStyle : undefined"
            :aria-hidden="adjacentAriaHidden ? 'true' : undefined"
          >
            <slot v-if="hasPrev" name="prev" />
          </div>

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

          <div
            v-if="active"
            ref="nextRef"
            class="quick-links__container quick-links__container--page quick-links__container--next"
            :class="hasNext ? animationClasses : 'quick-links__container--placeholder'"
            :style="hasNext ? gridStyle : undefined"
            :aria-hidden="adjacentAriaHidden ? 'true' : undefined"
          >
            <slot v-if="hasNext" name="next" />
          </div>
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
