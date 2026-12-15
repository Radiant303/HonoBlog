<script setup lang="ts">
import AdminSelect from './AdminSelect.vue';
import { computed } from 'vue';

const props = defineProps<{ page: number; total: number; loading: boolean; sizes: number[] }>();
const size = defineModel<number>('pageSize', { required: true });
const emit = defineEmits<{ change: [page: number] }>();
const sizeOptions = computed(() => Object.fromEntries(props.sizes.map(n => [String(n), String(n)])));
function changeSize(next: string) {
  size.value = Number(next);
  emit('change', 1);
}
const count = computed(() => Math.max(1, Math.ceil(props.total / size.value)));
const pages = computed(() => {
  const length = Math.min(5, count.value);
  const first = Math.max(1, Math.min(props.page - 2, count.value - length + 1));
  return Array.from({ length }, (_, index) => first + index);
});
</script>

<template>
  <footer class="table-footer">
    <span class="page-total">总计：<strong>{{ total }}</strong></span>
    <div class="page-size">
      <label for="page-size" class="page-size-label">每页行数</label>
      <AdminSelect compact id="page-size" label="每页行数" :model-value="String(size)" :options="sizeOptions" :disabled="loading" @update:model-value="changeSize" />
    </div>
    <nav class="pagination" aria-label="分页">
      <button type="button" class="page-button page-edge" aria-label="第一页" :disabled="loading || page <= 1" @click="emit('change', 1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m11 7-5 5 5 5m7-10-5 5 5 5"/></svg>
      </button>
      <button type="button" class="page-button" aria-label="上一页" :disabled="loading || page <= 1" @click="emit('change', page-1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
      </button>
      <button v-for="n in pages" :key="n" type="button" class="page-button" :class="{active:page===n}"
        :aria-current="page===n?'page':undefined" :disabled="loading" @click="emit('change', n)">{{n}}</button>
      <button type="button" class="page-button" aria-label="下一页" :disabled="loading || page >= count" @click="emit('change', page+1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>
      <button type="button" class="page-button page-edge" aria-label="最后一页" :disabled="loading || page >= count" @click="emit('change', count)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 7 5 5-5 5m7-10 5 5-5 5"/></svg>
      </button>
    </nav>
  </footer>
</template>

<style scoped>
svg { margin: auto; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.page-size .field-select { width: 68px; }
@media (max-width: 639px) {
  .page-size :deep(.admin-select-trigger) { background: rgb(var(--color-bg-secondary)); }
}
</style>
