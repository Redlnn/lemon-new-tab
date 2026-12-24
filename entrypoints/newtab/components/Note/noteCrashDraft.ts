import { utf8Encoder } from '@/shared/json'
import { MAX_NOTE_BYTES, type NoteRecord } from '@/shared/notes'

const CRASH_DRAFT_STORAGE_KEY = 'lemon-note-crash-draft-v1'

export interface NoteCrashDraft {
  version: 1
  noteId: string
  isNew: boolean
  baseUpdatedAt?: string
  title?: string
  markdown: string
  savedAt: string
}

export function loadNoteCrashDraft(): NoteCrashDraft | null {
  try {
    const raw = localStorage.getItem(CRASH_DRAFT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<NoteCrashDraft> | null
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.noteId !== 'string' ||
      typeof parsed.isNew !== 'boolean' ||
      typeof parsed.markdown !== 'string' ||
      typeof parsed.savedAt !== 'string'
    ) {
      clearNoteCrashDraft()
      return null
    }
    return {
      version: 1,
      noteId: parsed.noteId,
      isNew: parsed.isNew,
      ...(typeof parsed.baseUpdatedAt === 'string' ? { baseUpdatedAt: parsed.baseUpdatedAt } : {}),
      ...(typeof parsed.title === 'string' && parsed.title.trim()
        ? { title: parsed.title.trim() }
        : {}),
      markdown: parsed.markdown,
      savedAt: parsed.savedAt,
    }
  } catch {
    clearNoteCrashDraft()
    return null
  }
}

export function saveNoteCrashDraft(draft: NoteRecord, baseline: NoteRecord | null): boolean {
  const title = draft.title?.trim() || undefined
  const payload: NoteCrashDraft = {
    version: 1,
    noteId: draft.id,
    isNew: !baseline,
    ...(baseline ? { baseUpdatedAt: baseline.updatedAt } : {}),
    ...(title ? { title } : {}),
    markdown: draft.markdown,
    savedAt: new Date().toISOString(),
  }

  try {
    const serialized = JSON.stringify(payload)
    if (utf8Encoder.encode(serialized).byteLength > MAX_NOTE_BYTES) {
      return false
    }
    localStorage.setItem(CRASH_DRAFT_STORAGE_KEY, serialized)
    return true
  } catch {
    return false
  }
}

export function clearNoteCrashDraft(expectedNoteId?: string): void {
  try {
    if (expectedNoteId) {
      const existing = loadNoteCrashDraft()
      if (!existing || existing.noteId !== expectedNoteId) return
    }
    localStorage.removeItem(CRASH_DRAFT_STORAGE_KEY)
  } catch {
    // 忽略受限环境下的存储清理失败
  }
}
