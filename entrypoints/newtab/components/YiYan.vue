<script setup lang="ts">
import { onClickOutside, useElementBounding, useElementHover, useEventListener } from '@vueuse/core'

import { useTranslation } from 'i18next-vue'
import ContentCopyTwotone from '~icons/ic/twotone-content-copy'

import { useSettingsStore } from '@/shared/settings'

import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useYiYan } from '@newtab/composables/useYiYan'
import { useYiYanLayout } from '@newtab/composables/useYiYanLayout'
import { showMessage } from '@newtab/shared/feedback'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

const { yiyan, yiyanOrigin, load, isEnabled } = useYiYan()
const settings = useSettingsStore()
const { t } = useTranslation()

const perf = usePerfClasses(() => settings.perf.yiyan)
const yiyanPerfClass = perf('yiyan', { withoutPrefix: true })

onMounted(load)

interface Ripple {
  id: number
  x: number
  y: number
  size: number
  leaving: boolean
  entered: boolean
  wantLeave: boolean
}

const yiyanRef = useTemplateRef('yiyan')
const { isObscured, yiyanStyle } = useYiYanLayout(yiyanRef)
const ripples = ref<Ripple[]>([])
const touchRevealed = ref(false)
const { left, top, width, height } = useElementBounding(yiyanRef)
const isHovered = useElementHover(yiyanRef)

watch(isObscured, (obscured) => {
  if (obscured) touchRevealed.value = false
})

onClickOutside(yiyanRef, () => {
  touchRevealed.value = false
})

function onTouchToggle() {
  if (isOnlyTouchDevice.value) {
    touchRevealed.value = !touchRevealed.value
  }
}

/**
 * 动画结束判断（会多次触发）
 */
function onTransitionEnd(e: TransitionEvent, ripple: Ripple) {
  // 进场动画结束
  if (e.propertyName === 'transform') {
    ripple.entered = true

    if (ripple.wantLeave) {
      ripple.leaving = true
    }
  }

  // 只在离场动画（opacity）真正结束时才删除节点
  if (ripple.leaving && e.propertyName === 'opacity') {
    const index = ripples.value.findIndex((r) => r.id === ripple.id)
    if (index !== -1) {
      ripples.value.splice(index, 1)
    }
  }
}

function onPointerDown(e: PointerEvent) {
  if (!settings.perf.yiyan.ripple || prefersReducedMotion.value) return

  const x = e.clientX - left.value
  const y = e.clientY - top.value

  const dx = Math.max(x, width.value - x)
  const dy = Math.max(y, height.value - y)
  const size = Math.hypot(dx, dy) * 2

  const id = Date.now()

  const ripple = {
    id,
    x,
    y,
    size,
    leaving: false,
    entered: false,
    wantLeave: false,
  }

  ripples.value.push(ripple)

  const handleLeave = () => {
    const ripple = ripples.value.find((r) => r.id === id)
    if (!ripple) return

    ripple.wantLeave = true

    // 如果已经进入完成，直接 leave
    if (ripple.entered) {
      ripple.leaving = true
    }
  }

  // 监听 pointerup / pointercancel，触发 leave，避免触屏滚动打断后残留涟漪
  useEventListener(window, 'pointerup', handleLeave, { once: true })
  useEventListener(window, 'pointercancel', handleLeave, { once: true })
  // 如果鼠标离开一言区域也触发消失
  watch(isHovered, handleLeave, { once: true })
}

async function copyToClipboard() {
  if (!yiyan.value) return
  try {
    await navigator.clipboard.writeText(yiyan.value || '')
    void showMessage.success(t('common.copied'))
  } catch {}
}
</script>

<template>
  <Transition name="el-fade-in" :css="!prefersReducedMotion">
    <div
      v-if="isEnabled"
      class="yiyan noselect"
      :class="[
        {
          'yiyan--shadow': settings.yiyan.style.shadow,
          'yiyan--invert yiyan--light': settings.yiyan.style.invertColor.light,
          'yiyan--invert yiyan--night': settings.yiyan.style.invertColor.night,
          'yiyan--touch-revealed': touchRevealed,
          'yiyan--obscured': isObscured,
        },
        yiyanPerfClass,
      ]"
      ref="yiyan"
      :style="yiyanStyle"
      :aria-hidden="isObscured || undefined"
      :inert="isObscured || undefined"
      @pointerdown="onPointerDown"
      @click="onTouchToggle"
    >
      <button
        type="button"
        class="yiyan__copy-btn"
        :aria-label="t('newtab:a11y.copyYiyan')"
        @click.stop="copyToClipboard"
      >
        <el-icon>
          <content-copy-twotone />
        </el-icon>
      </button>
      <div class="yiyan__content">「 {{ yiyan }} 」</div>
      <div v-if="yiyanOrigin" class="yiyan__extra">—— {{ yiyanOrigin }}</div>
      <TransitionGroup name="ripple">
        <span
          v-for="r in ripples"
          :key="r.id"
          class="ripple"
          :class="{ leaving: r.leaving }"
          :style="{
            width: r.size + 'px',
            height: r.size + 'px',
            left: r.x - r.size / 2 + 'px',
            top: r.y - r.size / 2 + 'px',
          }"
          @transitionend="(e) => onTransitionEnd(e, r)"
        ></span>
      </TransitionGroup>
    </div>
  </Transition>
</template>

<style lang="scss">
@use '@newtab/styles/mixins/acrylic.scss' as acrylic;

.yiyan {
  --yiyan-color: var(--el-fill-color-darker);
  --yiyan-hover-color: var(--el-text-color-regular);
  --yiyan-transparent-hover-color: var(--el-fill-color-blank);
  --yiyan-hover-background: var(--el-bg-color-overlay);
  --yiyan-night-color: var(--yiyan-color);
  --yiyan-night-hover-color: var(--yiyan-hover-color);

  position: absolute;
  bottom: calc(var(--yiyan-bottom, 100px) + env(safe-area-inset-bottom, 0px));
  width: 500px;
  padding: 20px 26px;
  overflow: hidden;
  color: var(--yiyan-color);
  text-align: center;

  /* 供 useYiYanLayout 通过 computedStyle 读取 env(safe-area-inset-bottom) 的像素值 */
  scroll-margin-bottom: env(safe-area-inset-bottom, 0);
  border-radius: var(--yiyan-border-radius, 20px);
  transition:
    background-color var(--el-transition-duration-fast) ease,
    backdrop-filter var(--el-transition-duration-fast) ease,
    border-radius var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease,
    bottom var(--el-transition-duration-fast) ease,
    opacity var(--el-transition-duration-fast) ease,
    visibility var(--el-transition-duration-fast) ease;
  animation: delayedFadeIn 0.28s cubic-bezier(0.22, 1, 0.36, 1);

  &.yiyan--obscured {
    visibility: hidden;
    pointer-events: none;
    opacity: 0;
  }

  .yiyan__copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 25px;
    height: 25px;
    padding: 0;
    color: var(--el-text-color-secondary);
    pointer-events: none;
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 50%;
    opacity: 0;
    transition: all var(--el-transition-duration-fast) ease;

    &:hover,
    &:focus-visible {
      color: var(--el-text-color-primary);
      background-color: var(--el-fill-color-darker);
    }

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: -2px;
    }
  }

  &.yiyan--opacity .yiyan__copy-btn {
    color: #eee;

    &:hover,
    &:focus-visible {
      color: #fff;
      background-color: var(--le-bg-color-overlay-yiyan-control);
    }
  }

  .yiyan__extra {
    margin-top: 8px;
    font-size: 0.95em;
    opacity: 0;
    transition: opacity var(--el-transition-duration-fast) ease;
  }

  .yiyan__content {
    white-space: pre-wrap;
  }

  &.yiyan--shadow {
    text-shadow: 1px 1px 3px rgb(0 0 0 / 40%);

    &:hover,
    &:focus-within {
      text-shadow: 1px 1px 3px rgb(0 0 0 / 60%);
    }

    &:not(.yiyan--opacity):hover,
    &:not(.yiyan--opacity):focus-within {
      text-shadow: initial;
    }
  }

  &:hover,
  &:focus-within,
  &.yiyan--touch-revealed {
    color: var(--yiyan-hover-color);
    background-color: var(--yiyan-hover-background);

    &.yiyan--opacity {
      color: var(--yiyan-transparent-hover-color);
      background-color: var(--le-bg-color-overlay-yiyan);
    }

    &.yiyan--blur {
      @include acrylic.acrylic(var(--le-yiyan-backdrop-blur, 10px), 1.2, 1.1);
    }

    .yiyan__extra {
      opacity: 1;
    }

    .yiyan__copy-btn {
      pointer-events: auto;
      opacity: 1;
    }
  }

  @media (width <= 600px) {
    width: 80%;
  }
}

html:not(.dark) .yiyan.yiyan--invert.yiyan--light {
  color: var(--el-text-color-regular);

  /* stylelint-disable-next-line no-descending-specificity */
  &:hover,
  &:focus-within {
    color: var(--el-text-color-primary);
  }
}

html.dark .yiyan {
  --yiyan-color: var(--el-text-color-regular);
  --yiyan-hover-color: var(--el-text-color-primary);
  --yiyan-transparent-hover-color: var(--yiyan-hover-color);
  --yiyan-night-color: var(--el-fill-color-extra-light);
  --yiyan-night-hover-color: var(--el-fill-color);

  &.yiyan--invert.yiyan--night {
    color: var(--yiyan-night-color);

    &:hover,
    &:focus-within {
      color: var(--yiyan-night-hover-color);
    }
  }
}

html.colorful .yiyan {
  --yiyan-hover-background: var(--le-colorful-surface);
}

html.monet .yiyan {
  --yiyan-hover-background: var(--md-surface-container);
}

.app--quick-links-scroll .yiyan {
  position: relative;
  bottom: auto;
  flex-shrink: 0;
  margin: 20px 0 0;
}

.ripple {
  position: absolute;
  pointer-events: none;
  background: rgb(white, 15%);
  border-radius: 50%;
  opacity: 1;
  filter: blur(5px);
  transform: scale(1);
  transform-origin: center;
  transition: 0.3s ease-out;
  will-change: transform, opacity;
}

.ripple-enter-from {
  opacity: 0;
  transform: scale(0);
}

.ripple-enter-to {
  transform: scale(1);
}

.ripple.leaving {
  opacity: 0;
}

html.reduced-motion {
  .yiyan {
    transition: none;
    animation: none;

    .yiyan__copy-btn,
    .yiyan__extra {
      transition: none;
    }
  }

  .ripple {
    transition: none;
  }
}
</style>
