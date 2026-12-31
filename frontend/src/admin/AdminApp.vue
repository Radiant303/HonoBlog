<script setup lang="ts">
import { adminMessages as t } from "../common/i18n/admin";
import { inject, provide, shallowRef } from "vue";
import ToastHost from "../components/shared/ToastHost.vue";
import { RouterView } from "vue-router";
import { NAVIGATION_PROGRESS, PROGRESS_FADE } from "./navigation-progress";

const progress = inject(NAVIGATION_PROGRESS)!;

// 模态对话框会使外部内容不可交互，因此轻提示挂载到对话框内部。
const dialog = shallowRef<HTMLDialogElement>();
provide("admin-dialog", dialog);
</script>
<template>
  <Teleport :to="dialog ?? 'body'"><ToastHost /></Teleport>
  <RouterView v-slot="{ Component }">
    <component v-if="Component" :is="Component" />
    <div v-else class="admin-skeleton admin-boot" role="status">
      <span class="admin-loader" aria-hidden="true" /><span class="sr-only">{{ t.loadingAdmin }}</span>
    </div>
  </RouterView>
  <div v-if="progress.percent" :key="progress.run" class="admin-progress" aria-hidden="true"
    :class="{ complete: progress.percent === 100 }"
    :style="{
      '--progress': `${progress.percent}%`,
      '--fade-delay': `${PROGRESS_FADE.delay}ms`,
      '--fade-duration': `${PROGRESS_FADE.duration}ms`,
    }" />
</template>
