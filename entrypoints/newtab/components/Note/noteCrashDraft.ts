import { utf8Encoder } from '@/shared/json'
import { MAX_NOTE_BYTES, type NoteRecord } from '@/shared/notes'

const CRASH_DRAFT_STORAGE_KEY = 'lemon-note-crash-draft-v1'
const MAX_STORED_DRAFTS = 8

export interface NoteCrashDraft {
  noteId: string
  isNew: boolean
  baseUpdatedAt?: string
  title?: string
  markdown: string
  savedAt: string
}

interface CrashDraftStore {
  version: 1
  drafts: Record<string, NoteCrashDraft>
}

function normalizeDraftEntry(raw: unknown): NoteCrashDraft | null {
  if (!raw || typeof raw !== 'object') return null
  const parsed = raw as Partial<NoteCrashDraft>
  if (
    typeof parsed.noteId !== 'string' ||
    !parsed.noteId ||
    typeof parsed.isNew !== 'boolean' ||
    typeof parsed.markdown !== 'string' ||
    typeof parsed.savedAt !== 'string'
  ) {
    return null
  }
  return {
    noteId: parsed.noteId,
    isNew: parsed.isNew,
    ...(typeof parsed.baseUpdatedAt === 'string' ? { baseUpdatedAt: parsed.baseUpdatedAt } : {}),
    ...(typeof parsed.title === 'string' && parsed.title.trim()
      ? { title: parsed.title.trim() }
      : {}),
    markdown: parsed.markdown,
    savedAt: parsed.savedAt,
  }
}

function readDraftMap(): Record<string, NoteCrashDraft> {
  try {
    const raw = localStorage.getItem(CRASH_DRAFT_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<CrashDraftStore> | null
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.version === 1 &&
      parsed.drafts &&
      typeof parsed.drafts === 'object'
    ) {
      const map: Record<string, NoteCrashDraft> = {}
      for (const entry of Object.values(parsed.drafts)) {
        const normalized = normalizeDraftEntry(entry)
        if (normalized) map[normalized.noteId] = normalized
      }
      return map
    }

    localStorage.removeItem(CRASH_DRAFT_STORAGE_KEY)
    return {}
  } catch {
    try {
      localStorage.removeItem(CRASH_DRAFT_STORAGE_KEY)
    } catch {
      // 忽略受限环境下的存储清理失败
    }
    return {}
  }
}

function writeDraftMap(map: Record<string, NoteCrashDraft>): void {
  const entries = Object.values(map).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  if (entries.length === 0) {
    try {
      localStorage.removeItem(CRASH_DRAFT_STORAGE_KEY)
    } catch {
      // 忽略受限环境下的存储清理失败
    }
    return
  }

  const bounded = entries.slice(0, MAX_STORED_DRAFTS)
  // 若总大小超出配额，优先淘汰最旧的草稿保留最新草稿。
  for (let count = bounded.length; count >= 1; count--) {
    const subset: Record<string, NoteCrashDraft> = {}
    for (const item of bounded.slice(0, count)) {
      subset[item.noteId] = item
    }
    try {
      const payload: CrashDraftStore = { version: 1, drafts: subset }
      localStorage.setItem(CRASH_DRAFT_STORAGE_KEY, JSON.stringify(payload))
      return
    } catch {
      // 空间不足时缩减条目数重试
    }
  }
}

export function loadNoteCrashDrafts(): NoteCrashDraft[] {
  return Object.values(readDraftMap()).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

export function saveNoteCrashDraft(draft: NoteRecord, baseline: NoteRecord | null): void {
  const title = draft.title?.trim() || undefined
  const payload: NoteCrashDraft = {
    noteId: draft.id,
    isNew: !baseline,
    ...(baseline ? { baseUpdatedAt: baseline.updatedAt } : {}),
    ...(title ? { title } : {}),
    markdown: draft.markdown,
    savedAt: new Date().toISOString(),
  }

  if (utf8Encoder.encode(JSON.stringify(payload)).byteLength > MAX_NOTE_BYTES) return

  const map = readDraftMap()
  map[payload.noteId] = payload
  writeDraftMap(map)
}

export function clearNoteCrashDraft(noteId: string): void {
  if (!noteId) return
  const map = readDraftMap()
  if (!(noteId in map)) return
  delete map[noteId]
  writeDraftMap(map)
}
