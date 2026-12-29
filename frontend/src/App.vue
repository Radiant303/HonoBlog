<script setup lang="ts">
import SearchDialog from "./components/site/SearchDialog.vue";
import ToastHost from "./components/shared/ToastHost.vue";
import { useSearch } from "./composables/useSearch";

const { open, query, results, loading, debouncing, error, empty, retry } = useSearch();
</script>
<template>
  <RouterView />
  <SearchDialog v-model="query" :open="open" :results="results" :loading="loading"
    :debouncing="debouncing" :error="error" :empty="empty" @close="open = false" @retry="retry" />
  <ToastHost />
</template>
