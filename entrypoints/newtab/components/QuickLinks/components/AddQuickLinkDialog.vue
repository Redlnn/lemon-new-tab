<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import Globe from '~icons/fluent/globe-20-regular'

import { createRandomId } from '@/shared/id'
import { fetchFaviconWithCache, getBuiltinFavicon } from '@/shared/media'
import { CAP_REMOTE_FAVICONS } from '@/shared/platform/capabilities'
import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  useQuickLinksStore,
  type QuickLink,
  type QuickLinkTarget,
} from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'
import { isValidHexColor, normalizeTo6Hex } from '@/shared/theme/utils'
import { formatUrl, isValidUrl } from '@/shared/url'

import FaviconUploader from '@newtab/components/FaviconUploader.vue'
import type { QuickLinkDialogRequest } from '@newtab/composables/appDialogs'
import '@newtab/components/linkEditorDialog.scss'

import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'

import {
  DEFAULT_TEXT_ICON_RADIUS,
  DEFAULT_TEXT_ICON_SHAPE,
  makeTextIcon,
  pickContrastTextColor,
  readTextIcon,
} from '../utils/textIcon'

import QuickLinkGroupSelectDialog from './QuickLinkGroupSelectDialog.vue'
import TextIconEditor, { type TextIconDraft } from './TextIconEditor.vue'

const { t } = useTranslation()
const { isComposing } = useImeAwareDialog()

const quickLinksStore = useQuickLinksStore()
const settings = useSettingsStore()
const showDialog = defineModel<boolean>({ required: true })

const props = defineProps<{
  request: QuickLinkDialogRequest | null
}>()

const emit = defineEmits<{
  saved: []
}>()

const editingId = ref<string | null>(null)
const preservedAutoIcon = ref<{ url: string; favicon: string; faviconSource: 'automatic' } | null>(
  null,
)
const selectGroup = useTemplateRef<InstanceType<typeof QuickLinkGroupSelectDialog>>('selectGroup')
let pendingSelection: { id: string; preferredGroup: string } | undefined
const saving = ref(false)
const addingGroupId = ref<string | null>(null)
const data: QuickLink = reactive({
  url: '',
  title: '',
  favicon: '',
})

const iconMode = ref<'auto' | 'text' | 'image'>('auto')
const defaultThemeHex = normalizeTo6Hex(settings.theme.primaryColor).slice(0, 7)
const themeColor = ref(defaultThemeHex)
const textDraft = ref<TextIconDraft>({
  text: '',
  color: defaultThemeHex,
  hasBackground: false,
  bgColor: defaultThemeHex,
  bgShape: DEFAULT_TEXT_ICON_SHAPE,
  bgRadius: DEFAULT_TEXT_ICON_RADIUS,
  textColorTouched: false,
})
const initial = computed(() => Array.from(data.title.trim())[0] || '')
const textIcon = computed(() => {
  const { text, color, hasBackground, bgColor, bgShape, bgRadius } = textDraft.value
  const safeTextColor = /^#[0-9a-f]{6}$/i.test(color) ? color : themeColor.value
  const safeBgColor = /^#[0-9a-f]{6}$/i.test(bgColor) ? bgColor : themeColor.value
  return makeTextIcon(
    text.trim() || initial.value,
    safeTextColor,
    hasBackground
      ? {
          color: safeBgColor,
          shape: bgShape,
          radius: bgShape === 'rounded' ? bgRadius : undefined,
        }
      : undefined,
  )
})

const isEditing = computed(() => editingId.value !== null)
const dialogTitle = computed(() =>
  t(isEditing.value ? 'quickLinks.editLink' : 'quickLinks.addLink'),
)
const confirmLabel = computed(() => t(isEditing.value ? 'common.save' : 'common.confirm'))

function getThemeColor() {
  const color = getComputedStyle(document.documentElement)
    .getPropertyValue('--el-color-primary')
    .trim()
  return normalizeTo6Hex(isValidHexColor(color) ? color : settings.theme.primaryColor).slice(0, 7)
}

function resetFields() {
  const primary = getThemeColor()
  themeColor.value = primary
  Object.assign(data, { url: '', title: '', favicon: '', faviconSource: undefined })
  iconMode.value = 'auto'
  textDraft.value = {
    text: '',
    color: primary,
    hasBackground: false,
    bgColor: primary,
    bgShape: DEFAULT_TEXT_ICON_SHAPE,
    bgRadius: DEFAULT_TEXT_ICON_RADIUS,
    textColorTouched: false,
  }
  editingId.value = null
  preservedAutoIcon.value = null
  addingGroupId.value = null
}

function prepareAddDialog(groupId?: string) {
  resetFields()
  addingGroupId.value = groupId ?? null
}

function prepareEditDialog(targetRef: QuickLinkTarget) {
  const target = quickLinksStore.getQuickLink(targetRef)
  if (!target?.id) {
    showDialog.value = false
    return
  }
  const primary = getThemeColor()
  themeColor.value = primary
  const parsed = readTextIcon(target.favicon)
  iconMode.value =
    !target.favicon || target.faviconSource === 'automatic' ? 'auto' : parsed ? 'text' : 'image'
  textDraft.value = {
    text: parsed?.text ?? '',
    color: parsed?.color ?? primary,
    hasBackground: Boolean(parsed?.background),
    bgColor: parsed?.background?.color ?? primary,
    bgShape: parsed?.background?.shape ?? DEFAULT_TEXT_ICON_SHAPE,
    bgRadius: parsed?.background?.radius ?? DEFAULT_TEXT_ICON_RADIUS,
    textColorTouched: Boolean(
      parsed?.background &&
        parsed.color &&
        parsed.color.toLowerCase() !== pickContrastTextColor(parsed.background.color).toLowerCase(),
    ),
  }
  editingId.value = target.id
  preservedAutoIcon.value =
    target.faviconSource === 'automatic' && target.favicon
      ? { url: target.url, favicon: target.favicon, faviconSource: 'automatic' }
      : null
  Object.assign(data, {
    url: target.url,
    title: target.title,
    favicon: iconMode.value !== 'image' ? '' : (target.favicon ?? ''),
    faviconSource: target.faviconSource,
  })
}

watch(
  () => props.request,
  (request) => {
    if (!request) return
    if (request.mode === 'add') prepareAddDialog(request.groupId)
    else prepareEditDialog(request.target)
  },
  { immediate: true },
)

async function submit() {
  if (saving.value) return
  saving.value = true
  try {
    await saveLink()
  } finally {
    saving.value = false
  }
}

async function selectDestination() {
  const pending = pendingSelection
  pendingSelection = undefined
  if (!pending || !settings.quickLinks.grouping) return
  const destination = await selectGroup.value?.open({
    title: t(
      settings.quickLinks.folderView
        ? 'quickLinks.folders.selectAddTarget'
        : 'quickLinks.groups.selectAddTarget',
    ),
    currentGroupId: pending.preferredGroup,
  })
  if (!destination || destination === DEFAULT_QUICK_LINK_GROUP_ID) return
  const target = quickLinksStore.findQuickLinkTargetById(pending.id)
  if (!target || typeof target === 'number' || target.groupId !== DEFAULT_QUICK_LINK_GROUP_ID)
    return
  await quickLinksStore.moveQuickLinkToGroup(target.groupId, target.index, destination)
  emit('saved')
}

async function saveLink() {
  const title = data.title.trim()
  if (!title) {
    ElMessage.error(t('quickLinks.addDialog.nameRequiredError'))
    return
  }

  if (!isValidUrl(data.url)) {
    ElMessage.error(t('quickLinks.addDialog.invalidUrlError'))
    return
  }

  const quickLink: QuickLink = { url: formatUrl(data.url), title }
  if (iconMode.value !== 'auto') {
    const icon = iconMode.value === 'text' ? textIcon.value : data.favicon
    if (!icon) {
      ElMessage.warning(t('quickLinks.chooseImage'))
      return
    }
    quickLink.favicon = icon
    quickLink.faviconSource = 'user-selected'
  } else if (preservedAutoIcon.value && preservedAutoIcon.value.url === quickLink.url) {
    quickLink.favicon = preservedAutoIcon.value.favicon
    quickLink.faviconSource = preservedAutoIcon.value.faviconSource
  }

  if (!quickLink.favicon) {
    const builtin = getBuiltinFavicon(quickLink.url)
    if (builtin) {
      quickLink.favicon = builtin
      quickLink.faviconSource = 'automatic'
    }
  }

  if (editingId.value !== null) {
    const target = quickLinksStore.findQuickLinkTargetById(editingId.value)
    if (target === null) {
      ElMessage.warning(t('common.itemUnavailable'))
      return
    }
    if (typeof target === 'number') {
      await quickLinksStore.updateFlatQuickLink(target, quickLink)
    } else {
      await quickLinksStore.updateQuickLinkInGroup(target.groupId, target.index, quickLink)
    }
  } else if (settings.quickLinks.grouping) {
    const fixedGroup =
      props.request?.mode === 'add' && props.request.fromFolder ? addingGroupId.value : null
    if (fixedGroup && !quickLinksStore.groups.some((group) => group.id === fixedGroup)) {
      ElMessage.warning(t('common.itemUnavailable'))
      return
    }
    const id = createRandomId()
    await quickLinksStore.addQuickLinkToGroup(fixedGroup ?? DEFAULT_QUICK_LINK_GROUP_ID, {
      ...quickLink,
      id,
    })
    if (!fixedGroup)
      pendingSelection = { id, preferredGroup: addingGroupId.value ?? DEFAULT_QUICK_LINK_GROUP_ID }
  } else {
    await quickLinksStore.addFlatQuickLink(quickLink)
  }

  showDialog.value = false
  emit('saved')

  if (CAP_REMOTE_FAVICONS && !quickLink.favicon) {
    ElNotification({
      title: t('quickLinks.fetchingFavicon'),
      message: quickLink.url,
      type: 'info',
    })
    fetchFaviconWithCache(quickLink.url)
  }
}

function handleEscape(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || isComposing.value) return
  event.stopPropagation()
  event.preventDefault()
  cancel()
}

function cancel() {
  showDialog.value = false
}

function handleDialogClosed() {
  if (!showDialog.value) resetFields()
  void selectDestination()
}
</script>

<template>
  <el-dialog
    v-model="showDialog"
    @closed="handleDialogClosed"
    :title="dialogTitle"
    class="link-form-dialog link-editor-dialog noselect"
    header-class="link-form-dialog__fixed"
    body-class="link-form-dialog__body"
    footer-class="link-form-dialog__fixed"
    width="450"
    append-to-body
    destroy-on-close
    :close-on-press-escape="!isComposing"
  >
    <el-form :model="data" @keydown.esc="handleEscape">
      <el-form-item :label="t('common.name')" label-position="top">
        <el-input v-model="data.title" size="large" />
      </el-form-item>
      <el-form-item :label="t('common.url')" label-position="top">
        <el-input
          v-model="data.url"
          size="large"
          @keyup.enter="!$event.isComposing && !isComposing && submit()"
        />
      </el-form-item>
      <el-form-item :label="t('common.icon')" label-position="top">
        <el-segmented
          v-model="iconMode"
          block
          class="quick-links-segmented"
          :aria-label="t('common.icon')"
          :options="[
            {
              value: 'auto',
              label: t(
                CAP_REMOTE_FAVICONS
                  ? 'quickLinks.autoShort'
                  : 'web:quickLinks.defaultShort',
              ),
            },
            { value: 'text', label: t('quickLinks.textIcon') },
            { value: 'image', label: t('quickLinks.uploadIcon') },
          ]"
        />
        <div class="link-icon-panel">
          <template v-if="iconMode === 'auto'">
            <span class="link-icon-preview"><globe /></span>
            <div>
              <strong>{{
                t(
                  CAP_REMOTE_FAVICONS
                    ? 'quickLinks.autoIcon'
                    : 'web:quickLinks.defaultIcon',
                )
              }}</strong>
              <div class="link-icon-hint">
                {{
                  t(
                    CAP_REMOTE_FAVICONS
                      ? 'quickLinks.autoHint'
                      : 'web:quickLinks.defaultHint',
                  )
                }}
              </div>
            </div>
          </template>
          <TextIconEditor
            v-else-if="iconMode === 'text'"
            v-model="textDraft"
            :preview-src="textIcon"
            :placeholder="initial"
            :theme-color="themeColor"
          />
          <favicon-uploader
            v-else
            :model-value="data.favicon"
            :hint="
              t(
                CAP_REMOTE_FAVICONS
                  ? 'quickLinks.addDialog.uploadFaviconAlert'
                  : 'web:quickLinks.addDialog.uploadFaviconAlert',
              )
            "
            @update:model-value="
              (value) => {
                data.favicon = value
                data.faviconSource = 'user-selected'
              }
            "
          />
        </div>
      </el-form-item>
    </el-form>
    <el-alert
      v-if="CAP_REMOTE_FAVICONS"
      show-icon
      :closable="false"
      :title="t('quickLinks.addDialog.extensionIconTip')"
      style="margin-top: 10px"
    />
    <template #footer>
      <span class="dialog-footer">
        <el-button round size="large" @click="cancel">{{ t('common.no') }}</el-button>
        <el-button type="primary" round size="large" @click="submit">{{ confirmLabel }}</el-button>
      </span>
    </template>
  </el-dialog>
  <quick-link-group-select-dialog ref="selectGroup" />
</template>

<style lang="scss">
.link-form-dialog .quick-links-segmented {
  width: 100%;
}

.link-icon-panel {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 12px;
  margin-top: 10px;
  line-height: 1.5;
  background: var(--el-fill-color-light);
  border-radius: 12px;
}

.link-icon-preview {
  display: grid;
  flex: none;
  place-items: center;
  width: 60px;
  height: 60px;
  font-size: 26px;
  color: var(--el-color-primary);
  background: var(--el-fill-color-darker);
  border-radius: 12px;
}

.link-icon-fields {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 8px;
  min-width: 0;
}

.link-icon-fields__color {
  display: grid;
  gap: 3px;
}

.link-icon-hint {
  grid-column: 1 / -1;
  color: var(--el-text-color-secondary);
}

.link-form-dialog {
  display: flex;
  flex-direction: column;
  height: fit-content;
  max-height: calc(100dvh - 32px);

  margin-block: clamp(16px, calc((100dvh - 640px) / 2), 10dvh) 16px;

  .link-form-dialog__body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .link-form-dialog__fixed {
    flex-shrink: 0;
  }

  @media (height <= 500px) {
    max-height: calc(100dvh - 20px);
    margin-block: 10px;
  }

  @media (width <= 420px) {
    .link-icon-panel {
      flex-wrap: wrap;
    }

    .link-icon-fields {
      min-width: min(180px, 100%);
    }
  }
}
</style>
