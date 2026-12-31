<script setup lang="ts">
import { useMessages } from "../common/i18n";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { PAGE_TRANSITION_KEY, SITE_STATE_KEY } from "../common/types";
import { defaultSiteStartTime, siteNavigation } from "../common/site";
import { THEME_KEY } from "../stores/theme";
import { beijingDateTime, millisecondsPerDay } from "../utils/siteTime";
import ThemeSwitch from "../components/shared/ThemeSwitch.vue";
import SiteNavigation from "../components/site/SiteNavigation.vue";
import PageOutlet from "../components/site/PageOutlet.vue";
import BlogChat from "../components/site/BlogChat.vue";
import { useChat } from "../composables/useChat";
import { useFocusTrap } from "../composables/useFocusTrap";

const t = useMessages();

const route = useRoute();
const state = inject(SITE_STATE_KEY)!, theme = inject(THEME_KEY)!;
const pageTransition = inject(PAGE_TRANSITION_KEY)!;
const mainElement = ref<HTMLElement | null>(null);
const drawer = ref(false), drawerElement = ref<HTMLElement | null>(null);
const scrollY = ref(0), direction = ref<"up" | "down">("down"), mobile = ref(false);
let lastY = 0, frame = 0;
const isNotFound = computed(() => state.page.kind === "notfound");
const articleSlug = computed(() => state.page.kind === "post" ? state.page.post.slug : undefined);
const { turns, busy, send, stop, reset } = useChat(() => articleSlug.value);
const headerMeta = computed(() => {
  if (state.page.kind === "post") return { title: state.page.post.title, description: [...state.page.post.categories, ...state.page.post.tags].map((item) => item.name).join(" / "), slug: state.page.post.url };
  if (state.page.kind === "about") return { title: state.page.title, description: state.page.description, slug: "/about" };
  return null;
});
const hasMeta = computed(() => Boolean(headerMeta.value?.title && headerMeta.value.description && headerMeta.value.slug));
const atTop = computed(() => scrollY.value < 60);
const metaVisible = computed(() => hasMeta.value && !atTop.value);
const accessibleVisible = computed(() => metaVisible.value && scrollY.value >= 400 && direction.value === "up" && !mobile.value);
const blurOpacity = computed(() => Math.max(0, Math.min(1, Math.floor((scrollY.value - 60) / 60 * 100) / 100)));
const totalWords = computed(() => state.page.totalWords ?? 0);
const year = beijingDateTime().slice(0, 4);
const started = computed(() => new Date(state.settings.startTime ?? defaultSiteStartTime));
const copyrightYears = computed(() => {
  const startYear = beijingDateTime(started.value).slice(0, 4);
  return startYear === year ? year : `${startYear} - ${year}`;
});
const runningDays = computed(() => {
  const days = Math.floor((Date.now() - started.value.getTime()) / millisecondsPerDay);
  return days < 0 ? t.value.notLaunched : t.value.uptime(days);
});
function closeDrawer() { drawer.value = false; }
function disableOutgoingPage(element: Element) { (element as HTMLElement).inert = true; }
watch(() => route.fullPath, async () => {
  const focus = await pageTransition.entered();
  if (!focus || state.path !== route.path) return;
  await nextTick();
  mainElement.value?.focus({ preventScroll: true });
}, { flush: "post" });
function openSearch() { drawer.value = false; window.dispatchEvent(new Event("site-search-open")); }
function scrollTop() { window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
useFocusTrap(drawer, drawerElement, closeDrawer);
watch(() => state.path, closeDrawer);
function updateScroll() {
  scrollY.value = window.scrollY;
  direction.value = window.scrollY < lastY ? "up" : "down";
  lastY = window.scrollY;
  frame = 0;
}
function onScroll() { if (!frame) frame = requestAnimationFrame(updateScroll); }
function onResize() {
  mobile.value = window.matchMedia("(max-width: 767px)").matches;
  if (!mobile.value) closeDrawer();
  updateScroll();
}
let cleanupTheme: (() => void) | undefined;
onMounted(() => {
  cleanupTheme = theme.initialize();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  onResize();
});
onBeforeUnmount(() => {
  cleanupTheme?.();
  cancelAnimationFrame(frame);
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("resize", onResize);
});
</script>

<template>
  <div class="site-shell">
    <template v-if="!isNotFound">
      <a class="skip-link" href="#main-content">{{ t.skip }}</a>
      <header class="site-header">
        <div class="header-blur" :style="{ opacity: blurOpacity }" aria-hidden="true"></div>
        <div class="header-grid">
          <div class="header-cell"><button class="circle-button menu-trigger" type="button" :aria-label="t.openNavigation" :aria-expanded="drawer" @click="drawer = true"><i class="iconfont icon-menu" aria-hidden="true"></i></button><a class="logo" href="/" :title="t.backHome"><img v-if="state.settings.avatar" :src="state.settings.avatar" :alt="t.avatar(state.settings.author)"><span v-else class="brand-letter">{{ state.settings.title.slice(0, 1) }}</span></a></div>
          <div class="header-cell header-center">
            <a class="logo mobile-logo" href="/" :title="t.backHome" :inert="metaVisible" :style="{ opacity: metaVisible ? 0 : 1 }"><img v-if="state.settings.avatar" :src="state.settings.avatar" :alt="t.avatar(state.settings.author)"><span v-else class="brand-letter">{{ state.settings.title.slice(0, 1) }}</span></a>
            <SiteNavigation :path="state.path" :pill="atTop" :inert="metaVisible" :style="{ opacity: metaVisible ? 0 : 1, pointerEvents: metaVisible ? 'none' : 'auto' }" />
            <div v-if="headerMeta" class="header-meta" :class="{ show: metaVisible }"><div class="meta-left"><div class="meta-description">{{ headerMeta.description }}</div><h2 class="meta-title">{{ headerMeta.title }}</h2></div><div class="meta-right"><div class="meta-slug">{{ headerMeta.slug }}</div><div class="meta-site">{{ state.settings.title }}</div></div></div>
          </div>
          <div class="header-cell"><button class="circle-button search-trigger" type="button" :aria-label="t.searchPosts" :title="t.searchShortcut" @click="openSearch"><i class="iconfont icon-search" aria-hidden="true"></i></button></div>
        </div>
      </header>
      <div class="accessible-nav" :inert="!accessibleVisible" :class="{ show: accessibleVisible }"><SiteNavigation :path="state.path" /></div>
      <Transition name="drawer" @before-leave="disableOutgoingPage">
        <div v-if="drawer" class="drawer-root">
          <div class="drawer-overlay" @click="closeDrawer"></div>
          <nav ref="drawerElement" class="drawer-panel" role="dialog" aria-modal="true" :aria-label="t.mobileNavigation" tabindex="-1">
            <ul>
              <li v-for="(item, index) in siteNavigation" :key="item.url" :style="{ animationDelay: (index + 1) * 100 + 'ms' }">
                <a :href="item.url" :aria-current="state.path === item.url ? 'page' : undefined" @click="closeDrawer">
                  <i class="iconfont" :class="item.icon" aria-hidden="true"></i><span>{{ t[item.name] }}</span>
                </a>
              </li>
            </ul>
          </nav>
        </div>
      </Transition>
    </template>
    <main id="main-content" ref="mainElement" :class="{ 'error-main': isNotFound }" tabindex="-1">
      <RouterView v-slot="{ Component, route }">
        <div class="swup-transition-fade" :key="route.fullPath">
          <PageOutlet :path="route.path" :page="route.meta.page ?? state.page"><component :is="Component" /></PageOutlet>
        </div>
      </RouterView>
    </main>
    <template v-if="!isNotFound">
      <footer class="site-footer">
        <div class="footer-lines">
          <div class="footer-credits">
            <span>Powered by <a href="https://hono.dev/" target="_blank" rel="noopener noreferrer">Hono</a> &amp; <a href="https://vuejs.org/" target="_blank" rel="noopener noreferrer">Vue</a></span>
            <span class="design-credit">Designed by <a href="https://github.com/Radiant303" target="_blank" rel="noopener noreferrer">Radiant303</a> &amp; <a href="https://github.com/lxchapu" target="_blank" rel="noopener noreferrer">lxchapu</a></span>
          </div>
          <div class="footer-line-links"><span>©{{ copyrightYears }} <a href="/">{{ state.settings.author }}</a>.</span><a href="/rss.xml" data-native><i class="iconfont icon-rss" aria-hidden="true"></i> RSS</a><a href="/sitemap-index.xml" data-native><i class="iconfont icon-map" aria-hidden="true"></i> {{ t.sitemap }}</a></div>
          <div v-if="state.settings.footer">{{ state.settings.footer }}</div>
          <div><span class="running-days">{{ runningDays }}</span><span class="running-separator">|</span><span>{{ t.totalWords(totalWords) }}</span></div>
        </div>
        <div class="theme-wrap"><ThemeSwitch :preference="theme.preference.value" @change="theme.set" /></div>
      </footer>
      <div class="back-top-wrap"><button class="circle-button back-top" :inert="scrollY <= 100" :class="{ show: scrollY > 100 }" type="button" :aria-label="t.backTop" @click="scrollTop"><i class="iconfont icon-rocket" aria-hidden="true"></i></button></div>
    </template>
  </div>
  <BlogChat :slug="articleSlug" :turns="turns" :busy="busy" @send="send" @stop="stop" @reset="reset" />
</template>
