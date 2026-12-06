<script setup lang="ts">
import type { UploadRequestOptions } from 'element-plus'
import Plus from '~icons/fa7-solid/plus'

import { useFaviconUpload } from '@newtab/composables/useFaviconUpload'

defineProps<{ modelValue?: string; hint?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { beforeFaviconUpload, httpRequest } = useFaviconUpload()
function upload(option: UploadRequestOptions) {
  return httpRequest(option, (value) => emit('update:modelValue', value))
}
</script>

<template>
  <div class="favicon-uploader-container">
    <el-upload
      class="favicon-uploader"
      :show-file-list="false"
      :http-request="upload"
      :before-upload="beforeFaviconUpload"
      accept="image/*"
    >
      <img v-if="modelValue" :src="modelValue" class="favicon-uploader-img" alt="" />
      <el-icon v-else class="favicon-uploader-icon"><plus /></el-icon>
    </el-upload>
    <div>
      <template v-if="hint">{{ hint }}<br /></template>ICO、SVG、PNG、JPG、WebP
    </div>
  </div>
</template>

<style lang="scss">
.favicon-uploader {
  &-container {
    display: flex;
    gap: 12px;
    align-items: center;
    font-size: var(--el-font-size-extra-small);
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }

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
    border-radius: var(--le-radius-medium);
    transition: var(--el-transition-duration-fast);

    &:hover,
    &:focus-visible {
      border-color: var(--el-color-primary);

      .favicon-uploader-icon {
        color: var(--el-color-primary);
      }
    }
  }
}
</style>
