<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { computed } from 'vue';
import AdminSkeleton from './AdminSkeleton.vue';

const props = defineProps<{
  label: string;
  columns: Record<string, boolean>;
  selectable?: boolean;
  actionCount: number;
  pageSize: number;
  loading: boolean;
  initialLoading: boolean;
  firstResult: boolean;
  empty: boolean;
  error: string;
}>();
defineEmits<{ retry: [] }>();
const refreshing = computed(() => props.loading && !props.initialLoading);
const span = computed(() => Object.values(props.columns).filter(Boolean).length + (props.selectable ? 2 : 1));
</script>

<template>
  <p v-if="error" class="admin-error" role="alert">{{ error }} <button type="button" @click="$emit('retry')">{{ t.retry }}</button></p>
  <span v-if="refreshing" class="sr-only" role="status">{{ t.updating }}{{ label }}…</span>
  <div class="table-wrap" :class="{ refreshing }" :aria-busy="loading">
    <table class="admin-table" :aria-label="label" :inert="refreshing">
      <slot name="head" />
      <AdminSkeleton v-if="initialLoading" kind="table" :label="t.loading + label + '…'" :columns="columns"
        :selectable="selectable" :action-count="actionCount" :page-size="pageSize" />
      <tbody v-else :class="{ 'enter-rows': firstResult }">
        <slot />
        <tr v-if="empty && !error" class="empty-row"><td :colspan="span">
          <div class="table-empty"><span class="table-empty-icon"><i class="iconfont icon-file-list" /></span><strong>{{ t.empty }}</strong></div>
        </td></tr>
      </tbody>
    </table>
  </div>
</template>
