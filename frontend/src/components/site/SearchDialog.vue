<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import type { SearchResult } from "../../common/types";
import { vFocusTrap } from "../shared/focusTrap";
import HighlightText from "../shared/HighlightText";

const t = useMessages();

defineProps<{
  open: boolean;
  results: SearchResult[];
  loading: boolean;
  debouncing: boolean;
  error: string;
  empty: boolean;
}>();
const query = defineModel<string>({ required: true });
const emit = defineEmits<{ close: []; retry: [] }>();
function close() { emit("close"); }
</script>
<template>
  <Teleport v-if="open" to="body"><div class="modal-backdrop search-backdrop" @click.self="close">
    <div class="modal-content">
      <section v-focus-trap="close" class="search-panel" role="dialog" aria-modal="true" :aria-label="t.siteSearch" tabindex="-1">
        <input v-model="query" class="search-input" type="text" placeholder="Search..." autocomplete="off" :aria-label="t.searchQuery" :aria-describedby="results.length ? 'search-count' : undefined" aria-controls="search-results" />
        <div id="search-results" class="search-results" aria-live="polite">
          <div v-if="!query.trim() || debouncing" class="search-state">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m18.031 16.617 4.283 4.282-1.415 1.415-4.282-4.283A8.96 8.96 0 0 1 11 20c-4.968 0-9-4.032-9-9s4.032-9 9-9 9 4.032 9 9a8.96 8.96 0 0 1-1.969 5.617m-2.006-.742A6.98 6.98 0 0 0 18 11c0-3.867-3.133-7-7-7s-7 3.133-7 7 3.133 7 7 7a6.98 6.98 0 0 0 4.875-1.975z"/></svg>
          </div>
          <div v-else-if="loading" class="search-state" role="status">
            <svg class="spin" viewBox="0 0 24 24" :aria-label="t.loading"><path fill="currentColor" d="M12 2a1 1 0 0 1 1 1v3a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1m0 15a1 1 0 0 1 1 1v3a1 1 0 1 1-2 0v-3a1 1 0 0 1 1-1m8.66-10a1 1 0 0 1-.366 1.366l-2.598 1.5a1 1 0 1 1-1-1.732l2.598-1.5A1 1 0 0 1 20.66 7M7.67 14.5a1 1 0 0 1-.367 1.366l-2.598 1.5a1 1 0 1 1-1-1.732l2.598-1.5a1 1 0 0 1 1.366.366M20.66 17a1 1 0 0 1-1.366.366l-2.598-1.5a1 1 0 0 1 1-1.732l2.598 1.5A1 1 0 0 1 20.66 17M7.67 9.5a1 1 0 0 1-1.367.366l-2.598-1.5a1 1 0 1 1 1-1.732l2.598 1.5A1 1 0 0 1 7.67 9.5"/></svg>
          </div>
          <div v-else-if="error" class="search-state search-state-column" role="alert"><p>{{ error }}</p><button class="text-button" type="button" @click="emit('retry')">{{ t.retrySearch }}</button></div>
          <div v-else-if="empty" class="search-state search-state-column">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 11v2l-5.327 6H11v2H3v-2l5.326-6H3v-2zm10-8v2l-5.327 6H21v2h-8v-2l5.326-6H13V3z"/></svg><div>{{ t.empty }}</div>
          </div>
          <template v-else>
            <div id="search-count" class="search-count">{{ t.results(results.length) }}</div>
            <a v-for="post in results" :key="post.slug" class="search-result" :href="post.url" @click="close">
              <div class="search-result-title"><HighlightText :text="post.title" :query="query" /></div>
              <p><HighlightText :text="post.snippet" :query="query" /></p>
            </a>
          </template>
        </div>
      </section>
    </div>
  </div></Teleport>
</template>
