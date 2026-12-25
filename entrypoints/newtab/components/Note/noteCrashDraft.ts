import { utf8Encoder } from '@/shared/json'
import { MAX_NOTE_BYTES, type NoteRecord } from '@/shared/notes'

const CRASH_DRAFT_STORAGE_KEY = 'lemon-note-crash-draft-v1'
const MAX_STORED_DRAFTS = 8

export interface NoteCrashDraft {
  version: 1
  noteId: string
  isNew: boolean
  baseUpdatedAt?: string
  title?: string
  markdown: string
  savedAt: string
}

interface CrashDraftStoreV2 {
  version: 2
  drafts: Record<string, NoteCrashDraft>
}

function normalizeDraftEntry(raw: unknown): NoteCrashDraft | null {
  if (!raw || typeof raw !== 'object') return null
  const parsed = raw as Partial<NoteCrashDraft>
  if (
    parsed.version !== 1 ||
    typeof parsed.noteId !== 'string' ||
    !parsed.noteId ||
    typeof parsed.isNew !== 'boolean' ||
    typeof parsed.markdown !== 'string' ||
    typeof parsed.savedAt !== 'string'
  ) {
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
}

function readDraftMap(): Record<string, NoteCrashDraft> {
  try {
    const raw = localStorage.getItem(CRASH_DRAFT_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<CrashDraftStoreV2> | Partial<NoteCrashDraft> | null
    if (!parsed || typeof parsed !== 'object') {
      localStorage.removeItem(CRASH_DRAFT_STORAGE_KEY)
      return {}
    }

    // 兼容旧版单槽位格式（v1）
    if (parsed.version === 1) {
      const single = normalizeDraftEntry(parsed)
      return single ? { [single.noteId]: single } : {}
    }

    if (parsed.version === 2 && parsed.drafts && typeof parsed.drafts === 'object') {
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

function writeDraftMap(map: Record<string, NoteCrashDraft>): boolean {
  const entries = Object.values(map).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  if (entries.length === 0) {
    try {
      localStorage.removeItem(CRASH_DRAFT_STORAGE_KEY)
    } catch {
      // 忽略受限环境下的存储清理失败
    }
    return true
  }

  const bounded = entries.slice(0, MAX_STORED_DRAFTS)
  // 若总大小超出配额，优先淘汰最旧的草稿保留最新草稿。
  for (let count = bounded.length; count >= 1; count--) {
    const subset: Record<string, NoteCrashDraft> = {}
    for (const item of bounded.slice(0, count)) {
      subset[item.noteId] = item
    }
    try {
      const payload: CrashDraftStoreV2 = { version: 2, drafts: subset }
      localStorage.setItem(CRASH_DRAFT_STORAGE_KEY, JSON.stringify(payload))
      return true
    } catch {
      // 空间不足时缩减条目数重试
    }
  }
  return false
}

export function loadNoteCrashDrafts(): NoteCrashDraft[] {
  return Object.values(readDraftMap()).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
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

  if (utf8Encoder.encode(JSON.stringify(payload)).byteLength > MAX_NOTE_BYTES) {
    return false
  }

  const map = readDraftMap()
  map[payload.noteId] = payload
  return writeDraftMap(map)
}

export function clearNoteCrashDraft(noteId: string): void {
  if (!noteId) return
  try {
    const map = readDraftMap()
    if (!(noteId in map)) return
    delete map[noteId]
    writeDraftMap(map)
  } catch {
    // 忽略受限环境下的存储清理失败
  }
}
