<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import AdminSelect from './AdminSelect.vue';
import { computed } from 'vue';
import { ADMIN_PAGE_SIZES } from '../../common/types';

const props = defineProps<{ page: number; total: number; pageSize: number; loading: boolean }>();
const emit = defineEmits<{ change: [page: number, pageSize?: number] }>();
const sizeOptions = Object.fromEntries(ADMIN_PAGE_SIZES.map(n => [n, String(n)]));
const count = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const pages = computed<(number | '…')[]>(() => {
  const last = count.value;
  if (last <= 4) return Array.from({ length: last }, (_, index) => index + 1);
  if (props.page <= 2) return [1, 2, '…', last];
  if (props.page >= last - 1) return [1, '…', last - 1, last];
  return [1, '…', props.page, '…', last];
});
</script>

<template>
  <footer class="table-footer">
    <div class="page-summary">
      <span class="page-total">{{ t.total }}<strong>{{ total.toLocaleString(t.locale) }}</strong></span>
      <div class="page-size">
        <label for="page-size" class="page-size-label">{{ t.pageSizeLabel }}</label>
        <AdminSelect compact id="page-size" :label="t.pageSizeLabel" :model-value="String(pageSize)" :options="sizeOptions" :disabled="loading" @update:model-value="emit('change', 1, Number($event))" />
      </div>
    </div>
    <nav class="pagination" :aria-label="t.pagination">
      <button type="button" class="page-button page-edge" :aria-label="t.first" :disabled="loading || page <= 1" @click="emit('change', 1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m11 7-5 5 5 5m7-10-5 5 5 5"/></svg>
      </button>
      <button type="button" class="page-button" :aria-label="t.previous" :disabled="loading || page <= 1" @click="emit('change', page-1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
      </button>
      <span class="page-position" aria-live="polite">{{ page }} / {{ count }}</span>
      <template v-for="(n, index) in pages" :key="n === '…' ? 'gap-' + index : n">
        <span v-if="n === '…'" class="page-ellipsis" aria-hidden="true">...</span>
        <button v-else type="button" class="page-button page-number" :class="{ active: page === n }"
          :aria-label="t.page(n)" :aria-current="page === n ? 'page' : undefined" :disabled="loading"
          @click="n !== page && emit('change', n)">{{ n }}</button>
      </template>
      <button type="button" class="page-button" :aria-label="t.next" :disabled="loading || page >= count" @click="emit('change', page+1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>
      <button type="button" class="page-button page-edge" :aria-label="t.last" :disabled="loading || page >= count" @click="emit('change', count)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 7 5 5-5 5m7-10 5 5-5 5"/></svg>
      </button>
    </nav>
  </footer>
</template>

<style scoped>
.table-footer {
  container: pager / inline-size;
  flex: none;
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--color-border-default);
  background: rgb(var(--color-bg-root));
  color: rgb(var(--color-text-secondary) / .8);
  font-size: var(--admin-text-sm);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.page-summary, .page-total, .page-size, .pagination, .page-button {
  display: flex;
  align-items: center;
  gap: 8px;
}
.page-total { gap: 6px; }
.page-total strong { color: rgb(var(--color-text-primary)); font-weight: 500; }
.page-size .field-select { width: 70px; }
.page-size :deep(.admin-select-trigger) { color: rgb(var(--color-text-primary)); font-weight: 500; }
.page-position, .page-size-label { display: none; }
.page-button {
  justify-content: center;
  min-width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--color-border-default);
  border-radius: var(--admin-radius);
  background: rgb(var(--color-bg-primary));
  color: rgb(var(--color-text-secondary));
  font: inherit;
  transition: background-color .15s, color .15s;
}
.page-number { padding: 0 8px; }
.page-button:enabled:hover { background: rgb(var(--color-muted)); color: rgb(var(--color-text-primary)); }
.page-button:focus {
  outline: none;
  border-color: var(--color-ring);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-ring) 50%, transparent);
}
.page-button.active, .page-button.active:hover {
  border-color: transparent;
  background: rgb(var(--color-accent)) padding-box;
  color: #fff;
  font-weight: 600;
}
.page-button:disabled { cursor: not-allowed; opacity: .5; color: rgb(var(--color-text-secondary) / .5); }
.page-button svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.page-ellipsis { padding: 0 4px; color: rgb(var(--color-text-secondary) / .6); font-weight: 400; }
[data-theme='dark'] .page-button:not(.active) { background: rgb(255 255 255 / .05); }
[data-theme='dark'] .page-button:not(.active):enabled:hover { background: rgb(255 255 255 / .085); }
@container pager (min-width: 42rem) {
  .page-size-label { display: block; }
}
@container pager (min-width: 36rem) {
  .page-summary { gap: 12px; margin-right: 4px; }
}
@container pager (max-width: 36rem) {
  .pagination { gap: 6px; }
}
@container pager (max-width: 32rem) {
  .page-edge { display: none; }
  .pagination { gap: 4px; }
  .page-ellipsis { padding: 0 2px; }
}
@container pager (max-width: 24rem) {
  .page-summary { margin-right: auto; }
  .page-position { display: block; padding: 0 4px; color: rgb(var(--color-text-primary)); }
  .page-number, .page-ellipsis { display: none; }
  .page-button { min-width: 40px; height: 40px; }
}
@media (max-width: 640px) {
  .table-footer { padding: 8px 12px; }
  .page-total { font-size: var(--admin-text-xs); }
  .page-size .field-select { width: 64px; }
}
</style>
