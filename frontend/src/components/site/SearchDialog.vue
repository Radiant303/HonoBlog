<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useFocusTrap } from "../../composables/useFocusTrap";
import { useSearch } from "../../composables/useSearch";
import HighlightText from "../shared/HighlightText";
const open = ref(false), container = ref<HTMLElement | null>(null), input = ref<HTMLInputElement | null>(null);
function close() { open.value = false; }
function show() { open.value = true; }
const search = useSearch(open, input, close);
useFocusTrap(open, container, close, input);
onMounted(() => window.addEventListener("site-search-open", show));
onBeforeUnmount(() => window.removeEventListener("site-search-open", show));
</script>
<template>
  <Teleport v-if="open" to="body"><div class="modal-backdrop search-backdrop" @click.self="close">
    <div class="modal-content">
      <section ref="container" class="search-panel" role="dialog" aria-modal="true" aria-label="站内搜索" tabindex="-1">
        <input ref="input" v-model="search.query.value" class="search-input" type="text" placeholder="Search..." autocomplete="off" aria-label="搜索内容" :aria-describedby="search.results.value.length ? 'search-count' : undefined" aria-controls="search-results" />
        <div id="search-results" class="search-results" aria-live="polite">
          <div v-if="!search.query.value.trim() || search.debouncing.value" class="search-state">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m18.031 16.617 4.283 4.282-1.415 1.415-4.282-4.283A8.96 8.96 0 0 1 11 20c-4.968 0-9-4.032-9-9s4.032-9 9-9 9 4.032 9 9a8.96 8.96 0 0 1-1.969 5.617m-2.006-.742A6.98 6.98 0 0 0 18 11c0-3.867-3.133-7-7-7s-7 3.133-7 7 3.133 7 7 7a6.98 6.98 0 0 0 4.875-1.975z"/></svg>
          </div>
          <div v-else-if="search.loading.value" class="search-state" role="status">
            <svg class="spin" viewBox="0 0 24 24" aria-label="加载中"><path fill="currentColor" d="M12 2a1 1 0 0 1 1 1v3a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1m0 15a1 1 0 0 1 1 1v3a1 1 0 1 1-2 0v-3a1 1 0 0 1 1-1m8.66-10a1 1 0 0 1-.366 1.366l-2.598 1.5a1 1 0 1 1-1-1.732l2.598-1.5A1 1 0 0 1 20.66 7M7.67 14.5a1 1 0 0 1-.367 1.366l-2.598 1.5a1 1 0 1 1-1-1.732l2.598-1.5a1 1 0 0 1 1.366.366M20.66 17a1 1 0 0 1-1.366.366l-2.598-1.5a1 1 0 0 1 1-1.732l2.598 1.5A1 1 0 0 1 20.66 17M7.67 9.5a1 1 0 0 1-1.367.366l-2.598-1.5a1 1 0 1 1 1-1.732l2.598 1.5A1 1 0 0 1 7.67 9.5"/></svg>
          </div>
          <div v-else-if="search.error.value" class="search-state search-state-column" role="alert"><p>{{ search.error.value }}</p><button class="text-button" type="button" @click="search.retry">重新搜索</button></div>
          <div v-else-if="search.empty.value" class="search-state search-state-column">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 11v2l-5.327 6H11v2H3v-2l5.326-6H3v-2zm10-8v2l-5.327 6H21v2h-8v-2l5.326-6H13V3z"/></svg><div>无内容</div>
          </div>
          <template v-else>
            <div id="search-count" class="search-count">找到以下 {{ search.results.value.length }} 条结果</div>
            <a v-for="post in search.results.value" :key="post.slug" class="search-result" :href="post.url" @click="close">
              <div class="search-result-title"><HighlightText :text="post.title" :query="search.query.value" /></div>
              <p><HighlightText :text="post.snippet" :query="search.query.value" /></p>
            </a>
          </template>
        </div>
      </section>
    </div>
  </div></Teleport>
</template>
