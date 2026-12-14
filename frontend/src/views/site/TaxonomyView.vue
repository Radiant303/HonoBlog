<script setup lang="ts">
import { computed, inject } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import PostTimeline from "../../components/site/PostTimeline.vue";
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "taxonomy" ? state.page : null);
</script>

<template><div v-if="page" class="standard-page"><PageHeader :prefix="state.path.startsWith('/tags/') ? '标签：' : '分类：'" :title="page.taxonomy.name" :description="`共有 ${page.posts.length} 篇文章。`" /><PostTimeline :posts="page.posts" /></div></template>
