import { watch, type Ref } from 'vue'

export const DND_CLICK_SUPPRESS_DURATION = 350

/** 拖拽结束或触发长按菜单后的短窗口内拦截后续 click 事件，防止误触发点击导航。 */
export function useDragClickGuard(
  isDragging: Readonly<Ref<boolean>>,
  duration = DND_CLICK_SUPPRESS_DURATION,
) {
  let suppressUntil = 0

  const suppressClicks = () => {
    suppressUntil = Date.now() + duration
  }

  watch(isDragging, (dragging, wasDragging) => {
    if (!dragging && wasDragging) suppressClicks()
  })

  const handleClickCapture = (event: MouseEvent) => {
    if (isDragging.value || Date.now() < suppressUntil) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }

  return {
    handleClickCapture,
    suppressClicks,
  }
}
