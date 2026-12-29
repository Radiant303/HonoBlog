<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { UI } from "../../common/ui";
import { SITE_STATE_KEY } from "../../common/types";
import { formatPostDate, formatPublishedDate, isOutdated, canonicalUrl } from "../../utils/format";
import { copyText } from "../../utils/clipboard";
import ReadingAside from "../../components/site/ReadingAside.vue";
import { useReadingProgress } from "../../composables/useReadingProgress";
import ShareDialog from "../../components/site/ShareDialog.vue";
import RewardDialog from "../../components/site/RewardDialog.vue";
import CommentsPanel from './CommentsPanel.vue';
import AuthorSignature from "../../components/shared/AuthorSignature.vue";
import { vMermaid } from "../../components/shared/mermaid";
const state = inject(SITE_STATE_KEY)!;
const share = ref(false), reward = ref(false);
const page = computed(() => state.page.kind === "post" ? state.page : null);
const aside = ref<InstanceType<typeof ReadingAside> | null>(null);
const headings = computed(() => page.value?.post.headings ?? []);
const toc = computed(() => aside.value?.toc ?? null);
const { progress, active } = useReadingProgress(headings, toc);
const canonical = computed(() => canonicalUrl(state.settings.url ?? state.origin, page.value?.post.url ?? state.path));
const outdated = computed(() => page.value ? isOutdated(page.value.post.date, page.value.post.lastMod, new Date()) : false);
async function copyArticleLink() {
  try { await copyText(canonical.value); UI.toast("文章链接已复制"); }
  catch { UI.toast("文章链接复制失败", {type:"error",description:"请选中链接手动复制"}); }
}
</script>

<template>
  <template v-if="page">
    <div class="head-gradient" aria-hidden="true"></div>
    <div class="article-layout">
      <div class="article-header"><header><h1>{{ page.post.title }}</h1><div class="article-meta"><div class="post-meta"><div><i class="iconfont icon-calendar" aria-hidden="true"></i><time :datetime="page.post.date">{{ formatPostDate(page.post.date) }}</time><span v-if="page.post.lastMod" class="edited">(已编辑)</span></div><div><i class="iconfont icon-file-list" aria-hidden="true"></i><span>{{ page.post.wordCount }} 字</span></div><div><i class="iconfont icon-timer" aria-hidden="true"></i><span>{{ page.post.readingMinutes }} 分钟</span></div></div></div><div class="archive-info"><div v-for="category in page.post.categories" :key="category.slug"><i class="iconfont icon-folder" aria-hidden="true"></i><a :href="`/categories/${category.slug}`">{{ category.name }}</a></div><div v-if="page.post.tags.length"><i class="iconfont icon-hashtag" aria-hidden="true"></i><a v-for="tag in page.post.tags" :key="tag.slug" :href="`/tags/${tag.slug}`">{{ tag.name }}</a></div></div><div v-if="outdated" class="outdate"><span>这篇文章最后修改于 {{ formatPostDate(page.post.lastMod ?? page.post.date) }}，部分内容可能已经过时或不适用，如有疑问可联系作者。</span></div></header></div>
      <div class="article-main"><article id="markdown-wrapper" class="markdown" v-mermaid v-html="page.post.contentHtml"></article></div>
      <ReadingAside ref="aside" :headings="headings" :progress="progress" :active="active"
        @share="share = true" @reward="reward = true" />
      <div class="article-bottom"><section><section class="copyright"><p>文章标题：{{ page.post.title }}</p><p>文章作者：<span data-blog-author>{{ state.settings.author }}</span></p><p><span>文章链接：{{ canonical }}</span> <button type="button" class="copyright-url" @click="copyArticleLink">[复制]</button></p><p>最后修改时间：<time :datetime="page.post.date">{{ formatPublishedDate(page.post.date) }}</time></p><hr><div><AuthorSignature :name="state.settings.author" :signature="state.settings.signature" /><p>商业转载请联系站长获得授权，非商业转载请注明本文出处及文章链接，您可以自由地在任何媒体以任何形式复制和分发作品，也可以修改和创作，但是分发衍生作品时必须采用相同的许可协议。<br>本文采用 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a> 进行许可。</p></div></section><nav class="post-nav" aria-label="文章导航"><div><a v-if="page.previous" :href="page.previous.url" :aria-label="`上一篇：${page.previous.title}`"><i class="iconfont icon-arrow-left" aria-hidden="true"></i><span>{{ page.previous.title }}</span></a></div><div><a v-if="page.next" class="next" :href="page.next.url" :aria-label="`下一篇：${page.next.title}`"><span>{{ page.next.title }}</span><i class="iconfont icon-arrow-right" aria-hidden="true"></i></a></div></nav><CommentsPanel v-if="page.post.comments" :key="page.post.url" :path="page.post.url" /></section></div>
    </div>
    <ShareDialog v-if="share" :via="state.settings.twitter" :canonical="canonical" :title="page.post.title" @close="share = false" /><RewardDialog v-if="reward" :reward="state.settings.reward" @close="reward = false" />
  </template>
</template>
