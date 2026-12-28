<script setup lang="ts">
import { computed, inject } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import ReadingAside from "../../components/site/ReadingAside.vue";
import CommentsPanel from './CommentsPanel.vue';
import EmptyState from "../../components/shared/EmptyState.vue";
import { vMermaid } from "../../components/shared/mermaid";
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "about" ? state.page : null);
</script>

<template>
  <template v-if="page"><div class="head-gradient" aria-hidden="true"></div><div class="article-layout"><div class="about-header"><PageHeader :title="page.title" :description="page.description" /></div><div class="about-main"><article v-if="page.page" id="markdown-wrapper" class="markdown" v-mermaid v-html="page.page.contentHtml"></article><EmptyState v-else message="站长还没有写下自述，稍后再来看看吧。" /><CommentsPanel v-if="page.page?.comments" path="/about" /></div><ReadingAside :headings="page.headings" :actions="false" /></div></template>
</template>
