import { defineStorageItem } from '@platform/storage'

import { createRandomId } from '../id.ts'
import { withNamedLock } from '../storage/syncWrite.ts'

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
  const focusedCount =
    typeof item.focusedCount === 'number' && Number.isFinite(item.focusedCount)
      ? Math.max(0, Math.round(item.focusedCount))
      : 0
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
  const rawItems = Array.isArray(snapshot?.items) ? snapshot.items : []
  const items: TodoItem[] = []
  const seen = new Set<string>()
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue
    const normalized = normalizeTodoItem(raw as TodoItem)
    if (!normalized || seen.has(normalized.id)) continue
    seen.add(normalized.id)
    items.push(normalized)
    if (items.length >= MAX_TODO_ITEMS) break
  }
  return { items }
}

export async function getTodoSnapshot(): Promise<TodoSnapshot> {
  return projectTodoSnapshot(await todoStorage.getValue())
}

export async function addTodoItem(title: string, estimate?: number): Promise<TodoItem | null> {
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
    return next
  })
}

export async function updateTodoItem(
  id: string,
  patch: Partial<Pick<TodoItem, 'title' | 'completed' | 'pinned' | 'estimate'>>,
): Promise<TodoItem | null> {
  return withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    const idx = snapshot.items.findIndex((item) => item.id === id)
    if (idx < 0) return null
    const current = snapshot.items[idx]!
    const next = normalizeTodoItem({
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    })
    if (!next) return null
    snapshot.items.splice(idx, 1, next)
    await todoStorage.setValue(snapshot)
    return next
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

export async function deleteTodoItem(id: string): Promise<void> {
  await withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    snapshot.items = snapshot.items.filter((item) => item.id !== id)
    await todoStorage.setValue(snapshot)
  })
}

export async function clearCompletedTodos(): Promise<number> {
  return withTodosLock(async () => {
    const snapshot = projectTodoSnapshot(await todoStorage.getValue())
    const before = snapshot.items.length
    snapshot.items = snapshot.items.filter((item) => !item.completed)
    const removed = before - snapshot.items.length
    if (removed > 0) await todoStorage.setValue(snapshot)
    return removed
  })
}
