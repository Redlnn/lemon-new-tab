<script setup lang="ts">
import './bg-switcher.scss'
import { useElementSize } from '@vueuse/core'

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/vue'
import { useTranslation } from 'i18next-vue'
import AddImageIcon from '~icons/ic/outline-add-photo-alternate'
import PaletteIcon from '~icons/ic/outline-palette'
import ImageIcon from '~icons/ic/outline-photo'
import PublicIcon from '~icons/ic/outline-public'
import AutoAwesome from '~icons/ic/round-auto-awesome'
import DownloadRound from '~icons/ic/round-download'
import LaunchRound from '~icons/ic/round-launch'
import MotionIcon from '~icons/ic/round-motion-photos-on'

import {
  BgType,
  isDynamicBgType,
  MeadowCharacter,
  RainPendant,
  type DynamicBgCategory,
  type DynamicBgType,
} from '@/shared/enums'
import { createRandomId } from '@/shared/id'
import { jsonEquals, sha256Hex } from '@/shared/json'
import { defaultSettings, useSettingsStore, type BingWallpaperResolution } from '@/shared/settings'
import {
  AURA_ORB_COUNT_RANGE,
  AURA_SPEED_RANGE,
  BEACH_WATER_TRANSPARENCY_RANGE,
  COSMOS_GALAXY_BRIGHTNESS_RANGE,
  COSMOS_METEOR_RATE_RANGE,
  DYNAMIC_FPS_OPTIONS,
  OCEAN_GLINT_DENSITY_RANGE,
  RAIN_FOG_LEVEL_RANGE,
  RAIN_INTENSITY_RANGE,
  RAIN_LIGHT_COUNT_RANGE,
} from '@/shared/settings/constraints'
import { idbGet } from '@/shared/storage/idb'
import {
  clearWallpaperThumbnails,
  prepareWallpaperImport,
  removeWallpapers,
  reorderWallpapers,
  updateWallpaperLibrary,
  wallpaperStore,
  type WallpaperItem,
  type WallpaperVariant,
} from '@/shared/wallpaperLibrary'

import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import { useVisualWindowSize } from '@newtab/composables/useVisualWindowSize'
import { isDark } from '@newtab/shared/colorMode'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { bingWallpaperURLGetter, useLocalWallpaperStore } from '@newtab/shared/wallpaper'
import { useDynamicSelection } from '@newtab/shared/wallpaper/dynamic/selection'
import { readWallpaperMetadata } from '@newtab/shared/wallpaper/thumbnail'

import useBackgroundSwitcher from './useBackgroundSwitcher'
import WallpaperSortableItem from './WallpaperSortableItem.vue'

const dynamicWallpaperItems = [
  { type: BgType.Meadow, name: 'meadow', category: 'illustrated' },
  { type: BgType.Beach, name: 'beach', category: 'illustrated' },
  { type: BgType.Ocean, name: 'ocean', category: 'illustrated' },
  { type: BgType.Map, name: 'map', category: 'illustrated' },
  { type: BgType.Cosmos, name: 'cosmos', category: 'ambient' },
  { type: BgType.Rain, name: 'rain', category: 'ambient' },
  { type: BgType.Aura, name: 'aura', category: 'ambient' },
] as const
const dynamicFilterOptions = [
  { key: 'all', count: dynamicWallpaperItems.length },
  {
    key: 'illustrated',
    count: dynamicWallpaperItems.filter((item) => item.category === 'illustrated').length,
  },
  {
    key: 'ambient',
    count: dynamicWallpaperItems.filter((item) => item.category === 'ambient').length,
  },
] as const
const dynamicFilter = ref<DynamicBgCategory>('all')
const filteredDynamicWallpaperItems = computed(() =>
  dynamicFilter.value === 'all'
    ? dynamicWallpaperItems
    : dynamicWallpaperItems.filter((item) => item.category === dynamicFilter.value),
)
const dynamicFpsOptions = DYNAMIC_FPS_OPTIONS
const meadowCharacterOptions = [
  MeadowCharacter.None,
  MeadowCharacter.Random,
  MeadowCharacter.Boy,
  MeadowCharacter.Girl,
] as const
const rainPendantOptions = [RainPendant.None, RainPendant.TeruBozu, RainPendant.WindChime] as const
const maskPredefineColors = ['#f2f3f5', '#000']

const opened = defineModel<boolean>({ required: true })
const { width: windowWidth } = useVisualWindowSize()
const { isComposing } = useImeAwareDialog()
const { t } = useTranslation('settings')
const settings = useSettingsStore()
const dynamicSelection = useDynamicSelection()
const effectiveDynamicType = dynamicSelection.current
const dynamicActive = computed(() => isDynamicBgType(effectiveDynamicType.value))
const dynamicSupportsNight = computed(() => effectiveDynamicType.value !== BgType.Cosmos)
function persistBackgroundSwitch(context: string) {
  void settings.save().catch((error: unknown) => {
    console.error(`[background] Failed to save ${context}:`, error)
  })
}
function setBgType(type: BgType, context: string) {
  if (settings.background.bgType === type) return
  settings.background.bgType = type
  persistBackgroundSwitch(context)
}
function selectDynamic(type: DynamicBgType) {
  const previousBgType = settings.background.bgType
  dynamicSelection.select(type)
  if (settings.background.bgType !== previousBgType) {
    persistBackgroundSwitch('dynamic wallpaper')
  }
}
function onDynamicRandomChange(enabled: boolean | string | number) {
  dynamicSelection.setRandom(Boolean(enabled))
}
function onDynamicRandomScopeChange(scope: DynamicBgCategory) {
  dynamicSelection.setRandomScope(scope)
}

const draftKeys = [
  'solid',
  'dynamic',
  'meadow',
  'beach',
  'ocean',
  'map',
  'cosmos',
  'rain',
  'aura',
  'blur',
  'vignette',
  'mask',
] as const
function snapshotDraft() {
  const { background } = settings
  return Object.fromEntries(draftKeys.map((key) => [key, structuredClone(toRaw(background[key]))]))
}
let initialDraft = snapshotDraft()
let closing = false
function applyPendingDynamicRandom() {
  if (
    source.value === 'dynamic' &&
    settings.background.dynamic.random &&
    !isDynamicBgType(settings.background.bgType)
  ) {
    dynamicSelection.selectRandom()
  }
}
async function saveAndClose() {
  applyPendingDynamicRandom()
  await settings.save()
  opened.value = false
}
async function beforeClose(done: () => void) {
  if (closing) return
  const current = snapshotDraft()
  const changed = JSON.stringify(current) !== JSON.stringify(initialDraft)
  if (!changed) {
    if (settings.isDirty()) {
      await settings.save().catch((error: unknown) => {
        console.error('[background] Failed to flush background settings:', error)
      })
    }
    done()
    return
  }
  closing = true
  try {
    await ElMessageBox.confirm(t('background.unsaved'), t('newtab:common.warning'), {
      confirmButtonText: t('newtab:common.save'),
      cancelButtonText: t('newtab:note.discard'),
      distinguishCancelAndClose: true,
      type: 'warning',
    })
    applyPendingDynamicRandom()
    await settings.save()
    done()
  } catch (reason) {
    if (reason === 'cancel') {
      Object.assign(settings.background, structuredClone(initialDraft))
      await settings.save()
      done()
    }
  } finally {
    closing = false
  }
}
function resetDynamicSettings() {
  const type = effectiveDynamicType.value
  if (!isDynamicBgType(type)) return
  settings.background.dynamic = {
    ...structuredClone(defaultSettings.background.dynamic),
    random: settings.background.dynamic.random,
    randomScope: settings.background.dynamic.randomScope,
  }
  Object.assign(settings.background[type], structuredClone(defaultSettings.background[type]))
}
// 只有当前动态壁纸的通用设置或它自己的设置偏离默认值时，才需要“恢复默认”。
const dynamicSettingsChanged = computed(() => {
  const type = effectiveDynamicType.value
  if (!isDynamicBgType(type)) return false
  return (
    !jsonEquals(settings.background.dynamic, {
      ...defaultSettings.background.dynamic,
      random: settings.background.dynamic.random,
      randomScope: settings.background.dynamic.randomScope,
    }) || !jsonEquals(settings.background[type], defaultSettings.background[type])
  )
})
const maskColors = computed(() => ({
  light: settings.background.mask.light,
  dark: settings.background.mask.night,
}))
function setMaskColor(group: 'light' | 'dark', value: string | null) {
  if (group === 'light') settings.background.mask.light = value ?? '#f2f3f5'
  else settings.background.mask.night = value ?? '#000'
}
const blurDisabled = computed(
  () => isDynamicBgType(effectiveDynamicType.value) || effectiveDynamicType.value === BgType.None,
)
const local = useLocalWallpaperStore()
const defaultVariant = (): WallpaperVariant =>
  isDark.value && local.library.dark.items.length ? 'dark' : 'light'
const variant = ref<WallpaperVariant>(defaultVariant())
type Source = 'bing' | 'local' | 'online' | 'solid' | 'dynamic'
const source = ref<Source>('bing')
const sources = [
  { key: 'bing', icon: AutoAwesome, label: 'background.dailyRecommendation' },
  { key: 'local', icon: AddImageIcon, label: 'background.localMedia' },
  { key: 'online', icon: PublicIcon, label: 'background.type.online' },
  { key: 'solid', icon: PaletteIcon, label: 'background.library.solid' },
  { key: 'dynamic', icon: MotionIcon, label: 'background.dynamic' },
] as const
function selectSource(value: Source) {
  source.value = value
  if (value === 'bing') useBing()
  else if (value === 'local') setBgType(BgType.Local, 'local wallpaper')
  else if (value === 'solid') solid()
}
function currentSource(): Source {
  const type = settings.background.bgType
  if (isDynamicBgType(type)) return 'dynamic'
  if (type === BgType.Local) return 'local'
  if (type === BgType.Online) return 'online'
  if (type === BgType.None) return 'solid'
  return 'bing'
}
const managing = ref(false)
const expanded = ref(false)
const selected = reactive(new Set<string>())
const busy = ref(false)
const filesInput = useTemplateRef('filesInput')
const grid = useTemplateRef('grid')
const { width } = useElementSize(grid)
const columns = computed(() => (width.value < 350 ? 2 : 3))
const items = computed(() => local.library[variant.value].items)
const visibleItems = computed(() =>
  expanded.value || managing.value ? items.value : items.value.slice(0, columns.value * 2 - 1),
)
const visibleTiles = computed(() => {
  const { displayed } = local
  const displayedId = displayed?.variant === variant.value ? displayed?.item.id : undefined
  return visibleItems.value.map((item) => ({
    item,
    pressed: managing.value ? selected.has(item.id) : item.id === displayedId,
  }))
})
const thumbnails = reactive<Record<string, string>>({})
const thumbnailHashes = new Map<string, string | undefined>()
const thumbnailTasks = new Map<string, { promise: Promise<void>; version: number }>()
const thumbnailLanes = [Promise.resolve(), Promise.resolve()]
let thumbnailLane = 0
let thumbnailVersion = 0
let thumbnailLoads = 0
let metadataRefreshNeeded = false
const { tempOnlineUrl, changeOnlineBg } = useBackgroundSwitcher()
const bingSrc = bingWallpaperURLGetter.getBgUrl()
const bingInfo = bingWallpaperURLGetter.getInfo()
const bingLoading = bingWallpaperURLGetter.loading
const bingFailed = bingWallpaperURLGetter.failed
const bingPending = computed(() => bingLoading.value || (!bingSrc.value && !bingFailed.value))
const resolutionBusy = ref(false)
const groups = ['light', 'dark'] as const
const label = (key: string) => t(`background.library.${key}`)
const beachControls = [
  { key: 'kayaks', min: 0, max: 4 },
  { key: 'sigma', min: 40, max: 150 },
  { key: 'warp', min: 0, max: 80 },
  { key: 'shoal', min: 0, max: 300 },
  { key: 'shallow', min: 120, max: 700 },
  { key: 'palms', min: 0, max: 10 },
  { key: 'birds', min: 0, max: 10 },
  { key: 'fishSchools', min: 0, max: 8 },
] as const
const beachWaterControls = [
  { key: 'waterDensity', min: 25, max: 200 },
  {
    key: 'waterTransparency',
    min: BEACH_WATER_TRANSPARENCY_RANGE[0],
    max: BEACH_WATER_TRANSPARENCY_RANGE[1],
  },
] as const
const oceanControls = [
  { key: 'sailboats', max: 3 },
  { key: 'yachts', max: 3 },
  { key: 'whales', max: 2 },
  { key: 'birds', max: 10 },
] as const
const mapCountKeys = ['trains', 'ships', 'islands'] as const

watch(
  opened,
  async (value) => {
    if (!value) {
      releaseThumbnails()
      return
    }
    initialDraft = snapshotDraft()
    source.value = currentSource()
    dynamicFilter.value = 'all'
    if (source.value === 'bing') {
      void bingWallpaperURLGetter.init().catch(console.error)
    }
    await local.init()
    if (!opened.value) return
    variant.value = defaultVariant()
  },
  { immediate: true },
)
watch(variant, () => {
  selected.clear()
  expanded.value = false
})
watch(
  [visibleItems, variant, opened],
  () => {
    if (opened.value) for (const item of visibleItems.value) void loadThumbnail(variant.value, item)
  },
  { immediate: true },
)

function releaseThumbnails() {
  thumbnailVersion++
  thumbnailTasks.clear()
  thumbnailHashes.clear()
  for (const key of Object.keys(thumbnails)) {
    URL.revokeObjectURL(thumbnails[key]!)
    delete thumbnails[key]
  }
}
onUnmounted(releaseThumbnails)
async function loadThumbnail(group: WallpaperVariant, item: WallpaperItem) {
  const key = `${group}:${item.id}`
  if (thumbnails[key] && thumbnailHashes.get(key) !== item.sha256) {
    URL.revokeObjectURL(thumbnails[key]!)
    delete thumbnails[key]
  }
  if (thumbnails[key] || thumbnailTasks.has(key)) return
  const version = thumbnailVersion
  const lane = thumbnailLane++ % 2
  thumbnailLoads++
  const task = thumbnailLanes[lane]!.then(async () => {
    if (!opened.value || version !== thumbnailVersion) return
    let thumbnail = await idbGet('wallpaperLibrary', `thumbnail:${key}`)
    if (!(thumbnail instanceof Blob) && !item.metadataFailed) {
      const blob = await idbGet(wallpaperStore(group), item.id)
      const markMetadataFailed = async () => {
        await updateWallpaperLibrary((library) => {
          const current = library[group].items.find((value) => value.id === item.id)
          if (current) current.metadataFailed = true
        })
        metadataRefreshNeeded = true
      }
      if (!blob) {
        await markMetadataFailed()
        return
      }
      try {
        const result = await readWallpaperMetadata(blob)
        thumbnail = result.thumbnail
        await updateWallpaperLibrary(async (library, tx) => {
          const current = library[group].items.find((value) => value.id === item.id)
          if (!current) return
          Object.assign(current, result.metadata)
          if (result.thumbnail)
            await tx.objectStore('wallpaperLibrary').put(result.thumbnail, `thumbnail:${key}`)
        })
        metadataRefreshNeeded = true
      } catch {
        await markMetadataFailed()
      }
    }
    if (thumbnail instanceof Blob && version === thumbnailVersion && opened.value) {
      thumbnails[key] = URL.createObjectURL(thumbnail)
      thumbnailHashes.set(key, item.sha256)
    }
  })
    .finally(async () => {
      const current = thumbnailTasks.get(key)
      if (current?.promise === task && current.version === version) thumbnailTasks.delete(key)
      // 关闭面板会清空任务索引，但在途元数据仍需在两路队列结束后统一回填。
      thumbnailLoads--
      if (!thumbnailLoads && metadataRefreshNeeded) {
        metadataRefreshNeeded = false
        await local.reload().catch((error) => {
          metadataRefreshNeeded = true
          throw error
        })
      }
    })
    .catch(console.error)
  thumbnailLanes[lane] = task
  thumbnailTasks.set(key, { promise: task, version })
  await task
}
function metadata(item: WallpaperItem) {
  const resolution =
    item.width && item.height
      ? `${item.width} × ${item.height}`
      : label(item.metadataFailed ? 'unavailable' : 'loading')
  return item.duration ? `${resolution} · ${Math.round(item.duration)}s` : resolution
}
async function importFiles(files: File[]) {
  if (busy.value || !files.length) return
  busy.value = true
  const group = variant.value
  const failures: string[] = []
  let imported = false
  try {
    // 每批最多两个解码任务，提交仍按用户选择顺序。
    for (let index = 0; index < files.length; index += 2) {
      const results = await Promise.allSettled(
        files.slice(index, index + 2).map(async (file) => {
          if (!/^(image|video)\//.test(file.type)) throw new Error('Unsupported media')
          const sha256 = await sha256Hex(await file.arrayBuffer())
          const item: WallpaperItem = {
            id: createRandomId(),
            mediaType: file.type.startsWith('video/') ? 'video' : 'image',
            size: file.size,
            sha256,
          }
          return prepareWallpaperImport(group, item, file, () =>
            readWallpaperMetadata(file).catch(() => ({ metadata: { metadataFailed: true } })),
          )
        }),
      )
      for (const [offset, result] of results.entries()) {
        if (result.status === 'rejected') {
          failures.push(files[index + offset]!.name)
          continue
        }
        try {
          await result.value()
          imported = true
        } catch {
          failures.push(files[index + offset]!.name)
        }
      }
    }
    if (imported) await local.changed()
    if (failures.length)
      ElNotification.warning({
        title: t('background.library.importFailed', { count: failures.length }),
        message: failures.join('、'),
      })
  } finally {
    busy.value = false
    if (filesInput.value) filesInput.value.value = ''
  }
}
function onFiles(event: Event) {
  void importFiles(Array.from((event.target as HTMLInputElement).files ?? []))
}
function dropFiles(event: DragEvent) {
  if (event.dataTransfer?.files.length) void importFiles(Array.from(event.dataTransfer.files))
}
async function clickItem(item: WallpaperItem) {
  if (managing.value) {
    if (!selected.delete(item.id)) selected.add(item.id)
    return
  }
  await local.select(variant.value, item.id)
}
async function removeSelected() {
  const group = variant.value
  const ids = [...selected]
  try {
    await ElMessageBox.confirm(
      t('background.library.confirmRemove', { count: ids.length }),
      label('remove'),
      { type: 'warning' },
    )
  } catch {
    return
  }
  await removeWallpapers(group, ids)
  selected.clear()
  await local.changed()
}
function dragEnd(event: DragEndEvent) {
  if (event.canceled) return
  const source = event.operation.source as {
    data?: { id?: string }
    initialIndex?: number
    index?: number
  } | null
  if (source?.data?.id && source.initialIndex !== undefined && source.index !== undefined)
    void move(source.data.id, source.index - source.initialIndex)
}
async function move(id: string, offset: number) {
  const ids = items.value.map((item) => item.id)
  const index = ids.indexOf(id),
    target = index + offset
  if (index < 0 || target < 0 || target >= ids.length) return
  ids.splice(index, 1)
  ids.splice(target, 0, id)
  await reorderWallpapers(variant.value, ids)
  await local.changed()
}
async function clearPreviews() {
  await clearWallpaperThumbnails()
  releaseThumbnails()
  await local.reload()
}
function toggleManaging() {
  managing.value = !managing.value
  selected.clear()
}
function solid() {
  setBgType(BgType.None, 'solid wallpaper')
}
async function resolution(value: BingWallpaperResolution) {
  resolutionBusy.value = true
  try {
    if (!(await bingWallpaperURLGetter.setResolution(value)))
      ElMessage.warning(t('background.warning.bingResolutionCacheFailed'))
  } catch {
    ElMessage.warning(t('background.warning.bingResolutionCacheFailed'))
  } finally {
    resolutionBusy.value = false
  }
}
function useBing() {
  setBgType(BgType.Bing, 'Bing wallpaper')
  if (!bingSrc.value && !bingLoading.value) {
    void bingWallpaperURLGetter.init({ retryIfEmpty: true }).catch(console.error)
  }
}
function open(url: string) {
  if (url) window.open(url, '_blank', 'noopener')
}
</script>

<template>
  <el-drawer
    v-model="opened"
    direction="rtl"
    class="bg-switcher__drawer"
    :size="windowWidth <= 500 ? '100%' : '430px'"
    :close-on-press-escape="!isComposing"
    :before-close="beforeClose"
    :title="t('background.preferenceTitle')"
    append-to-body
  >
    <template #header>
      <div class="bg-switcher-header">
        <span class="bg-switcher-header-icon"><ImageIcon aria-hidden="true" /></span>
        <div>
          <h2>{{ t('background.preferenceTitle') }}</h2>
          <p>{{ t('background.drawerSubtitle') }}</p>
        </div>
      </div>
    </template>
    <el-scrollbar>
      <section class="bg-switcher-section">
        <h3>{{ t('background.source') }}</h3>
        <div class="bg-switcher-sources" :style="{ '--bg-switcher-source-cols': sources.length }">
          <button
            v-for="item in sources"
            :key="item.key"
            type="button"
            class="bg-switcher-source"
            :class="{ active: source === item.key }"
            :aria-pressed="source === item.key"
            @click="selectSource(item.key)"
          >
            <component :is="item.icon" aria-hidden="true" />
            <span>{{ t(item.label) }}</span>
          </button>
        </div>
      </section>
      <section class="bg-switcher-section">
        <template v-if="source === 'bing'">
          <div class="bg-switcher-today">
            <button
              class="bg-switcher-bing-preview"
              :aria-label="t('background.bingFrom')"
              @click="useBing"
            >
              <img v-if="bingSrc" class="bg-switcher-bing-preview__img" :src="bingSrc" alt="" />
              <el-skeleton v-else-if="bingPending" animated class="bg-switcher-bing-skeleton">
                <template #template>
                  <el-skeleton-item variant="image" class="bg-switcher-bing-skeleton__img" />
                </template>
              </el-skeleton>
              <div v-else class="bg-switcher-bing-empty">
                {{ t('background.library.unavailable') }}
              </div>
            </button>
            <div class="bg-switcher-bing-content">
              <el-skeleton
                v-if="bingPending && !bingInfo.title"
                animated
                class="bg-switcher-bing-text-skeleton"
              >
                <template #template>
                  <el-skeleton-item variant="h3" class="bg-switcher-bing-text-skeleton__title" />
                  <el-skeleton-item
                    variant="text"
                    class="bg-switcher-bing-text-skeleton__line bg-switcher-bing-text-skeleton__line--first"
                  />
                  <el-skeleton-item
                    variant="text"
                    class="bg-switcher-bing-text-skeleton__line bg-switcher-bing-text-skeleton__line--short"
                  />
                </template>
              </el-skeleton>
              <template v-else>
                <strong>{{ bingInfo.title }}</strong>
                <p>{{ bingInfo.copyright }}</p>
              </template>
            </div>
          </div>
          <div class="bg-switcher-actions">
            <el-button
              text
              bg
              :icon="LaunchRound"
              :disabled="!bingInfo.copyrightlink"
              :aria-label="t('background.bingFrom')"
              @click="open(bingInfo.copyrightlink)"
            />
            <el-button
              text
              bg
              :icon="DownloadRound"
              :disabled="!bingWallpaperURLGetter.uhdUrl.value"
              @click="open(bingWallpaperURLGetter.uhdUrl.value)"
            >
              {{ label('download') }}
            </el-button>
            <el-select
              :model-value="settings.background.bing.resolution"
              :aria-label="t('background.resolution')"
              :loading="resolutionBusy"
              :disabled="resolutionBusy"
              @change="resolution"
              style="width: 110px"
            >
              <el-option label="1080P" value="1080p" />
              <el-option label="4K (UHD)" value="uhd" />
            </el-select>
            <div
              style="
                display: flex;
                flex: 0 0 auto;
                align-items: center;
                margin-left: auto;
                font-size: 11px;
                font-weight: normal;
                color: var(--el-color-primary-dark-2);
              "
            >
              <el-icon><AutoAwesome /></el-icon>
              &nbsp;
              <span>{{ t('background.bingFrom') }}</span>
            </div>
          </div>
        </template>
        <div
          v-else-if="source === 'local'"
          class="bg-switcher-local"
          @dragover.prevent
          @drop.prevent="dropFiles"
        >
          <input
            ref="filesInput"
            class="bg-switcher-file"
            type="file"
            accept="image/*,video/*"
            multiple
            @change="onFiles"
          />
          <div class="bg-switcher-toolbar">
            <el-radio-group v-model="variant" :aria-label="label('group')">
              <el-radio-button v-for="group in groups" :key="group" :value="group">
                {{ label(group) }} · {{ local.library[group].items.length }}
              </el-radio-button>
            </el-radio-group>
            <el-button v-if="items.length" text @click="toggleManaging">
              {{ label(managing ? 'done' : 'manage') }}
            </el-button>
          </div>
          <DragDropProvider @dragEnd="dragEnd">
            <div ref="grid" class="bg-switcher-grid" :style="{ '--wallpaper-columns': columns }">
              <WallpaperSortableItem
                v-for="({ item, pressed }, index) in visibleTiles"
                :id="item.id"
                :key="`${variant}:${item.id}`"
                :index="index"
                :disabled="!managing"
                :label="label('sortHint')"
              >
                <button
                  class="bg-switcher-tile"
                  :class="{ selected: pressed }"
                  :aria-label="`${label(item.mediaType)} · ${metadata(item)}`"
                  :aria-pressed="pressed"
                  @click="clickItem(item)"
                >
                  <img
                    v-if="thumbnails[`${variant}:${item.id}`]"
                    :src="thumbnails[`${variant}:${item.id}`]"
                    alt=""
                    loading="lazy"
                    draggable="false"
                  />
                  <span v-else class="bg-switcher-placeholder">{{ label(item.mediaType) }}</span>
                  <span v-if="item.mediaType === 'video'" class="bg-switcher-video">▶</span>
                  <span v-if="pressed" class="bg-switcher-check">✓</span>
                </button>
                <div class="bg-switcher-meta">{{ metadata(item) }}</div>
              </WallpaperSortableItem>
              <button class="bg-switcher-add" :disabled="busy" @click="filesInput?.click()">
                <span>＋</span>{{ label('add') }}
              </button>
            </div>
          </DragDropProvider>
          <div class="bg-switcher-toolbar">
            <span class="bg-switcher-meta" style="margin-top: 0">
              {{ label(managing ? 'sortHint' : 'dragAddHint') }}
            </span>
            <el-space wrap>
              <el-button
                v-if="items.length > columns * 2 - 1 && !managing"
                text
                @click="expanded = !expanded"
              >
                {{ label(expanded ? 'collapse' : 'expand') }}
              </el-button>
              <template v-if="managing">
                <el-button text @click="clearPreviews">{{ label('clearPreviews') }}</el-button>
                <el-button type="danger" text :disabled="!selected.size" @click="removeSelected">
                  {{ label('remove') }} ({{ selected.size }})
                </el-button>
              </template>
            </el-space>
          </div>
          <div
            v-if="Math.max(local.library.light.items.length, local.library.dark.items.length) > 1"
            class="bg-switcher-rotation"
          >
            <div class="bg-switcher-rotation-control">
              {{ label('rotation') }}
              <el-switch
                v-model="settings.background.rotation.enabled"
                :aria-label="label('rotation')"
                @change="settings.save"
              />
            </div>
            <el-radio-group
              v-if="settings.background.rotation.enabled"
              v-model="settings.background.rotation.order"
              @change="settings.save"
              :aria-label="label('order')"
            >
              <el-radio value="random">{{ label('random') }}</el-radio>
              <el-radio value="ordered">{{ label('ordered') }}</el-radio>
            </el-radio-group>
          </div>
        </div>
        <div v-else-if="source === 'solid'" class="bg-switcher-colors">
          <div class="bg-switcher-color-grid">
            <div v-for="group in groups" :key="group" class="bg-switcher-color-control">
              <div class="bg-switcher-color-heading">
                <strong>{{ label(group) }}</strong>
                <el-button
                  text
                  size="small"
                  @click="
                    settings.background.solid[group] = defaultSettings.background.solid[group]
                  "
                >
                  {{ label('reset') }}
                </el-button>
              </div>
              <div class="bg-switcher-color-value">
                <span class="bg-switcher-color-picker">
                  <el-color-picker
                    :model-value="settings.background.solid[group]"
                    color-format="hex"
                    :aria-label="label(group)"
                    @change="
                      (value: string | null) =>
                        (settings.background.solid[group] =
                          value || defaultSettings.background.solid[group])
                    "
                  />
                </span>
                <span>
                  {{ settings.background.solid[group].toUpperCase() }}
                </span>
              </div>
            </div>
          </div>
        </div>
        <template v-if="source === 'dynamic'">
          <div
            class="bg-switcher-dynamic-filters"
            role="group"
            :aria-label="t('background.dynamic')"
          >
            <button
              v-for="option in dynamicFilterOptions"
              :key="option.key"
              type="button"
              class="bg-switcher-dynamic-filter"
              :class="{ 'is-active': dynamicFilter === option.key }"
              :aria-pressed="dynamicFilter === option.key"
              @click="dynamicFilter = option.key"
            >
              <span>{{ t(`background.dynamicFilter.${option.key}`) }}</span>
              <span class="bg-switcher-dynamic-filter-count">{{ option.count }}</span>
            </button>
          </div>
          <div class="bg-switcher-dynamic">
            <button
              v-for="item in filteredDynamicWallpaperItems"
              :key="item.name"
              type="button"
              class="bg-switcher-dynamic-card"
              :class="[
                `bg-switcher-dynamic-card--${item.name}`,
                { active: effectiveDynamicType === item.type },
              ]"
              :aria-pressed="effectiveDynamicType === item.type"
              @click="selectDynamic(item.type)"
            >
              <span class="bg-switcher-dynamic-name">{{ t(`background.${item.name}.name`) }}</span>
              <span class="bg-switcher-dynamic-art" aria-hidden="true"></span>
              <span class="bg-switcher-dynamic-using" aria-hidden="true">{{
                t('background.inUse')
              }}</span>
            </button>
          </div>
          <div class="bg-switcher-settings">
            <p class="bg-switcher-hint">
              {{ t('background.dynamicPerformanceHint') }}
            </p>
            <label class="bg-switcher-setting-row">
              <span>{{ t('background.dynamicRandom') }}</span>
              <el-switch
                :model-value="settings.background.dynamic.random"
                :aria-label="t('background.dynamicRandom')"
                @update:model-value="onDynamicRandomChange"
              />
            </label>
            <div v-if="settings.background.dynamic.random" class="bg-switcher-setting-row">
              <span>{{ t('background.dynamicRandomScope') }}</span>
              <div
                class="bg-switcher-inline-seg"
                role="group"
                :aria-label="t('background.dynamicRandomScope')"
              >
                <button
                  v-for="option in dynamicFilterOptions"
                  :key="option.key"
                  type="button"
                  class="bg-switcher-inline-seg__btn"
                  :class="{ 'is-active': settings.background.dynamic.randomScope === option.key }"
                  :aria-pressed="settings.background.dynamic.randomScope === option.key"
                  @click="onDynamicRandomScopeChange(option.key)"
                >
                  {{ t(`background.dynamicFilter.${option.key}`) }}
                </button>
              </div>
            </div>
            <template v-if="dynamicActive">
              <label class="bg-switcher-setting-row">
                <span>{{ t('background.meadow.fps') }}</span>
                <el-select
                  v-model="settings.background.dynamic.fps"
                  :aria-label="t('background.meadow.fps')"
                >
                  <el-option
                    v-for="fps in dynamicFpsOptions"
                    :key="fps"
                    :label="`${fps} FPS`"
                    :value="fps"
                  />
                </el-select>
              </label>
              <template v-if="dynamicSupportsNight">
                <label class="bg-switcher-setting-row">
                  <span>{{ t('background.dynamicAutoNightTheme') }}</span>
                  <el-switch
                    v-model="settings.background.dynamic.autoNightTheme"
                    :aria-label="t('background.dynamicAutoNightTheme')"
                  />
                </label>
                <label class="bg-switcher-setting-row">
                  <span>{{ t('background.dynamicNightMode') }}</span>
                  <el-switch
                    v-model="settings.background.dynamic.nightByTime"
                    :disabled="!settings.background.dynamic.autoNightTheme"
                    :active-text="t('background.dynamicNightByTime')"
                    :inactive-text="t('background.dynamicNightByDarkMode')"
                  />
                </label>
              </template>
              <details class="bg-switcher-advanced">
                <summary class="bg-switcher-advanced__summary">
                  <span>{{ t('common.advancedSettings') }}</span>
                  <i class="bg-switcher-advanced__chevron" aria-hidden="true"></i>
                </summary>
                <div class="bg-switcher-advanced__content">
                  <label class="bg-switcher-setting-row">
                    <span>{{ t('background.disableEntrance') }}</span>
                    <el-tooltip
                      :content="t('perf.reducedMotionDisabledTip')"
                      :disabled="!prefersReducedMotion"
                      placement="top"
                      :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
                      popper-class="settings-tip-popper"
                    >
                      <span class="bg-switcher-switch-tooltip-trigger">
                        <el-switch
                          v-model="settings.background.dynamic.disableEntrance"
                          :disabled="prefersReducedMotion"
                          :aria-label="t('background.disableEntrance')"
                        />
                      </span>
                    </el-tooltip>
                  </label>
                  <template
                    v-if="
                      effectiveDynamicType === BgType.Meadow ||
                      effectiveDynamicType === BgType.Ocean
                    "
                  >
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.navigationCloudSize') }}</span>
                      <el-slider
                        v-model="settings.background.dynamic.navigationCloudSize"
                        :min="40"
                        :max="150"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.showNavigationCloud') }}</span>
                      <el-switch
                        v-model="
                          settings.background[effectiveDynamicType as 'meadow' | 'ocean']
                            .showNavigationCloud
                        "
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.cloudSize') }}</span>
                      <el-slider
                        v-model="
                          settings.background[effectiveDynamicType as 'meadow' | 'ocean'].cloudSize
                        "
                        :min="40"
                        :max="200"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.cloudCover') }}</span>
                      <el-slider
                        v-model="
                          settings.background[effectiveDynamicType as 'meadow' | 'ocean'].cloudCover
                        "
                        :min="0"
                        :max="1"
                        :step="0.05"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.flow') }}</span>
                      <el-slider
                        v-model="
                          settings.background[effectiveDynamicType as 'meadow' | 'ocean'].flow
                        "
                        :min="0"
                        :max="3"
                        :step="0.1"
                      />
                    </label>
                  </template>
                  <template v-if="effectiveDynamicType === BgType.Map">
                    <label v-for="key in mapCountKeys" :key="key" class="bg-switcher-setting-row">
                      <span>{{ t(`background.map.${key}`) }}</span>
                      <span class="bg-switcher-settings-count">
                        <el-slider
                          v-model="settings.background.map[key]"
                          :min="0"
                          :max="10"
                          :aria-label="t(`background.map.${key}`)"
                        />
                      </span>
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.map.showNavigationLake') }}</span>
                      <el-switch v-model="settings.background.map.showNavigationLake" />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.map.navigationLakeSize') }}</span>
                      <el-slider
                        v-model="settings.background.map.navigationLakeSize"
                        :min="40"
                        :max="200"
                      />
                    </label>
                  </template>
                  <template v-if="effectiveDynamicType === BgType.Ocean">
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.ocean.glints') }}</span>
                      <el-switch
                        v-model="settings.background.ocean.waterCaustics"
                        :aria-label="t('background.ocean.glints')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.ocean.glintDensity') }}</span>
                      <el-slider
                        v-model="settings.background.ocean.glintDensity"
                        :min="OCEAN_GLINT_DENSITY_RANGE[0]"
                        :max="OCEAN_GLINT_DENSITY_RANGE[1]"
                        :disabled="!settings.background.ocean.waterCaustics"
                        :aria-label="t('background.ocean.glintDensity')"
                      />
                    </label>
                    <label
                      v-for="control in oceanControls"
                      :key="control.key"
                      class="bg-switcher-setting-row"
                    >
                      <span>{{ t(`background.ocean.${control.key}`) }}</span>
                      <el-slider
                        v-model="settings.background.ocean[control.key]"
                        :min="0"
                        :max="control.max"
                        :aria-label="t(`background.ocean.${control.key}`)"
                      />
                    </label>
                  </template>
                  <template v-if="effectiveDynamicType === BgType.Meadow">
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.character') }}</span>
                      <el-select
                        v-model="settings.background.meadow.character"
                        :aria-label="t('background.meadow.character')"
                      >
                        <el-option
                          v-for="option in meadowCharacterOptions"
                          :key="option"
                          :label="t(`background.meadow.characterOptions.${option}`)"
                          :value="option"
                        />
                      </el-select>
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.clickToMove') }}</span>
                      <el-switch
                        v-model="settings.background.meadow.clickToMove"
                        :disabled="settings.background.meadow.character === MeadowCharacter.None"
                        :aria-label="t('background.meadow.clickToMove')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.showCat') }}</span>
                      <el-switch v-model="settings.background.meadow.showCat" />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.meadow.catCount') }}</span>
                      <el-slider v-model="settings.background.meadow.catCount" :min="0" :max="3" />
                    </label>
                  </template>
                  <template v-if="effectiveDynamicType === BgType.Beach">
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.beach.showMainIsland') }}</span>
                      <el-switch v-model="settings.background.beach.showMainIsland" />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.waterCaustics') }}</span>
                      <el-switch
                        v-model="settings.background.beach.waterCaustics"
                        :aria-label="t('background.waterCaustics')"
                      />
                    </label>
                    <label
                      v-for="control in beachWaterControls"
                      :key="control.key"
                      class="bg-switcher-setting-row"
                    >
                      <span>{{ t(`background.beach.${control.key}`) }}</span>
                      <el-slider
                        v-model="settings.background.beach[control.key]"
                        :min="control.min"
                        :max="control.max"
                        :disabled="!settings.background.beach.waterCaustics"
                        :aria-label="t(`background.beach.${control.key}`)"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.beach.restKayaksAtNight') }}</span>
                      <el-switch
                        v-model="settings.background.beach.restKayaksAtNight"
                        :aria-label="t('background.beach.restKayaksAtNight')"
                      />
                    </label>
                    <label
                      v-for="control in beachControls"
                      :key="control.key"
                      class="bg-switcher-setting-row"
                    >
                      <span>{{ t(`background.beach.${control.key}`) }}</span>
                      <el-slider
                        v-model="settings.background.beach[control.key]"
                        :min="control.min"
                        :max="control.max"
                        :aria-label="t(`background.beach.${control.key}`)"
                      />
                    </label>
                  </template>
                  <template v-if="effectiveDynamicType === BgType.Cosmos">
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.cosmos.showZodiac') }}</span>
                      <el-switch
                        v-model="settings.background.cosmos.showZodiac"
                        :aria-label="t('background.cosmos.showZodiac')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.cosmos.galaxyBrightness') }}</span>
                      <el-slider
                        v-model="settings.background.cosmos.galaxyBrightness"
                        :min="COSMOS_GALAXY_BRIGHTNESS_RANGE[0]"
                        :max="COSMOS_GALAXY_BRIGHTNESS_RANGE[1]"
                        :step="0.05"
                        :aria-label="t('background.cosmos.galaxyBrightness')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.cosmos.meteorRate') }}</span>
                      <el-slider
                        v-model="settings.background.cosmos.meteorRate"
                        :min="COSMOS_METEOR_RATE_RANGE[0]"
                        :max="COSMOS_METEOR_RATE_RANGE[1]"
                        :step="0.1"
                        :aria-label="t('background.cosmos.meteorRate')"
                      />
                    </label>
                  </template>
                  <template v-if="effectiveDynamicType === BgType.Rain">
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.rain.pendant') }}</span>
                      <el-select
                        v-model="settings.background.rain.pendant"
                        :aria-label="t('background.rain.pendant')"
                      >
                        <el-option
                          v-for="option in rainPendantOptions"
                          :key="option"
                          :label="t(`background.rain.pendantOptions.${option}`)"
                          :value="option"
                        />
                      </el-select>
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.rain.showDrops') }}</span>
                      <el-switch
                        v-model="settings.background.rain.showDrops"
                        :aria-label="t('background.rain.showDrops')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.rain.fogLevel') }}</span>
                      <el-slider
                        v-model="settings.background.rain.fogLevel"
                        :min="RAIN_FOG_LEVEL_RANGE[0]"
                        :max="RAIN_FOG_LEVEL_RANGE[1]"
                        :step="0.05"
                        :aria-label="t('background.rain.fogLevel')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.rain.intensity') }}</span>
                      <el-slider
                        v-model="settings.background.rain.intensity"
                        :min="RAIN_INTENSITY_RANGE[0]"
                        :max="RAIN_INTENSITY_RANGE[1]"
                        :step="0.05"
                        :aria-label="t('background.rain.intensity')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.rain.lightCount') }}</span>
                      <el-slider
                        v-model="settings.background.rain.lightCount"
                        :min="RAIN_LIGHT_COUNT_RANGE[0]"
                        :max="RAIN_LIGHT_COUNT_RANGE[1]"
                        :step="1"
                        :aria-label="t('background.rain.lightCount')"
                      />
                    </label>
                  </template>
                  <template v-if="effectiveDynamicType === BgType.Aura">
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.aura.orbCount') }}</span>
                      <el-slider
                        v-model="settings.background.aura.orbCount"
                        :min="AURA_ORB_COUNT_RANGE[0]"
                        :max="AURA_ORB_COUNT_RANGE[1]"
                        :step="1"
                        :aria-label="t('background.aura.orbCount')"
                      />
                    </label>
                    <label class="bg-switcher-setting-row">
                      <span>{{ t('background.aura.speed') }}</span>
                      <el-slider
                        v-model="settings.background.aura.speed"
                        :min="AURA_SPEED_RANGE[0]"
                        :max="AURA_SPEED_RANGE[1]"
                        :step="0.1"
                        :aria-label="t('background.aura.speed')"
                      />
                    </label>
                  </template>
                </div>
              </details>
            </template>
          </div>
        </template>
        <div v-if="source === 'online'" class="bg-switcher-online">
          <div class="bg-switcher-online-input">
            <el-input
              v-model="tempOnlineUrl"
              placeholder="https://example.com/image.jpg"
              @keydown.enter.prevent="changeOnlineBg"
            >
              <template #prepend>URL</template>
            </el-input>
            <el-button type="primary" @click="changeOnlineBg">
              {{ t('background.apply') }}
            </el-button>
          </div>
          <ul class="bg-switcher-hint">
            <li>{{ t('background.onlineTips.a') }}</li>
            <li v-if="!settings.background.online.cache.enabled">
              {{ t('background.onlineTips.b') }}
            </li>
            <li>{{ t('background.onlineTips.c') }}</li>
          </ul>
        </div>
      </section>
      <section class="bg-switcher-section bg-switcher-display">
        <h3>{{ t('common.sections.appearance') }}</h3>
        <p v-if="dynamicActive" class="bg-switcher-hint">
          {{ t('background.dynamicDisabledNote') }}
        </p>
        <div class="bg-switcher-settings">
          <label class="bg-switcher-setting-row">
            <span>{{ t('background.blur') }}</span>
            <el-slider
              v-model="settings.background.blur"
              :aria-label="t('background.blur')"
              :disabled="blurDisabled"
            />
          </label>
          <label class="bg-switcher-setting-row">
            <span>{{ t('background.vignette') }}</span>
            <el-switch
              v-model="settings.background.vignette"
              :aria-label="t('background.vignette')"
            />
          </label>
          <label class="bg-switcher-setting-row">
            <span>{{ t('background.mask.enable') }}</span>
            <el-switch
              v-model="settings.background.mask.enabled"
              :aria-label="t('background.mask.enable')"
            />
          </label>
          <label class="bg-switcher-setting-row bg-switcher-mask-colors">
            <span>{{ t('background.mask.color') }}</span>
            <div class="bg-switcher-mask-options">
              <label v-for="group in groups" :key="group" class="bg-switcher-mask-option">
                <span>{{ label(group) }}</span>
                <el-color-picker
                  :model-value="maskColors[group]"
                  :predefine="maskPredefineColors"
                  :aria-label="`${t('background.mask.color')} · ${label(group)}`"
                  show-alpha
                  @change="(value: string | null) => setMaskColor(group, value)"
                />
              </label>
            </div>
          </label>
        </div>
      </section>
    </el-scrollbar>

    <template #footer>
      <el-space>
        <el-tooltip
          v-if="dynamicSettingsChanged"
          effect="dark"
          :content="t('background.resetCurrentDynamicHint')"
          placement="top-end"
        >
          <el-button text @click="resetDynamicSettings">
            {{ t('background.resetDefaults') }}
          </el-button>
        </el-tooltip>
        <el-button type="primary" @click="saveAndClose">{{ t('newtab:common.save') }}</el-button>
      </el-space>
    </template>
  </el-drawer>
</template>
