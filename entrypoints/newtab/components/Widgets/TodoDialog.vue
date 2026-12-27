<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import { useTranslation } from 'i18next-vue'
import Pin12Regular from '~icons/fluent/pin-12-regular'
import AddRound from '~icons/ic/round-add'
import CheckRound from '~icons/ic/round-check'
import ChecklistRound from '~icons/ic/round-checklist'
import DeleteOutlineRound from '~icons/ic/round-delete-outline'
import PushPinRound from '~icons/ic/round-push-pin'
import TimerRound from '~icons/ic/round-timer'

import { useAppDialogs } from '@newtab/composables/appDialogs'

import BaseDialog from '../BaseDialog.vue'

import { sortTodoItems, useWidgetsStore } from './composables/useWidgetsState'

const opened = defineModel<boolean>({ required: true })
const { t } = useTranslation()
const dialogs = useAppDialogs()
const store = useWidgetsStore()

const newTitle = ref('')
const newEstimate = ref<number | undefined>(undefined)
const filterMode = ref<'all' | 'active' | 'completed'>('all')
const keyword = ref('')

const estimatePresets = [1, 2, 3, 4, 6, 8]

onMounted(() => {
  void store.init()
})

const filterOptions = computed(() => [
  { label: `${t('widgets.todo.filterAll')} (${store.todos.length})`, value: 'all' },
  { label: `${t('widgets.todo.filterActive')} (${store.activeTodoCount})`, value: 'active' },
  {
    label: `${t('widgets.todo.filterCompleted')} (${store.completedTodoCount})`,
    value: 'completed',
  },
])

const filteredTodos = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  return sortTodoItems(
    store.todos.filter((item) => {
      if (filterMode.value === 'active' && item.completed) return false
      if (filterMode.value === 'completed' && !item.completed) return false
      if (q && !item.title.toLowerCase().includes(q)) return false
      return true
    }),
  )
})

const isPinnedToPage = computed(() => store.layout.todo.pinned)

async function handleAdd() {
  const title = newTitle.value.trim()
  if (!title) return
  await store.addTodo(title, newEstimate.value)
  newTitle.value = ''
  newEstimate.value = undefined
}

async function handleFocus(id: string) {
  await store.focusOnTodo(id)
  if (!store.layout.pomodoro.pinned) {
    opened.value = false
    dialogs.open('pomodoro')
  }
}
</script>

<template>
  <base-dialog v-model="opened" :title="t('builtinApps.todo')" width="560px">
    <div class="lemon-widget-dialog-body">
      <div class="lemon-widget-dialog-bar">
        <el-segmented v-model="filterMode" :options="filterOptions" size="small" />
        <div class="lemon-widget-dialog-bar-actions">
          <el-button
            :type="isPinnedToPage ? 'primary' : 'default'"
            :plain="!isPinnedToPage"
            size="small"
            round
            @click="store.setWidgetPinned('todo', !isPinnedToPage)"
          >
            <el-icon><pin12-regular /></el-icon>
            <span>
              {{ isPinnedToPage ? t('widgets.common.pinnedOnPage') : t('widgets.common.pinToPage') }}
            </span>
          </el-button>
          <el-button
            v-if="store.completedTodoCount > 0"
            size="small"
            plain
            round
            type="danger"
            @click="store.clearCompleted()"
          >
            {{ t('widgets.todo.clearCompleted') }}
          </el-button>
        </div>
      </div>

      <form class="lemon-todo-composer" @submit.prevent="handleAdd">
        <input
          v-model="newTitle"
          type="text"
          class="lemon-todo-composer__input"
          :placeholder="t('widgets.todo.quickAddPlaceholder')"
          :aria-label="t('widgets.todo.quickAddPlaceholder')"
        />
        <el-popover trigger="click" placement="bottom" :width="184" :show-arrow="false">
          <template #reference>
            <button
              type="button"
              class="lemon-todo-composer__estimate"
              :class="{ 'lemon-todo-composer__estimate--active': Boolean(newEstimate) }"
              :title="t('widgets.todo.estimatePlaceholder')"
            >
              <el-icon :size="14"><timer-round /></el-icon>
              <span>{{ newEstimate ?? t('widgets.todo.estimateShort') }}</span>
            </button>
          </template>
          <div class="lemon-todo-estimate-picker">
            <div class="lemon-todo-estimate-picker__title">
              {{ t('widgets.todo.estimatePlaceholder') }}
            </div>
            <div class="lemon-todo-estimate-picker__grid">
              <button
                v-for="num in estimatePresets"
                :key="num"
                type="button"
                class="lemon-todo-estimate-picker__chip"
                :class="{ 'lemon-todo-estimate-picker__chip--active': newEstimate === num }"
                @click="newEstimate = newEstimate === num ? undefined : num"
              >
                {{ num }}
              </button>
            </div>
          </div>
        </el-popover>
        <el-button type="primary" round native-type="submit" class="lemon-todo-composer__submit">
          <el-icon><add-round /></el-icon>
          <span>{{ t('builtinApps.add') }}</span>
        </el-button>
      </form>

      <el-input
        v-if="store.todos.length > 5"
        v-model="keyword"
        :placeholder="t('widgets.todo.searchPlaceholder')"
        clearable
        size="small"
      />

      <div v-if="filteredTodos.length === 0" class="lemon-todo-empty-card">
        <el-icon :size="36" class="lemon-todo-empty-card__icon"><checklist-round /></el-icon>
        <div class="lemon-todo-empty-card__title">{{ t('widgets.todo.empty') }}</div>
        <div class="lemon-todo-empty-card__hint">{{ t('widgets.todo.emptyHint') }}</div>
      </div>

      <div v-else class="lemon-settings-group-card">
        <div v-for="item in filteredTodos" :key="item.id" class="lemon-todo-dialog-row">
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
            <div class="lemon-todo-dialog-title" :class="{ 'lemon-todo-title--done': item.completed }">
              {{ item.title }}
            </div>
            <div v-if="item.focusedCount > 0 || item.estimate" class="lemon-todo-meta">
              <el-icon :size="12"><timer-round /></el-icon>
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

          <div class="lemon-widget-actions">
            <button
              v-if="!item.completed"
              type="button"
              class="lemon-todo-focus-btn"
              :class="{ 'lemon-todo-focus-btn--active': store.pomodoro.activeTodoId === item.id }"
              :title="t('widgets.todo.focusTask')"
              :aria-label="t('widgets.todo.focusTask')"
              @click="handleFocus(item.id)"
            >
              <el-icon :size="14"><timer-round /></el-icon>
            </button>
            <button
              type="button"
              class="lemon-widget-icon-btn"
              :class="{ 'lemon-widget-icon-btn--active': item.pinned }"
              :title="t('note.pin')"
              :aria-label="t('note.pin')"
              @click="store.toggleTodoPin(item.id)"
            >
              <el-icon><push-pin-round /></el-icon>
            </button>
            <button
              type="button"
              class="lemon-widget-icon-btn"
              :title="t('common.delete')"
              :aria-label="t('common.delete')"
              @click="store.removeTodo(item.id)"
            >
              <el-icon><delete-outline-round /></el-icon>
            </button>
          </div>
        </div>
      </div>

      <div v-if="store.todos.length > 0" class="lemon-todo-summary-footer">
        <span>{{ t('widgets.todo.statCompleted') }} {{ store.completedTodoCount }}</span>
        <span class="lemon-inline-dot">·</span>
        <span>{{ t('widgets.todo.statPomodoros') }} {{ store.totalTodoPomodoros }}</span>
      </div>
    </div>
  </base-dialog>
</template>
