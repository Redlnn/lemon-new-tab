<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import AddRound from '~icons/ic/round-add'
import EventRound from '~icons/ic/round-event'

import {
  formatCountdownCompactDays,
  formatCountdownPrefixKey,
  useWidgetsStore,
  type CountdownViewItem,
} from './composables/useWidgetsState'
import WidgetCardShell, { type WidgetCardMode } from './WidgetCardShell.vue'

const props = withDefaults(
  defineProps<{
    mode?: WidgetCardMode
    focusCountdownId?: string | null
  }>(),
  { mode: 'desktop', focusCountdownId: null },
)

const emit = defineEmits<{
  dragStart: [event: PointerEvent]
  collapse: []
  close: []
  back: []
  openFull: []
}>()

const { t } = useTranslation()
const store = useWidgetsStore()

const activeFocusId = ref<string | null>(props.focusCountdownId)

watch(
  () => props.focusCountdownId,
  (next) => {
    activeFocusId.value = next
  },
)

const hero = computed(
  () =>
    (activeFocusId.value
      ? store.orderedCountdowns.find((item) => item.id === activeFocusId.value)
      : null) ?? store.heroCountdown,
)
const secondaryItems = computed(() =>
  store.orderedCountdowns.filter((item) => item.id !== hero.value?.id).slice(0, 4),
)

function handleSelectSecondary(item: CountdownViewItem) {
  activeFocusId.value = null
  if (!item.pinned) void store.setHeroCountdown(item.id)
}
</script>

<template>
  <widget-card-shell
    :mode="mode"
    :title="t('builtinApps.countdown')"
    @drag-start="emit('dragStart', $event)"
    @collapse="emit('collapse')"
    @close="emit('close')"
    @back="emit('back')"
    @open-full="emit('openFull')"
  >
    <template #icon><event-round /></template>
    <template #meta>
      <span v-if="store.orderedCountdowns.length > 0" class="lemon-widget-badge">
        {{ store.orderedCountdowns.length }}
      </span>
    </template>

    <div v-if="hero" class="lemon-countdown-body">
      <div class="lemon-countdown-hero" :style="{ '--cd-accent': hero.color }">
        <div class="lemon-countdown-hero__top">
          <span class="lemon-countdown-hero__title" :title="hero.title">{{ hero.title }}</span>
          <span class="lemon-countdown-hero__tag">{{
            t(formatCountdownPrefixKey(hero.info.kind))
          }}</span>
        </div>
        <div class="lemon-countdown-hero__metric">
          <template v-if="hero.info.kind === 'today'">
            <span class="lemon-countdown-hero__today">{{ t('widgets.countdown.today') }}</span>
          </template>
          <template v-else>
            <span class="lemon-countdown-hero__days">{{ hero.info.days }}</span>
            <span class="lemon-countdown-hero__unit">{{ t('widgets.countdown.dayUnit') }}</span>
          </template>
          <span class="lemon-countdown-hero__date">{{ hero.info.targetDateIso }}</span>
        </div>
        <div class="lemon-countdown-hero__bar">
          <div
            class="lemon-countdown-hero__bar-fill"
            :style="{ width: `${hero.info.progressPercent}%` }"
          ></div>
        </div>
      </div>

      <div v-if="secondaryItems.length > 0" class="lemon-countdown-list">
        <button
          v-for="item in secondaryItems"
          :key="item.id"
          type="button"
          class="lemon-countdown-item"
          :style="{ '--cd-accent': item.color }"
          :title="t('widgets.countdown.pinCover')"
          @click="handleSelectSecondary(item)"
        >
          <span class="lemon-countdown-item__dot"></span>
          <span class="lemon-countdown-item__title">{{ item.title }}</span>
          <span class="lemon-countdown-item__days">
            {{ formatCountdownCompactDays(item.info, t) }}
          </span>
        </button>
      </div>
    </div>

    <div v-else class="lemon-countdown-empty">
      <div class="lemon-countdown-empty__text">{{ t('widgets.countdown.empty') }}</div>
      <button type="button" class="lemon-pomo-primary-btn" @click="emit('openFull')">
        <el-icon :size="14"><add-round /></el-icon>
        <span>{{ t('widgets.countdown.addFirst') }}</span>
      </button>
    </div>
  </widget-card-shell>
</template>
