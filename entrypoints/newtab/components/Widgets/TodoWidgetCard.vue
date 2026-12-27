<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import CheckRound from '~icons/ic/round-check'
import ChecklistRound from '~icons/ic/round-checklist'
import TimerRound from '~icons/ic/round-timer'

import { sortTodoItems, useWidgetsStore } from './composables/useWidgetsState'
import WidgetCardShell, { type WidgetCardMode } from './WidgetCardShell.vue'

withDefaults(defineProps<{ mode?: WidgetCardMode }>(), { mode: 'desktop' })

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
    filterMode.value === 'active' ? store.todos.filter((item) => !item.completed) : store.todos,
  ),
)

async function handleAdd() {
  const title = newTitle.value.trim()
  if (!title) return
  newTitle.value = ''
  await store.addTodo(title)
}
</script>

<template>
  <widget-card-shell
    :mode="mode"
    :title="t('builtinApps.todo')"
    @drag-start="emit('dragStart', $event)"
    @collapse="emit('collapse')"
    @close="emit('close')"
    @back="emit('back')"
    @open-full="emit('openFull')"
  >
    <template #icon><checklist-round /></template>
    <template #meta>
      <span class="lemon-widget-badge">{{ store.activeTodoCount }}</span>
    </template>
    <template #header-actions>
      <button
        type="button"
        class="lemon-widget-text-btn"
        @click="filterMode = filterMode === 'active' ? 'all' : 'active'"
      >
        {{ filterMode === 'active' ? t('widgets.todo.filterActive') : t('widgets.todo.filterAll') }}
      </button>
    </template>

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
                item.estimate ? `${item.focusedCount}/${item.estimate}` : `${item.focusedCount}`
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
  </widget-card-shell>
</template>
