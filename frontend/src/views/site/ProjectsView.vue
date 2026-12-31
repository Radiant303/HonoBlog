<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, inject, ref } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import EmptyState from "../../components/shared/EmptyState.vue";

const t = useMessages();
const state = inject(SITE_STATE_KEY)!;
const failed = ref(new Set<string>());
const page = computed(() => state.page.kind === "projects" ? state.page : null);
</script>

<template>
  <div v-if="page" class="standard-page"><div class="plain-stack"><PageHeader :title="t.projects" :description="t.projectsDescription" /><ul v-if="page.items.length" class="card-grid"><li v-for="project in page.items" :key="project.link"><a class="project-link" :href="project.link" target="_blank" rel="noopener noreferrer external"><div class="project-card"><div class="project-image"><img v-if="project.image && !failed.has(project.image)" @error="failed.add(project.image)" :src="project.image" :alt="t.cover(project.title)" loading="lazy"><span v-else class="project-letter" aria-hidden="true">{{ project.title.slice(0, 1) }}</span></div><div class="project-copy"><div><span class="project-title">{{ project.title }}</span><i class="iconfont icon-external-link" aria-hidden="true"></i></div><p>{{ project.description || t.noDescription }}</p></div></div></a></li></ul><EmptyState v-else :message="t.noProjects" /></div></div>
</template>
