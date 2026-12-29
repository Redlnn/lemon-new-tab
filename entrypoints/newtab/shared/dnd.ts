import { KeyboardSensor, PointerSensor, type DragDropProviderProps } from '@dnd-kit/vue'

export const TOUCH_CONTEXT_MENU_EVENT = 'touch-context-menu'
export const DND_ACTIVATION_DELAY = 500
export const TOUCH_DRAG_STATIONARY_DELAY = 100
export const TOUCH_DRAG_MOVE_THRESHOLD = 8
export const MOUSE_DRAG_MOVE_THRESHOLD = 4

type PointerActivationController = {
  signal: AbortSignal
  activate(event: PointerEvent): void
  abort(event?: PointerEvent): void
}

class LongPressActivationConstraint {
  private controllerRef: PointerActivationController | undefined
  private initialEvent: PointerEvent | undefined
  private latestEvent: PointerEvent | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private stationaryTimer: ReturnType<typeof setTimeout> | undefined
  private touchDragReady = false
  private moved = false
  private activated = false
  private readonly options: { touchMenu: boolean }

  constructor(options: { touchMenu: boolean }) {
    this.options = options
  }

  set controller(controller: PointerActivationController) {
    this.controllerRef = controller
    controller.signal.addEventListener('abort', () => this.abort())
  }

  onEvent(event: PointerEvent) {
    if (event.type === 'pointerdown') {
      this.initialEvent = event
      this.latestEvent = event
      this.touchDragReady = !this.options.touchMenu
      this.moved = false
      this.activated = false
      if (this.options.touchMenu) {
        this.timer = setTimeout(() => this.activateOrOpenMenu(), DND_ACTIVATION_DELAY)
        this.stationaryTimer = setTimeout(() => {
          this.touchDragReady = true
          this.stationaryTimer = undefined
        }, TOUCH_DRAG_STATIONARY_DELAY)
      }
      return
    }

    if (event.type === 'pointermove') {
      this.latestEvent = event
      if (!this.initialEvent) return
      const deltaX = event.clientX - this.initialEvent.clientX
      const deltaY = event.clientY - this.initialEvent.clientY
      const distance = Math.hypot(deltaX, deltaY)
      const moveThreshold = this.options.touchMenu
        ? TOUCH_DRAG_MOVE_THRESHOLD
        : MOUSE_DRAG_MOVE_THRESHOLD
      if (distance > moveThreshold) {
        if (this.options.touchMenu && !this.touchDragReady) {
          this.controllerRef?.abort(event)
          return
        }
        this.moved = true
        this.activateOrOpenMenu()
      }
    }
  }

  private clearTimers() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.stationaryTimer) {
      clearTimeout(this.stationaryTimer)
      this.stationaryTimer = undefined
    }
  }

  abort() {
    this.clearTimers()
    this.initialEvent = undefined
    this.latestEvent = undefined
    this.touchDragReady = false
    this.moved = false
    this.activated = false
  }

  private activateOrOpenMenu() {
    if (this.activated) return
    const event = this.latestEvent ?? this.initialEvent
    this.clearTimers()
    if (!event) return

    if (!this.options.touchMenu && !this.moved) {
      this.controllerRef?.abort(event)
      return
    }

    if (this.options.touchMenu && !this.moved) {
      this.activated = true
      const { target } = event
      const initialEvent = this.initialEvent ?? event
      this.controllerRef?.abort(event)
      target?.dispatchEvent(
        new CustomEvent(TOUCH_CONTEXT_MENU_EVENT, {
          bubbles: true,
          detail: { event: initialEvent },
        }),
      )
      return
    }

    this.activated = true
    this.controllerRef?.activate(event)
  }
}

export const dndPointerSensor = PointerSensor.configure({
  activationConstraints(event) {
    return [
      new LongPressActivationConstraint({
        touchMenu: event.pointerType === 'touch',
      }),
    ] as never
  },
})

export const dndSensors = [dndPointerSensor, KeyboardSensor]

/** 过滤 @dnd-kit 默认的 Cursor 插件，避免拖拽时注入全局 grabbing 抓手指针。 */
export const dndPluginsWithoutCursor: DragDropProviderProps['plugins'] = (defaults) =>
  defaults.filter((plugin) => !String(plugin).includes('cursor:'))
