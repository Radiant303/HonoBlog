<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  kind: 'table' | 'editor';
  label: string;
  columns?: Record<string, boolean>;
  pageSize?: number;
  selectable?: boolean;
  actionCount?: number;
}>(), { selectable: true, actionCount: 3 });
const visibleColumns = computed(() => Object.keys(props.columns ?? {}).filter(key => props.columns?.[key]));
const lengths = [78, 60, 88, 68, 54, 82, 64, 74, 90, 58];
const length = (index: number) => `${lengths[index % lengths.length]}%`;
</script>

<template>
  <tbody v-if="kind === 'table'" class="admin-skeleton table-skeleton" :aria-label="label">
    <tr v-for="(_, index) in Math.min(pageSize ?? 10, 20)" :key="index" aria-hidden="true"
      :style="{ '--line': length(index), '--detail': length(index + 3) }">
      <td v-if="selectable" class="check-cell"><span class="skeleton-block" /></td>
      <td v-for="column in visibleColumns" :key="column" :class="`col-${column}`">
        <div v-if="column === 'title' || column === 'author'" class="identity">
          <span v-if="column === 'author'" class="skeleton-block avatar" />
          <div class="identity-text">
            <span class="skeleton-block primary" />
            <span class="skeleton-block secondary" />
          </div>
        </div>
        <div v-else-if="column === 'tags'" class="chips">
          <span class="skeleton-block" /><span class="skeleton-block" />
        </div>
        <span v-else class="skeleton-block" />
      </td>
      <td class="col-actions">
        <div class="table-actions"><span v-for="n in actionCount" :key="n" class="skeleton-block" /></div>
      </td>
    </tr>
  </tbody>
  <div v-else class="admin-skeleton loading-editor editor-layout" role="status">
    <span class="sr-only">{{ label }}</span>
    <div class="lines">
      <template v-for="n in 5" :key="n">
        <span class="skeleton-block short" /><span class="skeleton-block control" />
      </template>
    </div>
    <div class="lines">
      <span class="skeleton-block short" /><span class="skeleton-block control" />
      <span class="skeleton-block field" /><span class="skeleton-block control" />
      <span class="skeleton-block body" />
    </div>
  </div>
</template>

<style scoped>
.table-skeleton { pointer-events: none; }
.table-skeleton .skeleton-block {
  max-width: 100%;
  height: 12px;
  border-radius: 4px;
  background: color-mix(in srgb, rgb(var(--color-muted)) 97%, rgb(var(--color-text-primary)));
  animation: none;
}
@media (prefers-reduced-motion: no-preference) {
  .table-skeleton .skeleton-block {
    animation: table-pulse 2s cubic-bezier(.4, 0, .6, 1) var(--loading-delay) infinite;
  }
}
@keyframes table-pulse { 50% { opacity: .5; } }
.check-cell .skeleton-block { width: 16px; height: 16px; }
.identity { display: flex; align-items: center; gap: 9px; }
.identity .avatar { flex: none; width: 32px; height: 32px; border-radius: 50%; }
.identity-text { display: grid; gap: 7px; width: 100%; max-width: 320px; }
.col-author .identity-text { max-width: 108px; }
.identity-text .primary { width: var(--line); height: 14px; }
.identity-text .secondary { width: calc(var(--detail) * .75); height: 10px; background: rgb(var(--color-muted)); }
.col-content .skeleton-block { width: min(var(--line), 320px); }
.col-article .skeleton-block { width: min(var(--detail), 160px); }
.col-category .skeleton-block { width: 44px; height: 18px; }
.chips { display: flex; gap: 5px; }
.chips .skeleton-block { width: 38px; height: 18px; }
.col-status .skeleton-block { width: 50px; height: 20px; border-radius: 6px; }
.col-words .skeleton-block { width: 36px; }
.col-ip .skeleton-block { width: 92px; }
.col-time .skeleton-block, .col-updated .skeleton-block { width: 116px; }
.col-actions .table-actions { gap: 16px; margin-inline: 0; }
.table-actions .skeleton-block { width: 16px; height: 16px; }
.lines { display: grid; gap: 20px; padding: 20px; border: 1px solid var(--color-border-default); border-radius: var(--admin-radius); }
.short { width: 32%; }
.control { height: 32px; }
.field { height: 110px; }
.body { height: 45vh; }
@media (max-width: 639px) {
  .table-skeleton td { align-content: center; min-height: 25px; }
  .table-skeleton :is(.col-title, .col-author, .col-content, .col-article, .col-ip, .col-updated, .col-actions) {
    grid-column: 1 / -1;
  }
  .col-title .identity { min-height: 2lh; }
  .col-author .identity { min-height: 40px; }
  .chips { justify-content: flex-end; padding-left: 2em; }
  .col-time .skeleton-block { width: 122px; }
  .col-actions .table-actions { gap: 18px; padding-right: 8px; border-top: 1px solid var(--color-border-default); padding-block: 16px 8px; }
}
</style>
