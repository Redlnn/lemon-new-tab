import { readonly, ref, watch } from 'vue'

import { isOnlyTouchDevice } from './touch'

const KEYBOARD_MIN_INSET = 140

const dockedKeyboardOpenRef = ref(false)
const stableViewportHeightRef = ref(window.innerHeight)

let baselineWidth = window.innerWidth
let baselineHeight = window.innerHeight
let blurRecheckTimer: ReturnType<typeof setTimeout> | undefined

function isTextInput(el: Element | null) {
  return (
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement &&
      !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/.test(el.type)) ||
    (el instanceof HTMLElement && el.isContentEditable)
  )
}

function updateViewport(allowBlurReset = false) {
  const vv = window.visualViewport
  const innerWidth = window.innerWidth
  const innerHeight = window.innerHeight
  const visualHeight = vv ? vv.height * vv.scale : innerHeight
  const fullHeight = Math.max(innerHeight, visualHeight)
  const sameWidth = Math.abs(innerWidth - baselineWidth) <= 2
  const visualInset = innerHeight - visualHeight
  const inputFocused = isTextInput(document.activeElement)
  // 若已失焦且视觉视口未再被键盘压缩（如分屏后收起键盘），允许基线高度重新同步，避免卡死键盘打开状态。
  const active =
    inputFocused ||
    (dockedKeyboardOpenRef.value && !(allowBlurReset && visualInset < KEYBOARD_MIN_INSET))

  if (!sameWidth) {
    baselineWidth = innerWidth
    baselineHeight = fullHeight
  } else if (!active || fullHeight >= baselineHeight) {
    baselineHeight = fullHeight
  }

  const hasTouchCapability =
    isOnlyTouchDevice.value ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(any-pointer: coarse)').matches
  const baselineInset =
    hasTouchCapability && sameWidth && active ? baselineHeight - visualHeight : 0
  const open = Math.max(visualInset, baselineInset) >= KEYBOARD_MIN_INSET

  dockedKeyboardOpenRef.value = open
  stableViewportHeightRef.value = open ? Math.max(innerHeight, baselineHeight) : visualHeight
}

const onViewportResize = () => updateViewport(false)
const onFocusOut = () => {
  clearTimeout(blurRecheckTimer)
  blurRecheckTimer = setTimeout(() => {
    if (!isTextInput(document.activeElement)) updateViewport(true)
  }, 260)
}

window.addEventListener('resize', onViewportResize, { passive: true })
window.visualViewport?.addEventListener('resize', onViewportResize, { passive: true })
document.addEventListener('focusout', onFocusOut, { passive: true })
watch(isOnlyTouchDevice, onViewportResize)
updateViewport(false)

export const isDockedKeyboardOpen = readonly(dockedKeyboardOpenRef)
export const stableViewportHeight = readonly(stableViewportHeightRef)
