import { LOCALE_KEY, resolveLocale } from "../common/i18n";
import { adminLocale, adminMessages } from "../common/i18n/admin";
import { createApp, watchEffect } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import AdminApp from "./AdminApp.vue";
import OverviewView from '../views/admin/OverviewView.vue';
import AdminLayout from "../layouts/AdminLayout.vue";
import LoginView from "../views/admin/LoginView.vue";
import PostsView from "../views/admin/PostsView.vue";
import UsageLogsView from "../views/admin/UsageLogsView.vue";
import EditorView from "../views/admin/EditorView.vue";
import CommentsView from '../views/admin/CommentsView.vue';
import AboutEditor from '../views/admin/AboutEditor.vue';
import LinksView from '../views/admin/LinksView.vue';
import SettingsView from "../views/admin/SettingsView.vue";
import { installNavigationProgress } from "./navigation-progress";
import { restoreSession } from "./session";
import { initializeTheme } from "./theme";
import { unmatchedPath } from "../utils/sitePath";
import "../styles/admin.css";

initializeTheme();
adminLocale.value = resolveLocale(document.documentElement.lang);
const router = createRouter({ history: createWebHistory(), routes: [
  { path: "/admin/login", name: "login", component: LoginView },
  { path: "/admin", component: AdminLayout, children: [
    { path: '', name: 'overview', component: OverviewView },
    { path: "comments", name: "comments", component: CommentsView },
    { path: "usage-logs", name: "usage-logs", component: UsageLogsView },
    { path: "posts", name: "posts", component: PostsView },
    { path: "trash", name: "trash", component: PostsView, props: { trash: true } },
    { path: "posts/new", name: "post-new", component: EditorView },
    { path: "posts/:id/edit", name: "post-edit", component: EditorView },
    { path: 'projects', name: 'projects', component: LinksView, props: {kind:'projects'} },
    { path: 'friends', name: 'friends', component: LinksView, props: {kind:'friends'} },
    { path: 'pages/about', name: 'about', component: AboutEditor },
    { path: "settings", name: "settings", component: SettingsView },
  ] },
  { path: "/" + unmatchedPath, redirect: "/admin" },
] });
const app = createApp(AdminApp);
app.provide(LOCALE_KEY, adminLocale);
installNavigationProgress(app, router);
router.beforeEach(async (to) => {
  if (to.name === "login") return true;
  const state = await restoreSession();
  if (!state.user) return { name: "login", query: { returnTo: to.fullPath } };
  if (state.user.role !== "admin") return { name: "login", query: { reason: "forbidden" } };
  return true;
});
watchEffect(() => {
  document.documentElement.lang = adminLocale.value;
  const t = adminMessages.value;
  const titles: Record<string, string> = {
    overview: t.overview, login: t.login, posts: t.posts, "post-new": t.newPost, "post-edit": t.editPost,
    settings: t.settings, comments: t.comments, projects: t.projects, friends: t.friends, about: t.about,
    "usage-logs": t.usageLogs, trash: t.postTrash,
  };
  const title = titles[String(router.currentRoute.value.name)];
  if (title) document.title = title + " - " + t.adminTitle;
});
app.use(router).mount("#admin");
