<script setup lang="ts">defineProps<{ message: string }>();</script>
<template><div class="empty-state"><span aria-hidden="true">◌</span><p>{{ message }}</p></div></template>
