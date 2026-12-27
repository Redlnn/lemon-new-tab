<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import ArrowBackRound from '~icons/ic/round-arrow-back'
import CheckRound from '~icons/ic/round-check'
import ChecklistRound from '~icons/ic/round-checklist'
import CloseRound from '~icons/ic/round-close'
import OpenInFullRound from '~icons/ic/round-open-in-full'
import RemoveRound from '~icons/ic/round-remove'
import TimerRound from '~icons/ic/round-timer'

import { sortTodoItems, useWidgetsStore } from './composables/useWidgetsState'

const props = withDefaults(
  defineProps<{
    mode?: 'desktop' | 'popover' | 'tray'
  }>(),
  { mode: 'desktop' },
)

const emit = defineEmits<{
  dragStart: [event: PointerEvent]
  collapse: []
  close: []
  back: []
  openFull: []
}>()

const { t } = useTranslation()
const store = useWidgetsStore()

const filterMode = ref<'active' | 'all'>('active')
const newTitle = ref('')

const visibleTodos = computed(() =>
  sortTodoItems(
    store.todos.filter((item) => (filterMode.value === 'active' ? !item.completed : true)),
  ),
)

async function handleAdd() {
  const title = newTitle.value.trim()
  if (!title) return
  newTitle.value = ''
  await store.addTodo(title)
}

function handleHeaderPointerDown(event: PointerEvent) {
  if (props.mode !== 'desktop') return
  const target = event.target as HTMLElement | null
  if (target?.closest('button, input')) return
  emit('dragStart', event)
}
</script>

<template>
  <div class="lemon-widget-inner noselect">
    <div
      class="lemon-widget-header"
      :class="{ 'lemon-widget-header--draggable': mode === 'desktop' }"
      @pointerdown="handleHeaderPointerDown"
    >
      <div class="lemon-widget-title-group">
        <button
          v-if="mode === 'tray'"
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.backToList')"
          :aria-label="t('widgets.common.backToList')"
          @click="emit('back')"
        >
          <el-icon><arrow-back-round /></el-icon>
        </button>
        <el-icon class="lemon-widget-title-icon"><checklist-round /></el-icon>
        <span>{{ t('builtinApps.todo') }}</span>
        <span class="lemon-widget-badge">{{ store.activeTodoCount }}</span>
      </div>
      <div class="lemon-widget-actions">
        <button
          type="button"
          class="lemon-widget-text-btn"
          @click="filterMode = filterMode === 'active' ? 'all' : 'active'"
        >
          {{ filterMode === 'active' ? t('widgets.todo.filterActive') : t('widgets.todo.filterAll') }}
        </button>
        <button
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.openFull')"
          :aria-label="t('widgets.common.openFull')"
          @click="emit('openFull')"
        >
          <el-icon><open-in-full-round /></el-icon>
        </button>
        <button
          v-if="mode === 'desktop'"
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.collapse')"
          :aria-label="t('widgets.common.collapse')"
          @click="emit('collapse')"
        >
          <el-icon><remove-round /></el-icon>
        </button>
        <button
          v-else
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.close')"
          :aria-label="t('widgets.common.close')"
          @click="emit('close')"
        >
          <el-icon><close-round /></el-icon>
        </button>
      </div>
    </div>

    <form class="lemon-todo-add-form" @submit.prevent="handleAdd">
      <input
        v-model="newTitle"
        type="text"
        class="lemon-todo-add-input"
        :placeholder="t('widgets.todo.quickAddPlaceholder')"
        :aria-label="t('widgets.todo.quickAddPlaceholder')"
      />
    </form>

    <div class="lemon-todo-list">
      <div v-if="visibleTodos.length === 0" class="lemon-todo-empty">
        {{ t('widgets.todo.empty') }}
      </div>
      <div v-for="item in visibleTodos" :key="item.id" class="lemon-todo-row">
        <button
          type="button"
          class="lemon-todo-check"
          :class="{ 'lemon-todo-check--done': item.completed }"
          :aria-label="item.title"
          :aria-pressed="item.completed"
          @click="store.toggleTodo(item.id)"
        >
          <el-icon v-if="item.completed" :size="11"><check-round /></el-icon>
        </button>
        <div class="lemon-todo-content">
          <div class="lemon-todo-title" :class="{ 'lemon-todo-title--done': item.completed }">
            {{ item.title }}
          </div>
          <div v-if="item.focusedCount > 0 || item.estimate" class="lemon-todo-meta">
            <span>
              {{
                item.estimate
                  ? `${item.focusedCount}/${item.estimate}`
                  : `${item.focusedCount}`
              }}
              {{ t('widgets.pomodoro.unit') }}
            </span>
          </div>
        </div>
        <div
          class="lemon-todo-row-actions"
          :class="{ 'lemon-todo-row-actions--active': store.pomodoro.activeTodoId === item.id }"
        >
          <button
            v-if="!item.completed"
            type="button"
            class="lemon-todo-focus-btn"
            :class="{ 'lemon-todo-focus-btn--active': store.pomodoro.activeTodoId === item.id }"
            :title="t('widgets.todo.focusTask')"
            :aria-label="t('widgets.todo.focusTask')"
            @click="store.focusOnTodo(item.id)"
          >
            <el-icon :size="13"><timer-round /></el-icon>
            <span v-if="store.pomodoro.activeTodoId === item.id">
              {{ t('widgets.todo.focusing') }}
            </span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
