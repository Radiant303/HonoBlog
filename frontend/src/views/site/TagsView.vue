<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, inject } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";

const t = useMessages();
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "tags" ? state.page : null);
</script>

<template><div v-if="page" class="standard-page"><PageHeader :title="t.tagCloud" :description="t.tagCount(page.tags.length)" /><div v-if="page.tags.length" class="tag-list"><a v-for="tag in page.tags" :key="tag.slug" class="tag-item" :href="tag.url"><span class="item-bg" aria-hidden="true"></span><div class="tag-content"><span>{{ tag.name }}</span><span class="tag-count">({{ tag.postCount }})</span></div></a></div><p v-else class="taxonomy-empty">{{ t.noTags }}</p></div></template>
