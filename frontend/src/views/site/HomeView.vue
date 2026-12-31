<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, inject } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import { useHomeQuote } from "../../composables/useHomeQuote";
import HomeHero from "../../components/site/HomeHero.vue";
import PostCard from "../../components/site/PostCard.vue";
import Pagination from "../../components/shared/Pagination.vue";
import EmptyState from "../../components/shared/EmptyState.vue";

const t = useMessages();
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "home" ? state.page : null);
const quote = useHomeQuote(() => page.value?.number === 1 && state.settings.hitokoto && !state.settings.heroQuote);
</script>

<template>
  <template v-if="page">
    <HomeHero v-if="page.number === 1" :settings="state.settings" :quote="quote" />
    <div class="home-grid" :class="{ 'continued-page': page.number > 1 }">
      <div class="min-width-0"><section id="latest-posts" aria-labelledby="latest-title"><div id="latest-title" class="section-title">{{ page.number === 1 ? t.latest : t.allPosts(page.number) }}</div><ul class="post-list"><PostCard v-for="post in page.posts.items" :key="post.slug" :post="post" /></ul><EmptyState v-if="page.posts.items.length === 0" :message="t.noPosts" /><Pagination :current="page.number" :total="Math.ceil(page.posts.total / page.posts.pageSize)" /></section></div>
      <aside class="home-aside"><section><div class="section-title">{{ t.categories }}</div><div v-if="page.categories.length" class="category-list"><a v-for="category in page.categories" :key="category.slug" class="category-item" :href="category.url"><span class="item-bg" aria-hidden="true"></span><div class="category-content"><i class="iconfont icon-folder" aria-hidden="true"></i><span class="grow">{{ category.name }}</span><span>{{ category.postCount }}</span></div></a></div><p v-else class="taxonomy-empty">{{ t.noCategories }}</p></section><section><div class="section-title">{{ t.popularTags }}</div><div v-if="page.tags.length" class="tag-list"><a v-for="tag in page.tags.slice(0, 10)" :key="tag.slug" class="tag-item" :href="tag.url"><span class="item-bg" aria-hidden="true"></span><div class="tag-content"><span>{{ tag.name }}</span><span class="tag-count">({{ tag.postCount }})</span></div></a></div><p v-else class="taxonomy-empty">{{ t.noTags }}</p><div v-if="page.tags.length > 10" class="more-tags"><a href="/tags">{{ t.moreTags }}</a></div></section></aside>
    </div>
  </template>
</template>
