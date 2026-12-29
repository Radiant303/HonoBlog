<script setup lang="ts">
import HealthStatus from "../components/HealthStatus.vue";
import { useHealthCheck } from "../composables/useHealthCheck";

const { health, error, checkHealth } = useHealthCheck();
</script>

<template>
  <HealthStatus :health="health" :error="error" @retry="checkHealth" />
</template>
