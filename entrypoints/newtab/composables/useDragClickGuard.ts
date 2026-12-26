import { onScopeDispose, watch, type Ref } from 'vue'

export const DND_CLICK_SUPPRESS_DURATION = 350

/** 拖拽结束或触发长按菜单后的短窗口内拦截后续 click 事件，防止误触发点击导航。 */
export function useDragClickGuard(
  isDragging?: Readonly<Ref<boolean>>,
  duration = DND_CLICK_SUPPRESS_DURATION,
) {
  let suppressUntil = 0
  let waitingPointerUp = false
  let cleanupPointerListeners: (() => void) | undefined

  const clearPointerListeners = () => {
    cleanupPointerListeners?.()
    cleanupPointerListeners = undefined
  }

  const suppressClicks = () => {
    suppressUntil = Date.now() + duration
  }

  /** 长按菜单在手指尚未抬起时触发，持续拦截到 pointerup/pointercancel 后再延时放行。 */
  const suppressUntilPointerUp = () => {
    clearPointerListeners()
    waitingPointerUp = true
    suppressClicks()
    const finish = () => {
      clearPointerListeners()
      waitingPointerUp = false
      suppressClicks()
    }
    window.addEventListener('pointerup', finish, { once: true, capture: true })
    window.addEventListener('pointercancel', finish, { once: true, capture: true })
    cleanupPointerListeners = () => {
      window.removeEventListener('pointerup', finish, true)
      window.removeEventListener('pointercancel', finish, true)
    }
  }

  const isSuppressed = () =>
    waitingPointerUp || Boolean(isDragging?.value) || Date.now() < suppressUntil

  if (isDragging) {
    watch(isDragging, (dragging, wasDragging) => {
      if (!dragging && wasDragging) suppressClicks()
    })
  }

  onScopeDispose(clearPointerListeners)

  const handleClickCapture = (event: MouseEvent) => {
    if (isSuppressed()) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }

  return {
    handleClickCapture,
    suppressClicks,
    suppressUntilPointerUp,
    isSuppressed,
  }
}
