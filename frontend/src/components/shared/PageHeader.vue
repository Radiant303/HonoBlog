<script setup lang="ts">
withDefaults(defineProps<{ title: string; description: string; prefix?: string; rule?: boolean }>(), { prefix: "", rule: false });
</script>

<template>
  <header class="page-header"><h1>{{ prefix }}<span class="highlight"><span class="highlight-bg" aria-hidden="true"></span>{{ title }}</span></h1><p>{{ description }}</p><hr v-if="rule"></header>
</template>
