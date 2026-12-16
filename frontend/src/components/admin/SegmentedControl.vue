<script setup lang="ts">
defineProps<{ label: string; divided?: boolean }>();
</script>

<template>
  <div class="segment" :class="{ divided }" role="group" :aria-label="label">
    <slot />
  </div>
</template>

<style scoped>
.segment {
  display: inline-flex;
  flex: none;
  max-width: 100%;
  height: 32px;
  padding: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  border: 1px solid var(--color-border-default);
  border-radius: var(--admin-radius);
  background: rgb(var(--color-muted) / .6);
}
.segment :slotted(button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: none;
  padding: 0 12px;
  border-radius: var(--admin-radius-md);
  white-space: nowrap;
  color: rgb(var(--color-text-secondary));
  font-size: var(--admin-text-xs);
  line-height: 1rem;
  font-weight: 500;
  transition: color .15s, background-color .15s;
}
.segment :slotted(button:enabled:hover),
.segment :slotted(button[aria-pressed=true]) { color: rgb(var(--color-text-primary)); }
.segment :slotted(button[aria-pressed=true]) {
  background: rgb(var(--color-bg-root));
  box-shadow: 0 1px 3px rgb(0 0 0 / .1), 0 1px 2px -1px rgb(0 0 0 / .1);
}
.segment :slotted(button:focus-visible) { outline: 2px solid var(--color-ring); outline-offset: -2px; }
.divided { height: 28px; padding: 0; background: transparent; }
.divided :slotted(button) { padding: 0 8px; color: rgb(var(--color-text-primary)); border-radius: 0; }
.divided :slotted(button:not(:first-child)) { border-left: 1px solid var(--color-border-default); }
.divided :slotted(button:enabled:hover),
.divided :slotted(button[aria-pressed=true]) { background: rgb(var(--color-muted)); box-shadow: none; }
@media (max-width: 639px) {
  .segment { height: 28px; }
}
</style>
