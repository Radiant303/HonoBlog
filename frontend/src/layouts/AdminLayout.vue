<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink, RouterView, useRouter } from "vue-router";
import { authApi } from "../admin/api";
import { clearSession, session } from "../admin/session";
import { applyTheme, theme } from "../admin/theme";

const router = useRouter(), collapsed = ref(false), drawer = ref(false), quickOpen = ref(false), quickQuery = ref(""), quickInput = ref<HTMLInputElement>(), message = ref("");
try { collapsed.value = localStorage.getItem("blog-admin-sidebar") === "collapsed"; } catch { /* 使用展开导航。 */ }
const user = computed(() => session.user), avatar = ref("/images/hanbing.jpg");
watch(() => session.user?.avatarUrl, (value) => { avatar.value = value || "/images/hanbing.jpg"; }, { immediate: true });
const pages = [{ path: "/admin/posts", title: "文章管理", detail: "筛选、复制、删除和发布文章" }, { path: "/admin/posts/new", title: "新建文章", detail: "编辑 Markdown 与发布设置" }, { path: "/admin/settings#settings-ai", title: "AI 模型", detail: "协议、模型、思考等级和上下文" }];
const filteredPages = computed(() => pages.filter((page) => `${page.title} ${page.detail}`.toLowerCase().includes(quickQuery.value.trim().toLowerCase())));
function toggleSidebar() {
  if (matchMedia("(max-width: 1023px)").matches) drawer.value = !drawer.value;
  else { collapsed.value = !collapsed.value; try { localStorage.setItem("blog-admin-sidebar", collapsed.value ? "collapsed" : "expanded"); } catch { /* 当前页面生效。 */ } }
}
async function openQuick() { quickOpen.value = true; await nextTick(); quickInput.value?.focus(); }
function keydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); void openQuick(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") { event.preventDefault(); toggleSidebar(); }
  if (event.key === "Escape") { quickOpen.value = false; drawer.value = false; }
}
async function logout() {
  try { await authApi.logout(); } catch { /* 即使网络失败也不保留本地身份。 */ }
  clearSession(); await router.push("/admin/login");
}
onMounted(() => document.addEventListener("keydown", keydown));
onBeforeUnmount(() => document.removeEventListener("keydown", keydown));
</script>
<template>
  <div :class="{ 'admin-sidebar-collapsed': collapsed }">
    <div class="admin-sidebar-overlay" :class="{ show: drawer }" @click="drawer = false" />
    <aside class="admin-sidebar" :class="{ open: drawer }" aria-label="后台导航">
      <nav class="admin-nav">
        <div class="admin-nav-label">内容管理</div>
        <RouterLink to="/admin/posts" active-class="active" @click="drawer = false"><i class="iconfont icon-file-list" /><span>文章管理</span></RouterLink>
        <div class="admin-nav-label admin-nav-label-spaced">内容设置</div>
        <RouterLink to="/admin/settings#settings-ai" active-class="active" @click="drawer = false"><i class="iconfont icon-t-box" /><span>站点设置</span></RouterLink>
      </nav>
      <div class="admin-sidebar-bottom">
        <a class="back-blog" href="/" target="_blank" rel="noopener"><i class="iconfont icon-arrow-left-up" /><span>返回博客</span><i class="iconfont icon-external-link" /></a>
        <button class="back-blog admin-logout" type="button" @click="logout"><i class="iconfont icon-close" /><span>退出登录</span></button>
        <div class="theme-wrap"><div class="theme-switch" role="radiogroup" aria-label="后台主题"><div class="theme-thumb" /><div class="theme-buttons"><button v-for="item in ['light','system','dark']" :key="item" type="button" :aria-label="item" :aria-checked="theme === item" role="radio" @click="applyTheme(item as 'light' | 'system' | 'dark')"><i class="iconfont" :class="`icon-${item === 'light' ? 'sun' : item === 'dark' ? 'moon' : 'computer'}`" /></button></div></div></div>
      </div>
    </aside>
    <header class="admin-topbar">
      <div class="admin-topbar-left"><button class="circle-button admin-menu-trigger" type="button" aria-label="收起或展开后台导航" :aria-expanded="!collapsed" @click="toggleSidebar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg></button><RouterLink class="admin-topbar-brand" to="/admin/posts"><img src="/images/hanbing.jpg" alt="HonoBlog"><strong>Blog Admin</strong></RouterLink></div>
      <div class="admin-topbar-right"><button class="admin-search-trigger" type="button" aria-label="搜索后台功能（Ctrl K）" @click="openQuick"><i class="iconfont icon-search" /></button><RouterLink class="admin-avatar-link" to="/admin/settings#settings-ai" :aria-label="`${user?.displayName ?? '管理员'}的设置`"><img class="admin-avatar" :src="avatar" alt="" @error="avatar = '/images/hanbing.jpg'"><span class="admin-user-name">{{ user?.displayName }}</span></RouterLink></div>
    </header>
    <main class="admin-main" id="admin-main"><RouterView /></main>
    <div v-if="quickOpen" class="admin-modal-root open" @keydown.esc="quickOpen = false"><div class="admin-modal-overlay" @click="quickOpen = false" /><section class="admin-modal-content admin-quick" role="dialog" aria-modal="true" aria-label="快速前往"><div class="admin-quick-input"><i class="iconfont icon-search" /><input ref="quickInput" v-model="quickQuery" class="form-control" placeholder="搜索管理页面…" aria-label="搜索管理页面" @keydown.esc="quickOpen = false"></div><div class="admin-quick-results"><RouterLink v-for="page in filteredPages" :key="page.path" :to="page.path" @click="quickOpen = false"><strong>{{ page.title }}</strong><span>{{ page.detail }}</span></RouterLink><p v-if="!filteredPages.length">没有匹配的管理页面</p></div></section></div>
    <div v-if="message" class="admin-toasts" aria-live="polite"><div class="admin-toast">{{ message }}</div></div>
  </div>
</template>
