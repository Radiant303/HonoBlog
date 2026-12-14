<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRouter } from 'vue-router';
import { useFocusTrap } from '../composables/useFocusTrap';
import { authApi } from '../admin/api';
import { pending, refreshPending } from '../composables/useReview';
import { clearSession, session } from '../admin/session';
import { applyTheme, theme } from '../admin/theme';
import UserAvatar from '../components/shared/UserAvatar.vue';

const router = useRouter(), collapsed = ref(false), drawer = ref(false), quickOpen = ref(false), quickQuery = ref('');
const quickInput = ref<HTMLInputElement|null>(null), quick = ref<HTMLElement|null>(null), sidebar = ref<HTMLElement|null>(null);
const narrow = matchMedia('(max-width: 1023px)'), mobile = ref(narrow.matches);
try { collapsed.value = localStorage.getItem('blog-admin-sidebar') === 'collapsed'; } catch { /* 默认展开 */ }
const user = computed(()=>session.user);
const themeOffset = computed(() => ({ light: 3, system: 33, dark: 63 }[theme.value]));
const navigation = [
  { path:'/admin', title:'管理概览', detail:'阅读、评论与访客统计', icon:'icon-home' },
  { path:'/admin/posts', title:'文章管理', detail:'筛选、复制、删除和发布文章', icon:'icon-file-list' },
  { path:'/admin/comments', title:'评论管理', detail:'审核、屏蔽与恢复评论', icon:'icon-user-heart' },
  { path:'/admin/friends', title:'友链管理', detail:'添加和排序朋友站点', icon:'icon-link' },
  { path:'/admin/projects', title:'项目管理', detail:'展示和隐藏项目', icon:'icon-t-box' },
  { path:'/admin/pages/about', title:'关于页面', detail:'修改个人介绍', icon:'icon-pen' },
  { path:'/admin/settings', title:'站点设置', detail:'基础、Hero、外观、评论与赞赏', icon:'icon-settings' },
];
const pages = [...navigation, { path:'/admin/posts/new', title:'新建文章', detail:'编辑 Markdown 与发布设置' },
  { path:'/admin/settings#settings-ai', title:'AI 模型', detail:'协议、模型、思考等级和上下文' }];
const filteredPages = computed(()=>pages.filter(page=>`${page.title} ${page.detail}`.toLowerCase().includes(quickQuery.value.trim().toLowerCase())));
function resize() { mobile.value=narrow.matches; drawer.value=false; }
useFocusTrap(drawer,sidebar,()=>drawer.value=false);
useFocusTrap(quickOpen,quick,()=>quickOpen.value=false,quickInput);
function expired() {
  if (!session.user) return;
  clearSession();
  void router.replace({name:'login',query:{returnTo:router.currentRoute.value.fullPath,reason:'expired'}});
}
function toggleSidebar() {
  if (mobile.value) drawer.value=!drawer.value;
  else {
    collapsed.value=!collapsed.value;
    try { localStorage.setItem('blog-admin-sidebar', collapsed.value?'collapsed':'expanded'); } catch { /* 当前页面生效 */ }
  }
}
async function openQuick() {
  if(drawer.value) { drawer.value=false; await nextTick(); }
  quickQuery.value=''; quickOpen.value=true;
}
function keydown(event:KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || !(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return;
  if (event.key.toLowerCase()==='k') { event.preventDefault(); if(quickOpen.value) quickOpen.value=false; else void openQuick(); }
  if (event.key.toLowerCase()==='b' && !quickOpen.value && !(event.target as HTMLElement).closest?.('input,textarea,[contenteditable]')) { event.preventDefault();toggleSidebar(); }
}
function goFirst() {
  const page=filteredPages.value[0];
  if(page) {quickOpen.value=false; void router.push(page.path);}
}
const logoutError=ref('');
async function logout() {
  try { await authApi.logout(); clearSession(); await router.push('/admin/login'); }
  catch { logoutError.value='退出失败，请重试。'; }
}
watch(()=>router.currentRoute.value.path,()=>{ drawer.value=false; quickOpen.value=false; });
onMounted(()=>{
  window.addEventListener('admin-session-expired',expired);
  narrow.addEventListener('change',resize);
  document.addEventListener('keydown',keydown);
  void refreshPending();
});
onBeforeUnmount(()=>{
  window.removeEventListener('admin-session-expired',expired);
  narrow.removeEventListener('change',resize);
  document.removeEventListener('keydown',keydown);
});
</script>
<template>
  <div :class="{'admin-sidebar-collapsed':collapsed && !mobile}">
    <div class="admin-sidebar-overlay" :class="{show:drawer}" @click="drawer=false"/>
    <aside ref="sidebar" class="admin-sidebar" :class="{open:drawer}" :inert="(mobile&&!drawer)||quickOpen" aria-label="后台导航" :role="drawer?'dialog':undefined" :aria-modal="drawer || undefined">
      <nav class="admin-nav">
        <template v-for="(page,i) in navigation" :key="page.path">
          <div v-if="i===1 || i===3" class="admin-nav-label" :class="{'admin-nav-label-spaced':i===3}">{{i===1?'内容管理':'内容设置'}}</div>
          <RouterLink :to="page.path" :title="page.title" :aria-label="page.title" :class="{active:$route.path===page.path || (page.path==='/admin/posts' && $route.path.startsWith('/admin/posts/'))}" @click="drawer=false">
            <svg v-if="page.path==='/admin' || page.path==='/admin/settings'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <path v-if="page.path==='/admin'" d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>
              <path v-else d="M3 7h4m6 0h8M3 17h8m6 0h4M7 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0m4 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0"/>
            </svg><i v-else class="iconfont" :class="page.icon"/><span>{{page.title}}</span><span v-if="page.path==='/admin/comments' && pending" class="nav-count">{{pending}}</span>
          </RouterLink>
        </template>
      </nav>
      <div class="admin-sidebar-bottom">
        <a class="back-blog" href="/" target="_blank" rel="noopener" aria-label="返回博客"><i class="iconfont icon-arrow-left-up"/><span>返回博客</span><i class="iconfont icon-external-link"/></a>
        <button class="back-blog admin-logout" type="button" aria-label="退出登录" @click="logout"><i class="iconfont icon-close"/><span>退出登录</span></button>
        <span v-if="logoutError" role="alert">{{logoutError}}</span>
        <div class="theme-wrap"><div class="theme-switch" role="radiogroup" aria-label="后台主题"><div class="theme-thumb" :style="{ transform: `translateX(${themeOffset}px)` }" /><div class="theme-buttons">
          <button v-for="item in ['light','system','dark']" :key="item" type="button" :aria-label="item" :aria-checked="theme===item" role="radio" @click="applyTheme(item as 'light' | 'system' | 'dark')"><i class="iconfont" :class="`icon-${item==='light'?'sun':item==='dark'?'moon':'computer'}`"/></button>
        </div></div></div>
      </div>
    </aside>
    <header class="admin-topbar" :inert="drawer||quickOpen">
      <div class="admin-topbar-left"><button class="circle-button admin-menu-trigger" type="button" aria-label="收起或展开后台导航" :aria-expanded="mobile?drawer:!collapsed" @click="toggleSidebar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg></button><RouterLink class="admin-topbar-brand" to="/admin"><img src="/images/hanbing.jpg" alt="HonoBlog"><strong>Blog Admin</strong></RouterLink></div>
      <div class="admin-topbar-right"><button class="admin-search-trigger" type="button" aria-label="搜索后台功能（Ctrl K）" @click="openQuick"><i class="iconfont icon-search"/></button><RouterLink class="admin-avatar-link" to="/admin/settings" :aria-label="`${user?.displayName ?? '管理员'}的设置`"><UserAvatar class="admin-avatar" :src="user?.avatarUrl ?? null"/><span class="admin-user-name">{{user?.displayName}}</span></RouterLink></div>
    </header>
    <main class="admin-main" id="admin-main" :inert="drawer||quickOpen"><RouterView :key="$route.path"/></main>
    <div v-if="quickOpen" class="admin-modal-root open">
      <div class="admin-modal-overlay" @click="quickOpen=false"/>
      <section ref="quick" class="admin-modal-content admin-quick" role="dialog" aria-modal="true" aria-label="快速前往">
        <div class="admin-quick-input"><i class="iconfont icon-search"/><input ref="quickInput" v-model="quickQuery" class="form-control" placeholder="搜索管理页面…" aria-label="搜索管理页面" @keydown.enter="!$event.isComposing && goFirst()"></div>
        <div class="admin-quick-results"><RouterLink v-for="page in filteredPages" :key="page.path" :to="page.path" @click="quickOpen=false"><strong>{{page.title}}</strong><span>{{page.detail}}</span></RouterLink><p v-if="!filteredPages.length">没有匹配的管理页面</p></div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.admin-sidebar{overflow-y:auto}.admin-nav{flex:none}.admin-sidebar-bottom{margin-top:auto}.admin-quick-results{max-height:65dvh;overflow:auto}.nav-count{margin-left:auto;font-size:12px;min-width:20px;text-align:center;background:rgb(var(--color-accent)/.12);color:rgb(var(--color-accent));border-radius:12px}
@media (max-width:1023px){.admin-sidebar.open{transition:none;transform:none}}
</style>
