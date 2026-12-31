<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { ref, watch } from 'vue';

const props = defineProps<{ label: string; inlineMore?: boolean; labels: Record<string, string>; loading: boolean }>();
const columns = defineModel<Record<string, boolean>>('columns', { required: true });
const emit = defineEmits<{ search: [reset: boolean] }>();
const expanded = ref(false), viewOpen = ref(false);
const searching = ref(false);
watch(() => props.loading, busy => { if (!busy) searching.value = false; });
function submit() {
  if (searching.value) return;
  searching.value = true;
  emit('search', false);
}
function reset() {
  searching.value = false;
  expanded.value = false;
  emit('search', true);
}
function leave(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) viewOpen.value = false;
}
</script>

<template>
  <form class="toolbar filter-toolbar" role="search" :aria-label="label" @submit.prevent="submit">
    <div class="filter-main-grid" :class="{ expandable: $slots.more && !inlineMore }">
      <slot />
      <slot v-if="inlineMore" name="more" />
      <button v-else-if="$slots.more" class="expand" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? t.collapse : t.expand }}
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
      </button>
    </div>
    <div v-if="$slots.more && !inlineMore && expanded" class="filter-main-grid extra"><slot name="more" /></div>
    <div class="filter-footer" :class="{ 'with-actions': $slots.actions }">
      <slot name="stats" />
      <button class="btn" data-reset-filters type="button" @click="reset">{{ t.reset }}</button>
      <button class="btn btn-primary" data-apply-filters type="submit" :disabled="searching" :aria-busy="searching">
        <span v-if="searching" class="admin-loader" aria-hidden="true" />{{ t.search }}
      </button>
      <slot name="actions" />
      <div class="view-options" @keydown.esc="viewOpen = false" @focusout="leave">
        <button class="btn filter-outline" data-view-options type="button" :aria-expanded="viewOpen" @click="viewOpen = !viewOpen">{{ t.view }}</button>
        <div class="popover-menu view-menu" :class="{ open: viewOpen }" role="group" :aria-label="t.columns">
          <div class="popover-menu-label">{{ t.columns }}</div>
          <label v-for="(name, key) in labels" :key="key" @mousedown.prevent>
            <input type="checkbox" :checked="columns[key]" @change="columns = { ...columns, [key]: !columns[key] }">{{ name }}
          </label>
        </div>
      </div>
    </div>
  </form>
</template>

<style scoped>
.filter-toolbar .filter-main-grid.expandable { grid-template-columns: minmax(310px,2fr) repeat(3,minmax(112px,1fr)) auto; }
.filter-toolbar .expandable :deep(.time-range-filter) { grid-column: auto; }
.filter-toolbar .filter-main-grid.extra { margin-top: 8px; grid-template-columns: repeat(auto-fit,minmax(160px,1fr)); }
.expand { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 0 4px; white-space: nowrap; font-size: 13px; color: rgb(var(--color-text-secondary)); }
.expand[aria-expanded=true] svg { transform: rotate(180deg); }
@media (max-width: 1150px) {
  .filter-toolbar .filter-main-grid.expandable { grid-template-columns: repeat(3,minmax(0,1fr)) auto; }
  .filter-toolbar .expandable :deep(.time-range-filter) { grid-column: 1/-1; }
}
@media (max-width: 640px) {
  .filter-toolbar .filter-main-grid.extra, .filter-toolbar .filter-main-grid.expandable { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .filter-footer.with-actions { grid-template-columns: repeat(4,minmax(0,1fr)); gap: 6px; }
  .filter-footer.with-actions :deep(.btn) { padding-inline: 4px; white-space: nowrap; font-size: 13px; }
}
</style>
