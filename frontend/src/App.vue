<script setup lang="ts">
import HealthStatus from "./components/HealthStatus.vue";
</script>

<template>
  <main class="page-shell">
    <section class="intro" aria-labelledby="page-title">
      <p class="eyebrow">HONOBLOG · PHASE 01</p>
      <h1 id="page-title">工程联通检查</h1>
      <p class="intro-copy">
        此页面仅验证 Vue、Hono 与 SQLite 的基础联通，不包含博客业务页面。
      </p>
    </section>
    <HealthStatus />
  </main>
</template>
