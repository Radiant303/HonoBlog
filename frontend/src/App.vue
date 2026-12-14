<script setup lang="ts">
import SearchDialog from "./components/site/SearchDialog.vue";
import ToastHost from "./components/shared/ToastHost.vue";
</script>
<template>
  <RouterView />
  <SearchDialog />
  <ToastHost />
</template>
