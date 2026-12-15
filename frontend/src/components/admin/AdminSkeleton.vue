<script setup lang="ts">
defineProps<{
  kind: 'table' | 'editor';
  label: string;
  columns?: number;
}>();
</script>

<template>
  <tbody v-if="kind==='table'" class="admin-skeleton" :aria-label="label">
    <tr v-for="row in 10" :key="row" aria-hidden="true">
      <td v-for="col in columns" :key="col" :class="{ 'check-cell': col === 1 }">
        <span class="skeleton-block" :style="{ width: col === 1 ? '16px' : 52 + (row * 17 + col * 7) % 42 + '%' }" />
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
.admin-skeleton .check-cell span { height: 16px; }
.lines { display: grid; gap: 20px; padding: 20px; border: 1px solid var(--color-border-default); border-radius: var(--admin-radius); }
.short { width: 32%; }
.control { height: 32px; }
.field { height: 110px; }
.body { height: 45vh; }
@media (max-width: 639px) {
  .admin-skeleton tr td { grid-column: 1/-1; }
}
</style>
