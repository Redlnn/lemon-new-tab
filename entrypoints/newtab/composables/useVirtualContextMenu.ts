import { useEventListener } from '@vueuse/core'
import { toValue, type MaybeRefOrGetter } from 'vue'

import type { DropdownInstance } from 'element-plus'

/**
 * Element Plus 的 onClickOutside 仅监听左键 click，右键 contextmenu 不会关闭已展开的弹层。
 * 弹层打开时在捕获阶段监听右键事件，命中外部区域时先关闭当前弹层，再交由目标继续处理。
 */
export function useDismissOnOutsideContextMenu(
  isOpen: MaybeRefOrGetter<boolean>,
  onDismiss: () => void,
  insideSelector = '.el-dropdown__popper',
) {
  useEventListener(
    document,
    'contextmenu',
    (event: MouseEvent) => {
      if (!toValue(isOpen)) return
      if (event.target instanceof Element && event.target.closest(insideSelector)) return
      onDismiss()
    },
    { capture: true },
  )
}

export function useVirtualContextMenu<T>(dropdownRef: Ref<DropdownInstance | null | undefined>) {
  const position = ref(DOMRect.fromRect())
  const triggerRef = {
    getBoundingClientRect: () => position.value,
  }
  const target = ref<T | null>(null) as Ref<T | null>

  const close = () => {
    dropdownRef.value?.handleClose()
  }

  const open = (nextTarget: T, event: MouseEvent | TouchEvent | PointerEvent) => {
    close()
    const point = 'clientX' in event ? event : event.touches[0]
    if (!point) return
    target.value = nextTarget
    position.value = DOMRect.fromRect({ x: point.clientX, y: point.clientY })
    dropdownRef.value?.handleOpen()
  }

  return {
    triggerRef,
    target,
    open,
    close,
  }
}
