<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, inject } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import PostTimeline from "../../components/site/PostTimeline.vue";

const t = useMessages();
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "taxonomy" ? state.page : null);
</script>

<template><div v-if="page" class="standard-page"><PageHeader :prefix="state.path.startsWith('/tags/') ? t.tag : t.category" :title="page.taxonomy.name" :description="t.postCount(page.posts.length)" /><PostTimeline :posts="page.posts" /></div></template>
