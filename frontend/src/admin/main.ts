import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import AdminApp from "./AdminApp.vue";
import AdminLayout from "../layouts/AdminLayout.vue";
import LoginView from "../views/admin/LoginView.vue";
import PostsView from "../views/admin/PostsView.vue";
import EditorView from "../views/admin/EditorView.vue";
import SettingsView from "../views/admin/SettingsView.vue";
import { restoreSession } from "./session";
import { initializeTheme } from "./theme";
import "../styles/admin.css";

initializeTheme();
const router = createRouter({ history: createWebHistory(), routes: [
  { path: "/admin/login", name: "login", component: LoginView },
  { path: "/admin", redirect: "/admin/posts" },
  { path: "/admin", component: AdminLayout, children: [
    { path: "posts", name: "posts", component: PostsView },
    { path: "posts/new", name: "post-new", component: EditorView },
    { path: "posts/:id/edit", name: "post-edit", component: EditorView },
    { path: "settings", name: "settings", component: SettingsView },
  ] },
  { path: "/:pathMatch(.*)*", redirect: "/admin/posts" },
] });
router.beforeEach(async (to) => {
  const state = await restoreSession();
  if (to.name === "login") return true;
  if (!state.user) return { name: "login", query: { returnTo: to.fullPath } };
  if (state.user.role !== "admin") return { name: "login", query: { reason: "forbidden" } };
  return true;
});
router.afterEach((to) => { document.title = `${to.name === "login" ? "登录" : to.name === "posts" ? "文章管理" : to.name === "settings" ? "站点设置" : to.name === "post-new" ? "新建文章" : "编辑文章"} - HonoBlog 管理后台`; });
createApp(AdminApp).use(router).mount("#admin");
