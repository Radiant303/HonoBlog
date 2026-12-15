<script setup lang="ts">
import { provide, shallowRef } from "vue";
import ToastHost from "../components/shared/ToastHost.vue";
import { RouterView } from "vue-router";

// Modal dialogs make the rest of the document inert, including notifications.
const dialog = shallowRef<HTMLDialogElement>();
provide("admin-dialog", dialog);
</script>
<template>
  <Teleport :to="dialog ?? 'body'"><ToastHost /></Teleport>
  <RouterView v-slot="{ Component }">
    <component v-if="Component" :is="Component" />
    <div v-else class="admin-skeleton admin-boot" role="status">
      <span class="admin-loader" aria-hidden="true" /><span class="sr-only">正在加载后台…</span>
    </div>
  </RouterView>
  <div class="admin-progress" aria-hidden="true" />
</template>
