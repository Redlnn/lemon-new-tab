import { defineStorageItem } from '@platform/storage'

import { createRandomId } from '../id.ts'
import { withNamedLock } from '../storage/syncWrite.ts'

import { clampInt, projectItemSnapshot } from './shared.ts'

export interface TodoItem {
  id: string
  title: string
  completed: boolean
  pinned?: boolean
  focusedCount: number
  estimate?: number
  createdAt: string
  updatedAt: string
}

export interface TodoSnapshot {
  items: TodoItem[]
}

const MAX_TODO_ITEMS = 500
const MAX_TITLE_LENGTH = 200

export const todoStorage = defineStorageItem<TodoSnapshot>('local:todos', {
  fallback: { items: [] },
})

export function withTodosLock<T>(operation: () => Promise<T>): Promise<T> {
  return withNamedLock('lemon-todos', operation)
}

function normalizeTodoItem(item: TodoItem): TodoItem | null {
  const title = typeof item.title === 'string' ? item.title.trim().slice(0, MAX_TITLE_LENGTH) : ''
  if (!title) return null
  const now = new Date().toISOString()
  const focusedCount = clampInt(item.focusedCount, 0, 0, Number.MAX_SAFE_INTEGER)
  const estimate =
    typeof item.estimate === 'number' && Number.isFinite(item.estimate) && item.estimate > 0
      ? Math.min(20, Math.round(item.estimate))
      : undefined
  return {
    id: typeof item.id === 'string' && item.id ? item.id : createRandomId(),
    title,
    completed: Boolean(item.completed),
    ...(item.pinned ? { pinned: true } : {}),
    focusedCount,
    ...(estimate !== undefined ? { estimate } : {}),
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : now,
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : now,
  }
}

export function projectTodoSnapshot(snapshot: TodoSnapshot | null | undefined): TodoSnapshot {
  return projectItemSnapshot(snapshot, normalizeTodoItem, MAX_TODO_ITEMS)
}

export async function getTodoSnapshot(): Promise<TodoSnapshot> {
  return projectTodoSnapshot(await todoStorage.getValue())
}

export async function addTodoItem(
  title: string,
  estimate?: number,
): Promise<{ item: TodoItem; items: TodoItem[] } | null> {
  const trimmed = title.trim().slice(0, MAX_TITLE_LENGTH)
  if (!trimmed) return null
  return withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    const now = new Date().toISOString()
    const next: TodoItem = {
      id: createRandomId(),
      title: trimmed,
      completed: false,
      focusedCount: 0,
      ...(estimate && estimate > 0 ? { estimate: Math.min(20, Math.round(estimate)) } : {}),
      createdAt: now,
      updatedAt: now,
    }
    snapshot.items.unshift(next)
    if (snapshot.items.length > MAX_TODO_ITEMS) {
      snapshot.items = snapshot.items.slice(0, MAX_TODO_ITEMS)
    }
    await todoStorage.setValue(snapshot)
    return { item: next, items: snapshot.items }
  })
}

export async function updateTodoItem(
  id: string,
  patch: Partial<Pick<TodoItem, 'title' | 'completed' | 'pinned' | 'estimate'>>,
): Promise<TodoItem[] | null> {
  return withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    const idx = snapshot.items.findIndex((item) => item.id === id)
    if (idx < 0) return null
    const next = normalizeTodoItem({
      ...snapshot.items[idx]!,
      ...patch,
      updatedAt: new Date().toISOString(),
    })
    if (!next) return null
    snapshot.items.splice(idx, 1, next)
    await todoStorage.setValue(snapshot)
    return snapshot.items
  })
}

export async function incrementTodoFocusCount(id: string): Promise<TodoItem | null> {
  return withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    const idx = snapshot.items.findIndex((item) => item.id === id)
    if (idx < 0) return null
    const current = snapshot.items[idx]!
    const next: TodoItem = {
      ...current,
      focusedCount: current.focusedCount + 1,
      updatedAt: new Date().toISOString(),
    }
    snapshot.items.splice(idx, 1, next)
    await todoStorage.setValue(snapshot)
    return next
  })
}

export async function deleteTodoItem(id: string): Promise<TodoItem[]> {
  return withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    snapshot.items = snapshot.items.filter((item) => item.id !== id)
    await todoStorage.setValue(snapshot)
    return snapshot.items
  })
}

export async function clearCompletedTodos(): Promise<{ removed: number; items: TodoItem[] }> {
  return withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    const before = snapshot.items.length
    snapshot.items = snapshot.items.filter((item) => !item.completed)
    const removed = before - snapshot.items.length
    if (removed > 0) await todoStorage.setValue(snapshot)
    return { removed, items: snapshot.items }
  })
}
