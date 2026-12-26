import type { DropdownInstance } from 'element-plus'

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
