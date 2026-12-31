<script setup lang="ts">
import { adminMessages as t } from "../common/i18n/admin";
import { toastError } from "../common/ui";
import { defaultAvatarUrl } from "../common/site";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRouter } from 'vue-router';
import { useFocusTrap } from '../composables/useFocusTrap';
import { pending, refreshPending } from '../composables/useReview';
import { clearSession, logoutSession, session } from '../admin/session';
import { applyTheme, theme } from '../admin/theme';
import ThemeSwitch from '../components/shared/ThemeSwitch.vue';
import UserAvatar from '../components/shared/UserAvatar.vue';
import TableActionIcon from '../components/admin/TableActionIcon.vue';

const router = useRouter(), collapsed = ref(false), drawer = ref(false), quickOpen = ref(false), quickQuery = ref('');
const quickInput = ref<HTMLInputElement|null>(null), quick = ref<HTMLElement|null>(null), sidebar = ref<HTMLElement|null>(null);
const narrow = matchMedia('(max-width: 1023px)'), mobile = ref(narrow.matches);
try { collapsed.value = localStorage.getItem('blog-admin-sidebar') === 'collapsed'; } catch { /* 默认展开 */ }
const user = computed(()=>session.user);
const navigation = computed(() => [
  { section:t.value.manage, path:'/admin', title:t.value.overview, detail:t.value.overviewDetail, icon:'icon-pantone' },
  { path:'/admin/posts', title:t.value.posts, detail:t.value.postsDetail, icon:'icon-file-list' },
  { path:'/admin/comments', title:t.value.comments, detail:t.value.commentsDetail, icon:'icon-contacts-book' },
  { path:'/admin/usage-logs', title:t.value.usageLogs, detail:t.value.logsDetail, icon:'icon-timer' },
  { section:t.value.setup, path:'/admin/friends', title:t.value.friends, detail:t.value.friendsDetail, icon:'icon-hearts' },
  { path:'/admin/projects', title:t.value.projects, detail:t.value.projectsDetail, icon:'icon-flask' },
  { path:'/admin/pages/about', title:t.value.about, detail:t.value.aboutDetail, icon:'icon-ghost' },
  { path:'/admin/settings', title:t.value.settings, detail:t.value.settingsDetail, icon:'icon-t-box' },
  { section:t.value.maintenance, path:'/admin/trash', title:t.value.trash, detail:t.value.trashDetail, icon:'trash' },
]);
const pages = computed(() => [...navigation.value, { path:'/admin/posts/new', title:t.value.newPost, detail:t.value.newPostDetail },
  { path:'/admin/settings#settings-data', title:t.value.transfer, detail:t.value.transferDetail },
  { path:'/admin/settings#settings-ai', title:t.value.ai, detail:t.value.aiDetail }]);
const filteredPages = computed(()=>pages.value.filter(page=>`${page.title} ${page.detail}`.toLowerCase().includes(quickQuery.value.trim().toLowerCase())));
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
function goFirst(event: KeyboardEvent) {
  if (event.isComposing) return;
  event.preventDefault();
  const page=filteredPages.value[0];
  if(page) {quickOpen.value=false; void router.push(page.path);}
}
async function logout() {
  try { await logoutSession(); await router.push('/admin/login'); }
  catch (cause) { toastError(t.value.logoutFailed,cause); }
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
    <aside ref="sidebar" class="admin-sidebar" :class="{open:drawer}" :inert="(mobile&&!drawer)||quickOpen" :aria-label="t.navigation" :role="drawer?'dialog':undefined" :aria-modal="drawer || undefined">
      <nav class="admin-nav">
        <template v-for="(page,i) in navigation" :key="page.path">
          <div v-if="page.section" class="admin-nav-label" :class="{'admin-nav-label-spaced':i>0}">{{page.section}}</div>
          <RouterLink :to="page.path" :title="page.title" :aria-label="page.title" :class="{active:$route.path===page.path || (page.path==='/admin/posts' && $route.path.startsWith('/admin/posts/'))}" @click="drawer=false">
            <TableActionIcon v-if="page.icon==='trash'" name="delete" />
            <i v-else class="iconfont" :class="page.icon" aria-hidden="true"/>
            <span>{{page.title}}</span><span v-if="page.path==='/admin/comments' && pending" class="nav-count">{{pending}}</span>
          </RouterLink>
        </template>
      </nav>
      <div class="admin-sidebar-bottom">
        <a class="back-blog" href="/" target="_blank" rel="noopener" :aria-label="t.back"><i class="iconfont icon-arrow-left-up"/><span>{{ t.back }}</span><i class="iconfont icon-external-link"/></a>
        <button class="back-blog admin-logout" type="button" :aria-label="t.logout" @click="logout"><i class="iconfont icon-close"/><span>{{ t.logout }}</span></button>
        <div class="theme-wrap"><ThemeSwitch :label="t.theme" :preference="theme" @change="applyTheme" /></div>
      </div>
    </aside>
    <header class="admin-topbar" :inert="drawer||quickOpen">
      <div class="admin-topbar-left"><button class="circle-button admin-menu-trigger" type="button" :aria-label="t.toggleNav" :aria-expanded="mobile?drawer:!collapsed" @click="toggleSidebar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg></button><RouterLink class="admin-topbar-brand" to="/admin"><img :src="defaultAvatarUrl" alt="HonoBlog"><strong>Blog Admin</strong></RouterLink></div>
      <div class="admin-topbar-right"><button class="admin-search-trigger" type="button" :aria-label="t.searchShortcut" @click="openQuick"><i class="iconfont icon-search"/></button><RouterLink class="admin-avatar-link" to="/admin/settings" :aria-label="t.userSettings(user?.displayName || user?.login || t.administrator)"><UserAvatar class="admin-avatar" :src="user?.avatarUrl ?? null"/><span class="admin-user-name">{{user?.displayName || user?.login}}</span></RouterLink></div>
    </header>
    <main class="admin-main" id="admin-main" :inert="drawer||quickOpen">
      <div class="admin-route" :key="$route.path"><RouterView /></div>
    </main>
    <div v-if="quickOpen" class="admin-modal-root open">
      <div class="admin-modal-overlay" @click="quickOpen=false"/>
      <section ref="quick" class="admin-modal-content admin-quick" role="dialog" aria-modal="true" :aria-label="t.quick">
        <div class="admin-quick-input"><i class="iconfont icon-search"/><input ref="quickInput" v-model="quickQuery" class="form-control" :placeholder="t.searchPlaceholder" :aria-label="t.searchPages" @keydown.enter="goFirst"></div>
        <div class="admin-quick-results"><RouterLink v-for="page in filteredPages" :key="page.path" :to="page.path" @click="quickOpen=false"><strong>{{page.title}}</strong><span>{{page.detail}}</span></RouterLink><p v-if="!filteredPages.length">{{ t.noPages }}</p></div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.admin-sidebar{overflow-y:auto}.admin-nav{flex:none}.admin-sidebar-bottom{margin-top:auto}.admin-quick-results{max-height:65dvh;overflow:auto}
@media (max-width:1023px){.admin-sidebar.open{transition:none;transform:none}}
</style>
