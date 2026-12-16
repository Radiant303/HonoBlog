<script setup lang="ts">
defineProps<{ name: 'view' | 'edit' | 'approved' | 'spam' | 'more' | 'copy' | 'delete' | 'restore' }>();
</script>

<template>
  <svg class="row-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-if="name === 'view'" d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <g v-else-if="name === 'edit'">
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </g>
    <path v-else-if="name === 'approved'" d="M20 6 9 17l-5-5" />
    <g v-else-if="name === 'spam'">
      <circle cx="12" cy="12" r="10" />
      <path d="m4.9 4.9 14.2 14.2" />
    </g>
    <g v-else-if="name === 'more'">
      <circle v-for="x in [5, 12, 19]" :key="x" :cx="x" cy="12" r="1" />
    </g>
    <g v-else-if="name === 'copy'">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
    </g>
    <path v-else-if="name === 'restore'" d="M3 10h11a6 6 0 0 1 0 12h-3M9 4l-6 6 6 6" />
    <path v-else-if="name === 'delete'" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
  </svg>
</template>
