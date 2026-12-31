<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, inject, ref } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import ReadingAside from "../../components/site/ReadingAside.vue";
import { useReadingProgress } from "../../composables/useReadingProgress";
import CommentsPanel from './CommentsPanel.vue';
import EmptyState from "../../components/shared/EmptyState.vue";
import { vMermaid } from "../../components/shared/mermaid";

const t = useMessages();
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "about" ? state.page : null);
const aside = ref<InstanceType<typeof ReadingAside> | null>(null);
const headings = computed(() => page.value?.headings ?? []);
const toc = computed(() => aside.value?.toc ?? null);
const { progress, active } = useReadingProgress(headings, toc);
</script>

<template>
  <template v-if="page"><div class="head-gradient" aria-hidden="true"></div><div class="article-layout"><div class="about-header"><PageHeader :title="page.title" :description="page.description" /></div><div class="about-main"><article v-if="page.page" id="markdown-wrapper" class="markdown" v-mermaid v-html="page.page.contentHtml"></article><EmptyState v-else :message="t.noAbout" /><CommentsPanel v-if="page.page?.comments" path="/about" /></div><ReadingAside ref="aside" :headings="headings" :progress="progress" :active="active" :actions="false" /></div></template>
</template>
