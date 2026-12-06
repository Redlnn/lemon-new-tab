<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'

import type { UploadRequestOptions } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Plus from '~icons/fa7-solid/plus'
import Globe from '~icons/fluent/globe-20-regular'

import { fetchFaviconWithCache, getBuiltinFavicon } from '@/shared/media'
import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  useQuickLinksStore,
  type QuickLink,
  type QuickLinkTarget,
} from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'
import { isValidHexColor, normalizeTo6Hex } from '@/shared/theme/utils'

import type { QuickLinkDialogRequest } from '@newtab/composables/appDialogs'
import { useFaviconUpload } from '@newtab/composables/useFaviconUpload'
import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import { formatUrl, isValidUrl } from '@newtab/shared/utils'

import { makeTextIcon, readTextIcon } from '../utils/textIcon'

import QuickLinkGroupSelectDialog from './QuickLinkGroupSelectDialog.vue'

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
const selectGroup = useTemplateRef<InstanceType<typeof QuickLinkGroupSelectDialog>>('selectGroup')
let pendingSelection: { id: string; preferredGroup: string } | undefined
const saving = ref(false)
const addingGroupId = ref<string | null>(null)
const data: QuickLink = reactive({
  url: '',
  title: '',
  favicon: '',
})

const { beforeFaviconUpload, httpRequest } = useFaviconUpload()

const iconMode = ref<'auto' | 'text' | 'image'>('auto')
const iconText = ref('')
const textColor = ref(normalizeTo6Hex(settings.theme.primaryColor).slice(0, 7))
const initial = computed(() => Array.from(data.title.trim())[0] || '')
const textIcon = computed(() =>
  makeTextIcon(
    iconText.value.trim() || initial.value,
    /^#[0-9a-f]{6}$/i.test(textColor.value) ? textColor.value : getThemeColor(),
  ),
)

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
  Object.assign(data, { url: '', title: '', favicon: '', faviconSource: undefined })
  iconMode.value = 'auto'
  iconText.value = ''
  textColor.value = getThemeColor()
  editingId.value = null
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
  const text = readTextIcon(target.favicon)
  iconMode.value =
    !target.favicon || target.faviconSource === 'automatic' ? 'auto' : text ? 'text' : 'image'
  iconText.value = text?.[0] ?? ''
  textColor.value = text?.[1] ?? getThemeColor()
  editingId.value = target.id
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
    const id = crypto.randomUUID()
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
  useTimeoutFn(() => {
    if (!showDialog.value) resetFields()
  }, 100)
  emit('saved')

  if (!quickLink.favicon) {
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
  useTimeoutFn(() => {
    if (!showDialog.value) resetFields()
  }, 100)
}
</script>

<template>
  <el-dialog
    v-model="showDialog"
    @closed="selectDestination"
    :title="dialogTitle"
    class="link-form-dialog noselect"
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
            { value: 'auto', label: t('quickLinks.autoShort') },
            { value: 'text', label: t('quickLinks.textIcon') },
            { value: 'image', label: t('quickLinks.uploadIcon') },
          ]"
        />
        <div class="link-icon-panel">
          <template v-if="iconMode === 'auto'">
            <span class="link-icon-preview"><globe /></span>
            <div>
              <strong>{{ t('quickLinks.autoIcon') }}</strong>
              <div class="link-icon-hint">{{ t('quickLinks.autoHint') }}</div>
            </div>
          </template>
          <template v-else-if="iconMode === 'text'">
            <span class="link-icon-preview"
              ><img :src="textIcon" width="42" height="42" alt=""
            /></span>
            <div class="link-icon-fields">
              <label
                >{{ t('quickLinks.iconLetters')
                }}<el-input v-model="iconText" :placeholder="initial" maxlength="8"
              /></label>
              <div class="link-icon-fields__color">
                <span>{{ t('quickLinks.textColor') }}</span>
                <el-color-picker
                  v-model="textColor"
                  :aria-label="t('quickLinks.textColor')"
                  :clearable="false"
                  color-format="hex"
                  :value-on-clear="() => textColor"
                />
              </div>
              <small class="link-icon-hint">{{ t('quickLinks.textHint') }}</small>
            </div>
          </template>
          <div v-else class="quick-links__favicon-uploader-container">
            <el-upload
              class="quick-links__favicon-uploader"
              :show-file-list="false"
              :http-request="
                (option: UploadRequestOptions) =>
                  httpRequest(option, (b64) => {
                    data.favicon = b64
                    data.faviconSource = 'user-selected'
                  })
              "
              :before-upload="beforeFaviconUpload"
              accept="image/*"
            >
              <img
                v-if="data.favicon"
                :src="data.favicon"
                class="quick-links__favicon-uploader-img"
                alt=""
              />
              <el-icon v-else class="quick-links__favicon-uploader-icon"><plus /></el-icon>
            </el-upload>
            <div>
              {{ t('quickLinks.addDialog.uploadFaviconAlert') }}<br />
              ICO、SVG、PNG、JPG、WebP
            </div>
          </div>
        </div>
      </el-form-item>
    </el-form>
    <el-alert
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

.link-icon-fields label,
.link-icon-fields__color {
  display: grid;
  gap: 3px;
}

.link-icon-hint {
  grid-column: 1 / -1;
  color: var(--el-text-color-secondary);
}

.link-form-dialog {
  --link-form-dialog-background: var(--el-dialog-bg-color);

  display: flex;
  flex-direction: column;
  max-width: 93%;
  height: fit-content;
  max-height: calc(100dvh - 32px);

  padding: 30px;
  margin-block: clamp(16px, calc((100dvh - 560px) / 2), 15dvh) 16px;

  background-color: var(--le-dialog-background, var(--link-form-dialog-background));

  .link-form-dialog__body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .link-form-dialog__fixed {
    flex-shrink: 0;
  }

  --el-dialog-padding-primary: 25px;

  .el-form-item--label-top .el-form-item__label {
    margin-bottom: 6px;
    line-height: 1;
  }

  .el-form-item {
    --el-form-label-font-size: var(--el-font-size-small);
  }

  .el-input {
    --el-input-border-radius: var(--le-radius-medium, 12px);
  }

  .el-alert--info {
    --el-alert-bg-color: transparent;
    --el-alert-title-font-size: var(--el-font-size-extra-small);
    --el-alert-padding: 0;

    .el-alert__title {
      line-height: 1.4;
    }
  }
}

html.colorful .link-form-dialog {
  --link-form-dialog-background: var(--el-color-primary-light-9);
}

.quick-links__favicon-uploader {
  &-container {
    display: flex;
    gap: 12px;
    align-items: center;
    font-size: var(--el-font-size-extra-small);
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }

  // 上传图标和图片
  &-img,
  &-icon {
    width: 50px;
    height: 50px;
  }

  &-img {
    object-fit: cover;
  }

  &-icon {
    font-size: 20px;
    color: var(--el-text-color-placeholder);
    text-align: center;
    transition: var(--el-transition-duration-fast);
  }

  & .el-upload {
    position: relative;
    overflow: hidden;
    cursor: pointer;
    background-color: var(--el-fill-color-blank);
    border: 1px dashed var(--el-border-color);
    border-radius: var(--le-radius-medium, 12px);
    transition: var(--el-transition-duration-fast);

    &:hover,
    &:focus-visible {
      border-color: var(--el-color-primary);

      .quick-links__favicon-uploader-icon {
        color: var(--el-color-primary);
      }
    }
  }
}
</style>
