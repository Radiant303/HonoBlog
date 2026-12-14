<script setup lang="ts">
import { ref } from "vue";

const props = withDefaults(defineProps<{ path: string; pill?: boolean }>(), { pill: true });
const light = ref<HTMLElement | null>(null);
const items = [
  { name: "首页", url: "/", icon: "icon-pantone" },
  { name: "归档", url: "/archives", icon: "icon-archive" },
  { name: "项目", url: "/projects", icon: "icon-flask" },
  { name: "关于", url: "/about", icon: "icon-ghost" },
  { name: "友链", url: "/friends", icon: "icon-hearts" },
];
function normalize(path: string) {
  const value = path.split(/[?#]/)[0] ?? "/";
  return value.length > 1 ? value.replace(/\/+$/, "") : value;
}
function active(url: string) {
  return normalize(props.path) === url;
}
function illuminate(event: MouseEvent) {
  const nav = event.currentTarget as HTMLElement;
  const rect = nav.getBoundingClientRect();
  const radius = Math.hypot(rect.width, rect.height) / 2.5;
  if (light.value) light.value.style.background = `radial-gradient(${radius}px circle at ${event.clientX - rect.left}px ${event.clientY - rect.top}px, rgb(var(--color-accent) / .12) 0%, transparent 65%)`;
}
</script>

<template>
  <nav class="main-nav" :class="{ pill: props.pill }" aria-label="主导航" @mousemove="illuminate">
    <div ref="light" class="nav-light" aria-hidden="true"></div>
    <div class="nav-items">
      <a v-for="item in items" :key="item.url" class="nav-link" :class="{ active: active(item.url) }"
        :href="item.url" :aria-current="active(item.url) ? 'page' : undefined">
        <div><i v-if="active(item.url)" class="iconfont" :class="item.icon" aria-hidden="true"></i><span>{{ item.name }}</span></div>
      </a>
    </div>
  </nav>
</template>
