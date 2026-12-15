<script setup lang="ts">
defineProps<{
  kind: 'table' | 'overview' | 'settings' | 'editor' | 'friends' | 'projects';
  label: string;
  columns?: number;
}>();
</script>

<template>
  <tbody v-if="kind==='table'" class="admin-skeleton" :aria-label="label">
    <tr v-for="row in 10" :key="row" aria-hidden="true">
      <td v-for="col in columns" :key="col" :class="{ 'check-cell': col === 1 }">
        <span class="placeholder" :style="{ width: col === 1 ? '16px' : 52 + (row * 17 + col * 7) % 42 + '%' }" />
      </td>
    </tr>
  </tbody>
  <div v-else class="admin-skeleton" :class="['loading-'+kind, { 'editor-layout':kind==='editor' }]" role="status">
    <span class="sr-only">{{ label }}</span>
    <template v-if="kind==='overview'">
      <div class="summary">
        <span class="placeholder" />
        <div class="tiles"><span v-for="n in 4" :key="n" class="placeholder" /></div>
        <span class="placeholder" />
      </div>
      <span class="placeholder chart" />
    </template>
    <div v-else-if="kind==='friends' || kind==='projects'" class="content-card-grid" :class="{ 'project-grid': kind === 'projects' }">
      <div v-for="n in (kind === 'projects' ? 8 : 6)" :key="n" class="admin-card card">
        <span v-if="kind==='projects'" class="placeholder cover" />
        <div class="lines">
          <span v-if="kind==='friends'" class="placeholder avatar" />
          <span class="placeholder short" /><span class="placeholder" /><span class="placeholder" />
        </div>
      </div>
    </div>
    <template v-else-if="kind==='editor'">
      <div class="lines">
        <template v-for="n in 5" :key="n">
          <span class="placeholder short" /><span class="placeholder control" />
        </template>
      </div>
      <div class="lines">
        <span class="placeholder short" /><span class="placeholder control" />
        <span class="placeholder field" /><span class="placeholder control" />
        <span class="placeholder body" />
      </div>
    </template>
    <template v-else>
      <div v-for="n in 2" :key="n" class="lines">
        <span class="placeholder short" />
        <div class="form-grid">
          <span class="placeholder control" /><span class="placeholder control" />
        </div>
        <span class="placeholder short" /><span class="placeholder field" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.placeholder {
  display: block;
  height: 14px;
  border-radius: var(--admin-radius-md);
  --base: rgb(var(--color-text-primary) / .065);
  background: linear-gradient(100deg, var(--base) 34%, rgb(var(--color-text-primary) / .025) 50%, var(--base) 66%);
  background-size: 300% 100%;
}
@media (prefers-reduced-motion: no-preference) {
  .placeholder { animation: sweep 1.8s ease-in-out infinite; }
}
@keyframes sweep {
  from { background-position: 100% 50%; }
  to { background-position: -100% 50%; }
}
.admin-skeleton .check-cell span { height: 16px; }
.summary { display: grid; grid-template-columns: 3fr 4fr 5fr; gap: 16px; }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.summary > * { height: 200px; }
.tiles span { height: 100%; }
.chart { height: 406px; margin-top: 16px; }
.lines { display: grid; gap: 20px; padding: 20px; }
.short { width: 32%; }
.control { height: 32px; }
.field { height: 110px; }
.cover { aspect-ratio: 16/9; height: auto; }
.project-grid .lines { padding: 12px; gap: 12px; }
.avatar { width: 48px; height: 48px; border-radius: 50%; }
.loading-editor .lines, .card { border: 1px solid var(--color-border-default); border-radius: var(--admin-radius); }
.loading-editor .body { height: 45vh; }
@media (max-width: 1199px) {
  .summary { grid-template-columns: 3fr 4fr; }
  .summary > :last-child { grid-column: 1/-1; }
}
@media (max-width: 767px) {
  .summary { grid-template-columns: minmax(0, 1fr); }
  .summary > * { height: 340px; }
  .summary .tiles { height: 400px; }
  .summary > :last-child { height: 370px; }
}
@media (max-width: 639px) {
  .admin-skeleton tr td { grid-column: 1/-1; }
}
</style>
