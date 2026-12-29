import { createApp } from "vue";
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
installNavigationProgress(app, router);
router.beforeEach(async (to) => {
  if (to.name === "login") return true;
  const state = await restoreSession();
  if (!state.user) return { name: "login", query: { returnTo: to.fullPath } };
  if (state.user.role !== "admin") return { name: "login", query: { reason: "forbidden" } };
  return true;
});
const titles: Record<string,string> = { overview:'管理概览', login:'登录', posts:'文章管理', 'post-new':'新建文章', 'post-edit':'编辑文章', settings:'站点设置', comments:'评论管理', projects:'项目管理', friends:'友链管理', about:'关于内容' };
titles['usage-logs'] = '使用日志';
titles.trash = '文章回收站';
router.afterEach((to, from, failure) => {
  if (!failure && to.name !== from.name) document.title = `${titles[String(to.name)]} - HonoBlog 管理后台`;
});
app.use(router).mount("#admin");
