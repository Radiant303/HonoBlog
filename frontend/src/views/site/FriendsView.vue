<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, inject, ref } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import CommentsPanel from './CommentsPanel.vue';
import EmptyState from "../../components/shared/EmptyState.vue";

const t = useMessages();
const state = inject(SITE_STATE_KEY)!;
const failed = ref(new Set<string>());
const example = computed(() => ({
  title: state.settings.title,
  description: state.settings.description,
  link: state.settings.url || state.origin,
  avatar: state.settings.avatar || t.value.avatarUrl,
}));
const page = computed(() => state.page.kind === "friends" ? state.page : null);
</script>

<template>
  <div v-if="page" class="standard-page"><div class="plain-stack"><PageHeader :title="t.friends" :description="t.friendsDescription" /><ul v-if="page.items.length" class="card-grid"><li v-for="friend in page.items" :key="friend.link"><a class="friend-link" :href="friend.link" target="_blank" rel="noopener noreferrer external"><div class="friend-card"><img v-if="friend.image && !failed.has(friend.image)" @error="failed.add(friend.image)" :src="friend.image" :alt="t.avatar(friend.title)" loading="lazy"><span v-else class="friend-letter" aria-hidden="true">{{ friend.title.slice(0, 1) }}</span><div class="friend-info"><div class="friend-title">{{ friend.title }}</div><div class="friend-description">{{ friend.description || t.interesting }}</div></div><i class="iconfont icon-external-link" aria-hidden="true"></i></div></a></li></ul><EmptyState v-else :message="t.noFriends" /><article class="markdown friend-application"><h2 id="怎么申请友链" class="heading" tabindex="-1">{{ t.apply }}<a class="heading-anchor" href="#怎么申请友链" :aria-label="t.anchor"><i class="iconfont icon-link" aria-hidden="true"></i></a></h2><p>{{ state.settings.friendsApplication }}</p><p>{{ t.example }}</p>
    <div class="code-block">
      <span class="lang-tag">yml</span>
      <pre class="code-plain" tabindex="0"><code class="language-yml"><span v-for="(value,key,index) in example" :key="key" class="line">{{ index ? '\n' : '' }}<span class="code-tag">{{ key }}</span>: <span class="code-string">{{ value }}</span></span></code></pre>
    </div>
  </article><CommentsPanel v-if="state.settings.friendsComments !== false" path="/friends" /></div></div>
</template>
