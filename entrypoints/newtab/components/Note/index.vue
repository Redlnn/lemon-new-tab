<script setup lang="ts">
import 'element-plus/theme-chalk/src/dialog.scss'
import '@newtab/styles/dialog.scss'
import '@newtab/styles/note.scss'
import { OnLongPress } from '@vueuse/components'
import { useEventListener, useTimeoutFn } from '@vueuse/core'

import { useLocale, type DropdownInstance, type InputInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Plus from '~icons/fa7-solid/plus'
import PinOff from '~icons/fluent/pin-off-16-regular'
import Save from '~icons/ic/baseline-save'
import CheckRound from '~icons/ic/round-check'
import CloseRound from '~icons/ic/round-close'
import Code from '~icons/ic/round-code'
import ContentCopyRound from '~icons/ic/round-content-copy'
import DeleteOutline from '~icons/ic/round-delete-outline'
import DescriptionRound from '~icons/ic/round-description'
import FileDownload from '~icons/ic/round-file-download'
import ImageRound from '~icons/ic/round-image'
import KeyboardArrowLeftRound from '~icons/ic/round-keyboard-arrow-left'
import RoundModeEditIcon from '~icons/ic/round-mode-edit'
import MoreVertRound from '~icons/ic/round-more-vert'
import NotesRound from '~icons/ic/round-notes'
import Pin from '~icons/ic/round-push-pin'
import SearchRound from '~icons/ic/round-search'

import { downloadBlob } from '@/shared/download'
import { createRandomId } from '@/shared/id'
import {
  deleteNote,
  getNoteTitle,
  listNotes,
  noteStorage,
  NoteSaveError,
  saveNote,
  setNotePinned,
  type NoteRecord,
} from '@/shared/notes'
import { useSettingsStore } from '@/shared/settings'
import { assertBrowserNoteSnapshotSize } from '@/shared/webdavSync/browserData'

import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useVisualWindowSize } from '@newtab/composables/useVisualWindowSize'
import { splitHighlightSegments, tokenizeSearchQuery } from '@newtab/shared/searchHighlight'
import { isOnlyTouchDevice, isTouchEvent } from '@newtab/shared/touch'

import { exportNoteFrameToPng } from './exportNoteImage'
import MilkdownEditorWrapper from './MilkdownEditorWrapper.vue'
import {
  clearNoteCrashDraft,
  loadNoteCrashDrafts,
  saveNoteCrashDraft,
  type NoteCrashDraft,
} from './noteCrashDraft'
import {
  buildNoteExportFileName,
  buildNoteMarkdown,
  markdownToPlainText,
  matchNoteQuery,
} from './noteUtils'

const COLLAPSE_BREAKPOINT = 640
const CRASH_DRAFT_DEBOUNCE_MS = 500
type NoteMode = 'idle' | 'list' | 'view' | 'edit'

const { t, i18next } = useTranslation('newtab')
const { t: tElement } = useLocale()
const settings = useSettingsStore()
const perf = usePerfClasses(() => settings.perf.dialog)
const noteMenuPopperClass = perf('context-menu-popper', { extra: 'note-context-menu' })
const { width } = useVisualWindowSize()
const opened = defineModel<boolean>({ required: true })
const { isComposing } = useImeAwareDialog()
const isCompact = computed(() => width.value < COLLAPSE_BREAKPOINT)
const mode = ref<NoteMode>('idle')
const notes = ref<NoteRecord[]>([])
const selected = ref<NoteRecord | null>(null)
const draft = ref<NoteRecord>(createDraft())
const pendingCrashDraft = ref<NoteCrashDraft | null>(null)
const searchQuery = ref('')
const isTitleEditing = ref(false)
const titleBeforeEdit = ref<string | undefined>(undefined)
const showCode = ref(false)
const copying = ref(false)
const exporting = ref(false)
const saving = ref(false)
let lastOpenedNoteId: string | null = null
let noteWrites: Promise<unknown> = Promise.resolve()

function enqueueNoteWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = noteWrites.then(operation)
  // 一次失败不应阻塞后续重试。
  noteWrites = result.catch(() => {})
  return result
}

const menuNote = ref<NoteRecord | null>(null)
const menuTrigger = ref({ getBoundingClientRect: () => new DOMRect() })
const menuRef = useTemplateRef<DropdownInstance>('menuRef')
const titleInputRef = useTemplateRef<InputInstance>('titleInputRef')
const searchInputRef = useTemplateRef<HTMLInputElement>('searchInputRef')
const sourceTextareaRef = useTemplateRef<InputInstance>('sourceTextareaRef')
const milkdownRef = useTemplateRef<InstanceType<typeof MilkdownEditorWrapper>>('milkdownRef')

const isReadonly = computed(() => mode.value !== 'edit')
const showAside = computed(() => !isCompact.value || mode.value === 'list')
const isCompactDetail = computed(() => isCompact.value && mode.value !== 'list')
const displayTitle = computed(() => draft.value.title || t('note.untitled'))
const searchTokens = computed(() => tokenizeSearchQuery(searchQuery.value))
const draftDirty = computed(() => {
  const title = draft.value.title?.trim() || undefined
  if (!selected.value) return Boolean(title || draft.value.markdown.trim())
  return selected.value.title !== title || selected.value.markdown !== draft.value.markdown
})

const pendingCrashDraftTitle = computed(() => {
  if (!pendingCrashDraft.value) return ''
  return getNoteTitle(pendingCrashDraft.value) || t('note.untitled')
})

function createDraft(): NoteRecord {
  const now = new Date().toISOString()
  return { id: createRandomId(), markdown: '', createdAt: now, updatedAt: now }
}

const { start: startCrashDraftTimer, stop: cancelCrashDraftTimer } = useTimeoutFn(
  () => {
    if (opened.value && mode.value === 'edit' && draftDirty.value && !isComposing.value) {
      saveNoteCrashDraft(draft.value, selected.value)
    }
  },
  CRASH_DRAFT_DEBOUNCE_MS,
  { immediate: false },
)

function flushCrashDraftNow() {
  cancelCrashDraftTimer()
  if (!opened.value || mode.value !== 'edit' || !draftDirty.value) return
  saveNoteCrashDraft(draft.value, selected.value)
}

function scheduleCrashDraftSave() {
  cancelCrashDraftTimer()
  if (!opened.value || mode.value !== 'edit' || !draftDirty.value || isComposing.value) return
  startCrashDraftTimer()
}

function checkRecoverableCrashDraft(excludeNoteId?: string) {
  const drafts = loadNoteCrashDrafts()
  for (const recovered of drafts) {
    const hasContent = Boolean(recovered.title?.trim() || recovered.markdown.trim())
    if (!hasContent) {
      clearNoteCrashDraft(recovered.noteId)
      continue
    }
    if (!recovered.isNew) {
      const existing = notes.value.find((note) => note.id === recovered.noteId)
      if (
        existing &&
        (existing.title?.trim() || undefined) === (recovered.title?.trim() || undefined) &&
        existing.markdown === recovered.markdown
      ) {
        clearNoteCrashDraft(recovered.noteId)
        continue
      }
    }
    if (excludeNoteId && recovered.noteId === excludeNoteId) {
      continue
    }
    pendingCrashDraft.value = recovered
    return
  }
  pendingCrashDraft.value = null
}

async function refreshNotes() {
  notes.value = await listNotes()
}

function focusBodyEditor() {
  void nextTick(() => {
    if (showCode.value) sourceTextareaRef.value?.focus()
    else milkdownRef.value?.focus()
  })
}

function openInitialDesktopNote() {
  if (isCompact.value || notes.value.length === 0) return
  const initial =
    (lastOpenedNoteId && notes.value.find((note) => note.id === lastOpenedNoteId)) ||
    notes.value[0]!
  selected.value = { ...initial }
  draft.value = { ...initial }
  lastOpenedNoteId = initial.id
  mode.value = 'view'
}

function resetView(
  nextMode: Extract<NoteMode, 'idle' | 'list'> = isCompact.value ? 'list' : 'idle',
) {
  cancelCrashDraftTimer()
  selected.value = null
  draft.value = createDraft()
  mode.value = nextMode
  isTitleEditing.value = false
  showCode.value = false
  closeMenu()
}

async function load() {
  searchQuery.value = ''
  resetView()
  await refreshNotes()
  checkRecoverableCrashDraft()
  openInitialDesktopNote()
}

async function resolveUnsaved(): Promise<boolean> {
  if (!draftDirty.value) return true
  try {
    await ElMessageBox.confirm(t('note.unsaved'), t('common.warning'), {
      confirmButtonText: t('common.save'),
      cancelButtonText: t('note.discard'),
      distinguishCancelAndClose: true,
      type: 'warning',
    })
  } catch (reason) {
    if (reason === 'cancel') {
      cancelCrashDraftTimer()
      clearNoteCrashDraft(draft.value.id)
      return true
    }
    return false
  }
  return saveCurrent()
}

async function selectNote(note: NoteRecord, nextMode: 'view' | 'edit' = 'view') {
  if (selected.value?.id === note.id) {
    if (nextMode === 'edit') {
      mode.value = 'edit'
      focusBodyEditor()
    }
    return
  }
  if (!(await resolveUnsaved())) return
  const next = { ...note }
  draft.value = next
  selected.value = { ...next }
  lastOpenedNoteId = note.id
  mode.value = nextMode
  isTitleEditing.value = false
  showCode.value = false
  closeMenu()
  if (nextMode === 'edit') focusBodyEditor()
}

async function createNote() {
  if (!(await resolveUnsaved())) return
  searchQuery.value = ''
  selected.value = null
  draft.value = createDraft()
  mode.value = 'edit'
  titleBeforeEdit.value = undefined
  isTitleEditing.value = true
  showCode.value = false
  closeMenu()
  nextTick(() => titleInputRef.value?.focus())
}

async function restoreCrashDraft() {
  const recovered = pendingCrashDraft.value
  if (!recovered) return
  if (!(await resolveUnsaved())) return

  searchQuery.value = ''
  const existing = recovered.isNew
    ? undefined
    : notes.value.find((note) => note.id === recovered.noteId)

  if (existing) {
    if (recovered.baseUpdatedAt && existing.updatedAt !== recovered.baseUpdatedAt) {
      ElMessage.warning(t('note.draftOutdatedWarning'))
    }
    selected.value = { ...existing }
    lastOpenedNoteId = existing.id
    draft.value = {
      ...existing,
      title: recovered.title,
      markdown: recovered.markdown,
    }
  } else {
    if (!recovered.isNew) {
      ElMessage.warning(t('note.draftSourceDeleted'))
    }
    selected.value = null
    draft.value = {
      id: createRandomId(),
      ...(recovered.title ? { title: recovered.title } : {}),
      markdown: recovered.markdown,
      createdAt: recovered.savedAt,
      updatedAt: recovered.savedAt,
    }
  }

  if (draft.value.id !== recovered.noteId) {
    clearNoteCrashDraft(recovered.noteId)
  }
  mode.value = 'edit'
  isTitleEditing.value = false
  showCode.value = false
  closeMenu()
  saveNoteCrashDraft(draft.value, selected.value)
  checkRecoverableCrashDraft(draft.value.id)
  focusBodyEditor()
}

function discardCrashDraft() {
  const discardedId = pendingCrashDraft.value?.noteId
  pendingCrashDraft.value = null
  if (discardedId) {
    clearNoteCrashDraft(discardedId)
  }
  const activeEditingId = mode.value === 'edit' && draftDirty.value ? draft.value.id : undefined
  checkRecoverableCrashDraft(activeEditingId)
}

async function saveCurrent() {
  if (saving.value) return false
  isTitleEditing.value = false
  draft.value.title = draft.value.title?.trim() || undefined
  saving.value = true
  const submitted = { ...draft.value }
  const before = selected.value ? { ...selected.value } : undefined
  try {
    const saved = await enqueueNoteWrite(() =>
      saveNote(
        before ? submitted : { ...submitted, title: getNoteTitle(submitted) || undefined },
        before,
        assertBrowserNoteSnapshotSize,
      ),
    )
    if (draft.value.id === saved.id) {
      selected.value = saved
      lastOpenedNoteId = saved.id
      // 等待落盘时仍可输入，只合并未继续修改的字段。
      if (draft.value.title === submitted.title) draft.value.title = saved.title
      if (draft.value.markdown === submitted.markdown) draft.value.markdown = saved.markdown
      draft.value.updatedAt = saved.updatedAt
      draft.value.pinned = saved.pinned
    }
    if (!draftDirty.value) {
      cancelCrashDraftTimer()
      clearNoteCrashDraft(saved.id)
      if (pendingCrashDraft.value?.noteId === saved.id) {
        checkRecoverableCrashDraft()
      }
    }
    await refreshNotes()
    ElMessage.success(t('note.saved'))
    return !draftDirty.value
  } catch (error) {
    showSaveError(error)
    return false
  } finally {
    saving.value = false
  }
}

function enterEditMode() {
  mode.value = 'edit'
  focusBodyEditor()
}

async function finishEdit() {
  if (draftDirty.value) {
    const saved = await saveCurrent()
    if (!saved) return
  }
  isTitleEditing.value = false
  showCode.value = false
  if (!selected.value) {
    resetView()
    openInitialDesktopNote()
    return
  }
  mode.value = 'view'
}

function showSaveError(error: unknown) {
  ElMessage.error(t(`note.${error instanceof NoteSaveError ? error.code : 'saveFailed'}`))
}

function finishTitleEdit() {
  isTitleEditing.value = false
  draft.value.title = draft.value.title?.trim() || undefined
}

function editTitle() {
  if (mode.value !== 'edit') return
  titleBeforeEdit.value = draft.value.title
  isTitleEditing.value = true
  nextTick(() => titleInputRef.value?.focus())
}

function submitTitle() {
  finishTitleEdit()
  focusBodyEditor()
}

function cancelTitleEdit() {
  draft.value.title = titleBeforeEdit.value
  isTitleEditing.value = false
}

function clearSearch() {
  searchQuery.value = ''
  searchInputRef.value?.focus()
}

async function backToList() {
  if (!(await resolveUnsaved())) return
  resetView('list')
}

async function beforeClose(done: () => void) {
  if (await resolveUnsaved()) done()
}

const { handleClickCapture, suppressUntilPointerUp, isSuppressed } = useDragClickGuard()

function openMenu(event: MouseEvent | PointerEvent, note: NoteRecord) {
  menuNote.value = note
  const rect =
    event.clientX === 0 && event.clientY === 0 && event.currentTarget instanceof HTMLElement
      ? event.currentTarget.getBoundingClientRect()
      : DOMRect.fromRect({ x: event.clientX, y: event.clientY })
  menuTrigger.value = { getBoundingClientRect: () => rect }
  menuRef.value?.handleOpen()
}

function handleNoteContextMenu(event: MouseEvent, note: NoteRecord) {
  if (isSuppressed()) return
  openMenu(event, note)
}

function handleNoteLongPress(event: PointerEvent, note: NoteRecord) {
  if (!isTouchEvent(event)) return
  suppressUntilPointerUp()
  openMenu(event, note)
}

function closeMenu() {
  menuRef.value?.handleClose()
  menuNote.value = null
}

// 弹窗内快捷键：Esc 逐层退出（菜单 → 标题编辑 → 搜索清空），Ctrl/Cmd+F 搜索，Ctrl/Cmd+S 保存。
useEventListener(
  window,
  'keydown',
  (event) => {
    if (!opened.value || event.isComposing || isComposing.value) return

    if (event.key === 'Escape') {
      if (menuNote.value) {
        event.preventDefault()
        event.stopImmediatePropagation()
        closeMenu()
        return
      }
      if (isTitleEditing.value) {
        event.preventDefault()
        event.stopImmediatePropagation()
        cancelTitleEdit()
        return
      }
      if (document.activeElement === searchInputRef.value && searchQuery.value.length > 0) {
        event.preventDefault()
        event.stopImmediatePropagation()
        searchQuery.value = ''
        return
      }
    }

    const hasMod = (event.metaKey || event.ctrlKey) && !event.altKey
    if (hasMod && event.key.toLowerCase() === 's' && mode.value === 'edit') {
      event.preventDefault()
      event.stopPropagation()
      void saveCurrent()
      return
    }

    if (hasMod && event.key.toLowerCase() === 'f' && showAside.value) {
      event.preventDefault()
      event.stopPropagation()
      searchInputRef.value?.focus()
      searchInputRef.value?.select()
    }
  },
  { capture: true },
)

useEventListener(window, 'pagehide', flushCrashDraftNow)
useEventListener(document, 'visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushCrashDraftNow()
})

async function handleMenuCommand(command: 'pin' | 'edit' | 'delete') {
  const note = menuNote.value
  closeMenu()
  if (!note) return
  if (command === 'edit') await selectNote(note, 'edit')
  else if (command === 'pin') await togglePinned(note)
  else await removeNote(note)
}

async function togglePinned(note: NoteRecord) {
  try {
    const saved = await setNotePinned(note.id, !note.pinned, assertBrowserNoteSnapshotSize)
    if (saved && selected.value?.id === saved.id) {
      selected.value = { ...selected.value, pinned: saved.pinned }
      draft.value.pinned = saved.pinned
    }
    await refreshNotes()
  } catch (error) {
    showSaveError(error)
  }
}

async function removeNote(note: NoteRecord) {
  if (selected.value?.id === note.id && !(await resolveUnsaved())) return
  try {
    await ElMessageBox.confirm(
      t('note.deleteConfirm', { title: getNoteTitle(note) || t('note.untitled') }),
      t('common.warning'),
      {
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel'),
        type: 'warning',
      },
    )
  } catch {
    return
  }
  try {
    await deleteNote(note.id)
    clearNoteCrashDraft(note.id)
    if (pendingCrashDraft.value?.noteId === note.id) {
      const activeEditingId = mode.value === 'edit' && draftDirty.value ? draft.value.id : undefined
      checkRecoverableCrashDraft(activeEditingId)
    }
    const wasSelected = selected.value?.id === note.id
    if (lastOpenedNoteId === note.id) lastOpenedNoteId = null
    await refreshNotes()
    if (wasSelected) {
      resetView(isCompact.value ? 'list' : 'idle')
      openInitialDesktopNote()
    }
  } catch (error) {
    showSaveError(error)
  }
}

async function exportNoteImage() {
  if (showCode.value) return
  const source = document.querySelector<HTMLElement>('.note-editor-frame')
  if (!source || exporting.value || copying.value) return
  exporting.value = true
  try {
    const blob = await exportNoteFrameToPng(source)
    downloadBlob(blob, buildNoteExportFileName(draft.value, t('note.untitled'), 'png'))
    ElMessage.success(t('note.exported'))
  } catch (e) {
    ElMessage.error(t('note.exportFailed'))
    console.error(e)
  } finally {
    exporting.value = false
  }
}

async function copyNoteImage() {
  if (showCode.value) return
  const source = document.querySelector<HTMLElement>('.note-editor-frame')
  if (!source || exporting.value || copying.value) return
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    ElMessage.error(t('note.copyFailed'))
    return
  }
  copying.value = true
  try {
    const pngPromise = exportNoteFrameToPng(source)
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngPromise })])
    } catch (err) {
      // 部分浏览器不接受 Promise 形式的 ClipboardItem，降级为先生成 Blob 再写入。
      const blob = await pngPromise
      if (!blob) throw err
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    }
    ElMessage.success(t('common.copied'))
  } catch (e) {
    ElMessage.error(t('note.copyFailed'))
    console.error(e)
  } finally {
    copying.value = false
  }
}

function exportNoteMarkdown() {
  const markdown = buildNoteMarkdown(draft.value)
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
  downloadBlob(blob, buildNoteExportFileName(draft.value, t('note.untitled'), 'md'))
  ElMessage.success(t('note.exportedMarkdown'))
}

async function copyNoteContent(format: 'markdown' | 'plain') {
  const text =
    format === 'markdown'
      ? buildNoteMarkdown(draft.value)
      : markdownToPlainText(draft.value.markdown, draft.value.title)
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(t('common.copied'))
  } catch (e) {
    ElMessage.error(t('note.copyFailed'))
    console.error(e)
  }
}

function handleExportCommand(command: 'markdown' | 'image') {
  if (command === 'markdown') exportNoteMarkdown()
  else void exportNoteImage()
}

function handleCopyCommand(command: 'markdown' | 'plain' | 'image') {
  if (command === 'image') void copyNoteImage()
  else void copyNoteContent(command)
}

function handleCompactMoreCommand(
  command:
    | 'toggleSource'
    | 'copyMarkdown'
    | 'copyPlain'
    | 'copyImage'
    | 'exportMarkdown'
    | 'exportImage',
) {
  if (command === 'toggleSource') showCode.value = !showCode.value
  else if (command === 'copyMarkdown') void copyNoteContent('markdown')
  else if (command === 'copyPlain') void copyNoteContent('plain')
  else if (command === 'copyImage') void copyNoteImage()
  else if (command === 'exportMarkdown') exportNoteMarkdown()
  else void exportNoteImage()
}

const dateFormatters = computed(() => {
  const locale = i18next.language
  return {
    time: new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }),
    date: new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }),
    year: new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }),
  }
})

const noteItems = computed(() => {
  const today = new Date()
  const todayYear = today.getFullYear()
  const todayStartMs = new Date(todayYear, today.getMonth(), today.getDate()).getTime()
  const tokens = searchTokens.value

  const items: {
    note: NoteRecord
    title: string
    preview: string | undefined
    time: string
  }[] = []

  for (const note of notes.value) {
    const title = getNoteTitle(note) || t('note.untitled')
    const { matched, snippet } = matchNoteQuery(note, title, tokens)
    if (!matched) continue
    items.push({
      note,
      title,
      preview: snippet || (isCompact.value ? getNotePreview(note.markdown) : undefined),
      time: formatNoteTime(note.updatedAt, todayYear, todayStartMs),
    })
  }
  return items
})

function getNotePreview(markdown: string): string {
  const withoutHeading = markdown.replace(/^\s*#{1,6}[ \t]+[^\r\n]*(?:\r?\n|$)/, '')
  return (
    markdownToPlainText(withoutHeading)
      .match(/\S[^\r\n]*/)?.[0]
      ?.trim() ?? ''
  )
}

function formatNoteTime(updatedAt: string, todayYear: number, todayStartMs: number): string {
  const date = new Date(updatedAt)
  const dateStartMs = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const daysAgo = Math.round((todayStartMs - dateStartMs) / 86_400_000)
  if (daysAgo >= 0 && daysAgo <= 2) {
    return t(`note.time.${['today', 'yesterday', 'dayBeforeYesterday'][daysAgo]}`, {
      time: dateFormatters.value.time.format(date),
    })
  }
  return dateFormatters.value[date.getFullYear() === todayYear ? 'date' : 'year'].format(date)
}

watch(
  [() => draft.value.title, () => draft.value.markdown, mode, draftDirty, isComposing, opened],
  () => {
    if (!opened.value) {
      cancelCrashDraftTimer()
      return
    }
    if (mode.value === 'edit' && draftDirty.value) {
      scheduleCrashDraftSave()
    } else if (!draftDirty.value) {
      cancelCrashDraftTimer()
      if (pendingCrashDraft.value?.noteId !== draft.value.id) {
        clearNoteCrashDraft(draft.value.id)
      }
    }
  },
)

watch(
  opened,
  (visible) => {
    if (visible) void load().catch(showSaveError)
    else cancelCrashDraftTimer()
  },
  { immediate: true },
)

watch(isCompact, (compact) => {
  if (!opened.value) return
  if (compact && mode.value === 'idle') mode.value = 'list'
  else if (!compact && mode.value === 'list') {
    mode.value = 'idle'
    openInitialDesktopNote()
  }
})

const unwatchNotes = noteStorage.watch(() => {
  if (!opened.value) return
  void refreshNotes()
    .then(() => {
      // 未保存草稿保留原基线，保存时才能检测同字段冲突或远端删除。
      if (!selected.value || draftDirty.value || saving.value) return
      const current = notes.value.find((note) => note.id === selected.value?.id)
      if (!current) {
        resetView()
        openInitialDesktopNote()
      } else {
        selected.value = { ...current }
        draft.value = { ...current }
      }
    })
    .catch(showSaveError)
})
onScopeDispose(() => {
  unwatchNotes()
})
</script>

<template>
  <el-dialog
    v-model="opened"
    :width="isCompact ? 'min(460px, 93%)' : 850"
    class="note__dialog"
    :class="{ 'is-compact': isCompact }"
    :draggable="!isOnlyTouchDevice"
    :show-close="false"
    :close-on-press-escape="!isComposing && !isTitleEditing"
    :before-close="beforeClose"
    header-class="dialog-header note-header noselect"
    body-class="note-dialog-body"
    @close="closeMenu"
  >
    <template #header="{ close, titleId }">
      <button
        v-if="isCompactDetail"
        class="dialog-back-btn note-back-btn"
        :aria-label="t('note.backToList')"
        @click="backToList"
      >
        <el-icon :size="20"><component :is="KeyboardArrowLeftRound" /></el-icon>
      </button>

      <div v-if="isCompactDetail" :id="titleId" class="note-header-title-wrap" @mousedown.stop>
        <button
          v-if="!isTitleEditing"
          type="button"
          class="note-title note-title--compact"
          :class="{ 'is-readonly': isReadonly }"
          :disabled="isReadonly"
          @click="editTitle"
        >
          <span class="note-title__text">{{ displayTitle }}</span>
          <RoundModeEditIcon v-if="!isReadonly" class="note-title__edit-icon" aria-hidden="true" />
        </button>
        <el-input
          v-else
          ref="titleInputRef"
          v-model="draft.title"
          size="small"
          :placeholder="displayTitle"
          @keydown.enter.prevent="submitTitle"
          @blur="finishTitleEdit"
        />
      </div>
      <div v-else :id="titleId" class="base-dialog-title">{{ t('note.title') }}</div>

      <div v-if="isCompactDetail" class="note-header-actions" @mousedown.stop>
        <el-button
          v-if="isReadonly"
          class="note-action-btn"
          :icon="RoundModeEditIcon"
          :aria-label="t('note.edit')"
          :title="t('note.edit')"
          @click="enterEditMode"
        />
        <template v-else>
          <el-button
            class="note-action-btn note-action-btn--save"
            :class="{ 'is-dirty': draftDirty }"
            :type="draftDirty ? 'primary' : 'default'"
            :icon="Save"
            :loading="saving"
            :aria-label="t('common.save')"
            :title="t('common.save')"
            @click="saveCurrent"
          />
          <el-button
            class="note-action-btn"
            :icon="CheckRound"
            :aria-label="t('note.finishEdit')"
            :title="t('note.finishEdit')"
            @click="finishEdit"
          />
        </template>

        <el-dropdown
          trigger="click"
          :show-arrow="false"
          :popper-class="noteMenuPopperClass"
          @command="handleCompactMoreCommand"
        >
          <el-button
            class="note-action-btn"
            :class="{ 'is-active': !isReadonly && showCode }"
            :icon="MoreVertRound"
            :loading="exporting || copying"
            :aria-label="t('a11y.openActionsMenu')"
            :title="t('a11y.openActionsMenu')"
          />
          <template #dropdown>
            <el-dropdown-menu class="noselect">
              <el-dropdown-item
                v-if="!isReadonly"
                :icon="Code"
                :class="{ 'is-active': showCode }"
                command="toggleSource"
              >
                {{ t('note.toggleSource') }}
              </el-dropdown-item>
              <el-dropdown-item
                :icon="DescriptionRound"
                :divided="!isReadonly"
                command="copyMarkdown"
              >
                {{ t('note.copyMarkdown') }}
              </el-dropdown-item>
              <el-dropdown-item :icon="NotesRound" command="copyPlain">
                {{ t('note.copyPlainText') }}
              </el-dropdown-item>
              <el-dropdown-item :icon="ImageRound" :disabled="showCode" command="copyImage">
                {{ t('note.copyImage') }}
              </el-dropdown-item>
              <el-dropdown-item :icon="FileDownload" divided command="exportMarkdown">
                {{ t('note.exportMarkdown') }}
              </el-dropdown-item>
              <el-dropdown-item :icon="ImageRound" :disabled="showCode" command="exportImage">
                {{ t('note.export') }}
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>

      <div
        role="button"
        tabindex="0"
        :aria-label="tElement('el.dialog.close')"
        class="base-dialog-close-btn"
        @click="close"
        @keydown.enter="close"
        @keydown.space.prevent="close"
      >
        <component :is="CloseRound" />
      </div>
    </template>

    <div v-if="pendingCrashDraft" class="note-draft-banner noselect">
      <span class="note-draft-banner__text">
        {{ t('note.draftAvailable', { title: pendingCrashDraftTitle }) }}
      </span>
      <span class="note-draft-banner__actions">
        <el-button size="small" type="primary" @click="restoreCrashDraft">
          {{ t('note.restoreDraft') }}
        </el-button>
        <el-button size="small" @click="discardCrashDraft">
          {{ t('note.discardDraft') }}
        </el-button>
      </span>
    </div>

    <div class="note-layout">
      <aside v-if="showAside" class="note-aside-wrapper">
        <div class="note-aside">
          <div class="note-aside-toolbar">
            <div class="note-search-field">
              <SearchRound class="note-search-field__icon" aria-hidden="true" />
              <input
                ref="searchInputRef"
                v-model="searchQuery"
                type="text"
                class="note-search-field__input"
                :placeholder="t('note.searchPlaceholder')"
                :aria-label="t('note.searchPlaceholder')"
                autocomplete="off"
                spellcheck="false"
              />
              <button
                v-if="searchQuery.length > 0"
                type="button"
                class="note-search-field__clear"
                :aria-label="t('note.clearSearch')"
                @click="clearSearch"
              >
                <CloseRound class="note-search-field__clear-icon" />
              </button>
            </div>
            <el-button
              :icon="Plus"
              type="primary"
              class="note-create"
              plain
              :aria-label="t('note.create')"
              :title="t('note.create')"
              @click="createNote"
            />
          </div>
          <el-scrollbar class="note-aside-scroll" @scroll="closeMenu">
            <div class="note-aside-list">
              <OnLongPress
                v-for="{ note, title, preview, time } in noteItems"
                :key="note.id"
                as="div"
                class="note-aside-item"
                :class="{ 'is-active': selected?.id === note.id }"
                @click.capture="handleClickCapture"
                @contextmenu.stop.prevent="handleNoteContextMenu($event, note)"
                @trigger="handleNoteLongPress($event, note)"
              >
                <button type="button" class="note-aside-main" @click="selectNote(note)">
                  <span class="note-aside-title">
                    <component :is="Pin" v-if="note.pinned" class="note-pin-icon" />
                    <template
                      v-for="(seg, idx) in splitHighlightSegments(title, searchTokens)"
                      :key="idx"
                    >
                      <mark v-if="seg.matched" class="note-search-mark">{{ seg.text }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </span>
                  <span v-if="preview" class="note-aside-preview">
                    <template
                      v-for="(seg, idx) in splitHighlightSegments(preview, searchTokens)"
                      :key="idx"
                    >
                      <mark v-if="seg.matched" class="note-search-mark">{{ seg.text }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </span>
                  <span class="note-aside-modified-time">{{ time }}</span>
                </button>
                <button
                  type="button"
                  class="note-aside-more"
                  :aria-label="t('a11y.openActionsMenu')"
                  @click.stop="openMenu($event, note)"
                >
                  <el-icon><MoreVertRound /></el-icon>
                </button>
              </OnLongPress>
              <p v-if="notes.length === 0" class="note-list-empty">{{ t('note.listEmpty') }}</p>
              <p v-else-if="noteItems.length === 0" class="note-list-empty">
                {{ t('note.searchEmpty') }}
              </p>
            </div>
          </el-scrollbar>
        </div>
      </aside>
      <main v-if="!isCompact || mode !== 'list'" class="note-main">
        <template v-if="mode === 'idle'">
          <section class="note-empty-state">
            <p>{{ t('note.empty') }}</p>
            <el-button :icon="Plus" type="primary" @click="createNote">
              {{ t('note.create') }}
            </el-button>
          </section>
        </template>
        <template v-else>
          <div v-if="!isCompactDetail" class="note-actions-container">
            <div class="note-title-wrap">
              <button
                v-if="!isTitleEditing"
                type="button"
                class="note-title"
                :class="{ 'is-readonly': isReadonly }"
                :disabled="isReadonly"
                @click="editTitle"
              >
                <span class="note-title__text">{{ displayTitle }}</span>
                <RoundModeEditIcon
                  v-if="!isReadonly"
                  class="note-title__edit-icon"
                  aria-hidden="true"
                />
              </button>
              <el-input
                v-else
                ref="titleInputRef"
                v-model="draft.title"
                :placeholder="displayTitle"
                @keydown.enter.prevent="submitTitle"
                @blur="finishTitleEdit"
              />
            </div>
            <div class="note-actions">
              <el-dropdown
                trigger="click"
                :show-arrow="false"
                :popper-class="noteMenuPopperClass"
                @command="handleCopyCommand"
              >
                <el-button
                  class="note-action-btn"
                  :icon="ContentCopyRound"
                  :loading="copying"
                  :aria-label="t('note.copy')"
                  :title="t('note.copy')"
                />
                <template #dropdown>
                  <el-dropdown-menu class="noselect">
                    <el-dropdown-item :icon="DescriptionRound" command="markdown">
                      {{ t('note.copyMarkdown') }}
                    </el-dropdown-item>
                    <el-dropdown-item :icon="NotesRound" command="plain">
                      {{ t('note.copyPlainText') }}
                    </el-dropdown-item>
                    <el-dropdown-item :icon="ImageRound" :disabled="showCode" command="image">
                      {{ t('note.copyImage') }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>

              <el-dropdown
                trigger="click"
                :show-arrow="false"
                :popper-class="noteMenuPopperClass"
                @command="handleExportCommand"
              >
                <el-button
                  class="note-action-btn"
                  :icon="FileDownload"
                  :loading="exporting"
                  :aria-label="t('note.exportMenu')"
                  :title="t('note.exportMenu')"
                />
                <template #dropdown>
                  <el-dropdown-menu class="noselect">
                    <el-dropdown-item :icon="DescriptionRound" command="markdown">
                      {{ t('note.exportMarkdown') }}
                    </el-dropdown-item>
                    <el-dropdown-item :icon="ImageRound" :disabled="showCode" command="image">
                      {{ t('note.export') }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>

              <el-button
                v-if="isReadonly"
                class="note-action-btn"
                :icon="RoundModeEditIcon"
                :aria-label="t('note.edit')"
                :title="t('note.edit')"
                @click="enterEditMode"
              />
              <template v-else>
                <el-button
                  class="note-action-btn"
                  :class="{ 'is-active': showCode }"
                  :icon="Code"
                  :aria-label="t('note.toggleSource')"
                  :title="t('note.toggleSource')"
                  @click="showCode = !showCode"
                />
                <el-button
                  class="note-action-btn note-action-btn--save"
                  :class="{ 'is-dirty': draftDirty }"
                  :type="draftDirty ? 'primary' : 'default'"
                  :icon="Save"
                  :loading="saving"
                  :aria-label="t('common.save')"
                  :title="t('common.save')"
                  @click="saveCurrent"
                />
                <el-button
                  class="note-action-btn"
                  :icon="CheckRound"
                  :aria-label="t('note.finishEdit')"
                  :title="t('note.finishEdit')"
                  @click="finishEdit"
                />
              </template>
            </div>
          </div>
          <div class="note-content-container">
            <el-input
              v-if="showCode"
              ref="sourceTextareaRef"
              v-model="draft.markdown"
              type="textarea"
              resize="none"
            />
            <MilkdownEditorWrapper
              v-else
              ref="milkdownRef"
              :key="draft.id"
              v-model:content="draft.markdown"
              :readonly="isReadonly"
            />
          </div>
        </template>
      </main>
    </div>
    <el-dropdown
      ref="menuRef"
      :virtual-ref="menuTrigger"
      :show-arrow="false"
      virtual-triggering
      trigger="contextmenu"
      placement="bottom-start"
      :popper-options="{ modifiers: [{ name: 'offset', options: { offset: [0, 0] } }] }"
      :popper-class="noteMenuPopperClass"
      @command="handleMenuCommand"
      @visible-change="
        (visible: boolean) => {
          if (!visible) menuNote = null
        }
      "
    >
      <template #dropdown>
        <el-dropdown-menu class="noselect">
          <el-dropdown-item :icon="menuNote?.pinned ? PinOff : Pin" command="pin">
            {{ t(menuNote?.pinned ? 'note.unpin' : 'note.pin') }}
          </el-dropdown-item>
          <el-dropdown-item :icon="RoundModeEditIcon" command="edit">
            {{ t('common.edit') }}
          </el-dropdown-item>
          <el-dropdown-item :icon="DeleteOutline" command="delete" class="is-danger" divided>
            {{ t('common.delete') }}
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </el-dialog>
</template>

<style lang="scss">
.note-dialog-body {
  display: flex;
  flex-grow: 1;
  flex-direction: column;
  min-height: 0;
}

.note-draft-banner {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  margin: 0 14px 10px;
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-primary);
  background-color: color-mix(
    in oklch,
    var(--el-color-primary) 12%,
    var(--le-dialog-card-background)
  );
  border: 1px solid color-mix(in oklch, var(--el-color-primary) 30%, transparent);
  border-radius: var(--le-radius-inner);

  &__text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__actions {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
  }
}

.note-layout {
  display: flex;
  flex: 1;
  gap: 14px;
  width: 100%;
  min-height: 0;
  padding: 0 14px 14px;
}

.note-aside-wrapper {
  flex-shrink: 0;
  overflow: hidden;
  background-color: var(--le-dialog-aside-background);
  border-radius: var(--le-radius-surface);
  box-shadow: var(--el-box-shadow);
  transition: background-color var(--el-transition-duration-fast) ease;
}

.note-aside {
  display: flex;
  flex-direction: column;
  width: 224px;
  height: 100%;
  padding: 10px;
  overflow: hidden;
}

.note-aside-toolbar {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
  align-items: center;
  margin-bottom: 10px;
}

.note-search-field {
  box-sizing: border-box;
  display: flex;
  flex: 1;
  gap: 6px;
  align-items: center;
  min-width: 0;
  height: 34px;
  padding: 0 10px;
  background-color: var(--le-dialog-card-background);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-inner);
  transition:
    border-color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  &:focus-within {
    border-color: var(--el-color-primary);
  }

  &__icon {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    color: var(--el-text-color-secondary);
  }

  &__input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    margin: 0;
    font-family: inherit;
    font-size: var(--el-font-size-extra-small);
    color: var(--el-text-color-primary);
    outline: none;
    background: transparent;
    border: 0;

    &::placeholder {
      color: var(--el-text-color-placeholder);
    }
  }

  &__clear {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background-color: var(--el-fill-color);
    border: 0;
    border-radius: 50%;
    transition:
      color var(--el-transition-duration-fast) ease,
      background-color var(--el-transition-duration-fast) ease;

    &:hover,
    &:focus-visible {
      color: var(--el-text-color-primary);
      background-color: var(--el-fill-color-dark);
    }

    &-icon {
      width: 12px;
      height: 12px;
    }
  }
}

.note-create.el-button {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  padding: 0;
  margin: 0;
  border: 0;
  border-radius: var(--le-radius-inner);

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }
}

.note-aside-scroll {
  flex: 1;
  min-height: 0;
}

.note-aside-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.note-aside-item {
  display: flex;
  gap: 2px;
  align-items: center;
  width: 100%;
  background-color: transparent;
  border: 1px solid transparent;
  border-radius: var(--le-radius-inner);
  transition:
    background-color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease;

  &:hover {
    background-color: var(--le-dialog-item-hover-background);

    .note-aside-more {
      opacity: 0.72;
    }
  }

  &:focus-within .note-aside-more {
    opacity: 0.72;
  }

  &.is-active {
    background-color: var(--le-dialog-item-active-background);
    border-color: color-mix(in oklch, var(--el-color-primary) 34%, transparent);

    .note-aside-title {
      color: var(--el-color-primary-dark-2);
    }
  }
}

html.dark .note-aside-item.is-active .note-aside-title {
  color: var(--el-color-primary);
}

.note-aside-main {
  flex: 1;
  min-width: 0;
  padding: 8px 12px;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: inherit;

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }
}

.note-aside-more {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-right: 4px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--le-radius-small);
  opacity: 0;
  transition:
    opacity var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease;

  @media (hover: none) {
    width: 32px;
    height: 32px;
    opacity: 0.72;
  }

  &:hover,
  &:focus-visible {
    color: var(--el-text-color-primary);
    background-color: var(--le-dialog-item-hover-background);
    opacity: 1 !important;
  }
}

.note-aside-title,
.note-aside-modified-time {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note-aside-title {
  margin-bottom: 2px;
  font-size: var(--el-font-size-small);
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.note-aside-preview {
  display: -webkit-box;
  margin-bottom: 2px;
  overflow: hidden;
  -webkit-line-clamp: 2;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.45;
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;
  opacity: 0.85;
  -webkit-box-orient: vertical;
}

.note-search-mark {
  padding: 0 2px;
  color: inherit;
  background-color: color-mix(in oklch, var(--el-color-primary) 28%, transparent);
  border-radius: 3px;
}

.note-pin-icon {
  width: 13px;
  height: 13px;
  margin-right: 4px;
  vertical-align: -2px;
  color: var(--el-color-primary);
}

.note-aside-modified-time {
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-secondary);
}

.note-list-empty {
  margin: 20px 8px;
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-secondary);
  text-align: center;
}

.note-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.note-empty-state {
  display: grid;
  flex: 1;
  gap: 16px;
  place-content: center;
  justify-items: center;
  color: var(--el-text-color-secondary);
}

.note-actions-container {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  margin-bottom: 10px;
}

.note-title-wrap {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
}

.note-title {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  max-width: 100%;
  height: 32px;
  padding: 0 10px;
  font-size: 16px;
  font-weight: 700;
  color: var(--el-text-color-primary);
  text-align: left;
  cursor: text;
  background: transparent;
  border: 0;
  border-radius: var(--le-radius-inner);
  transition: background-color var(--el-transition-duration-fast) ease;

  &:not(.is-readonly):hover {
    background-color: var(--le-dialog-item-hover-background);

    .note-title__edit-icon {
      opacity: 0.7;
    }
  }

  &.is-readonly {
    cursor: default;
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }

  &__text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__edit-icon {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    color: var(--el-text-color-secondary);
    opacity: 0.35;
    transition: opacity var(--el-transition-duration-fast) ease;
  }
}

.note-actions {
  display: inline-flex;
  flex-shrink: 0;
  gap: 2px;
  align-items: center;
  height: 32px;
  padding: 2px;
  background-color: var(--le-dialog-control-background);
  border-radius: 999px;
  box-shadow: var(--el-box-shadow-light);
  transition: background-color var(--el-transition-duration-fast) ease;

  .note-action-btn.el-button {
    width: 28px;
    height: 28px;
    margin-left: 0;
    border-radius: 50%;

    &:not(.el-button--primary, .is-active) {
      color: var(--el-text-color-regular);

      &:hover,
      &:focus-visible {
        color: var(--el-text-color-primary);
        background-color: color-mix(in oklch, var(--el-text-color-primary) 10%, transparent);
      }
    }

    &.is-active {
      background-color: color-mix(in oklch, var(--el-color-primary) 20%, transparent);
    }
  }

  .note-action-btn--save.is-dirty::after {
    top: -1px;
    right: -1px;
    border-color: var(--le-dialog-control-background);
  }
}

.note-action-btn.el-button {
  position: relative;
  width: 32px;
  height: 32px;
  padding: 0;
  color: var(--el-text-color-secondary);
  background-color: transparent;
  border: 0;
  border-radius: var(--le-radius-inner);
  transition:
    color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--el-text-color-primary);
    background-color: var(--le-dialog-item-hover-background);
  }

  &.is-active {
    color: var(--el-color-primary);
    background-color: var(--le-dialog-item-active-background);
  }

  &.el-button--primary {
    color: var(--le-on-primary, var(--el-color-white));
    background-color: var(--el-color-primary);

    &:hover,
    &:focus-visible {
      color: var(--le-on-primary, var(--el-color-white));
      background-color: var(--el-color-primary-light-3);
    }
  }
}

.note-action-btn--save.is-dirty::after {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 8px;
  height: 8px;
  pointer-events: none;
  content: '';
  background-color: var(--el-color-warning);
  border: 2px solid var(--le-dialog-surface-background);
  border-radius: 50%;
}

.note-content-container {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-surface);
}

.note-content-container .el-textarea,
.note-content-container .el-textarea__inner {
  height: 100%;
}

.note-content-container .el-textarea__inner {
  padding: 20px 24px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: var(--el-font-size-small);
  line-height: 1.7;
  color: var(--note-paper-text);
  background-color: var(--note-paper-background);
  border-radius: var(--le-radius-surface);
  box-shadow: none;
}

.is-compact .note-draft-banner {
  margin: 0 8px 6px;
}

.is-compact .note-layout {
  position: relative;
  gap: 0;
  padding: 0 8px 8px;
}

.is-compact .note-aside-wrapper {
  position: absolute;
  inset: 0 8px 8px;
  z-index: 2;
  background-color: transparent;
  border-radius: 0;
  box-shadow: none;
}

.is-compact .note-aside {
  width: 100%;
  padding: 0;
}

.is-compact .note-aside-item:not(.is-active) {
  background-color: var(--le-dialog-card-background);
}

.note-header-title-wrap {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
}

.note-title--compact {
  padding: 4px 6px;
  font-size: 15px;
  line-height: 1.3;
}

.note-header-actions {
  display: inline-flex;
  flex-shrink: 0;
  gap: 2px;
  align-items: center;

  .note-action-btn.el-button {
    width: 30px;
    height: 30px;
    margin-left: 0;
  }
}

.note-context-menu {
  --le-context-menu-min-width: 100px;

  .is-active {
    color: var(--el-color-primary);
  }

  .is-danger {
    color: var(--el-color-danger);
  }
}
</style>
