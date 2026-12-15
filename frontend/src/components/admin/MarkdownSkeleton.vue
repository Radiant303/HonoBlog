<template>
  <div class="skeleton-prose" aria-hidden="true">
    <span v-for="(width, i) in [38, 94, 85, 68, 32, 88, 96, 54]" :key="i" class="skeleton-block" :style="{ width: width+'%' }" />
  </div>
</template>
<style scoped>
.skeleton-prose { display: grid; gap: 12px; }
.skeleton-block:nth-child(4n+1) { height: 22px; margin-block: 10px; }
</style>
