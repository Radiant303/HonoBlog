<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { SiteSettings } from "../../common/types";

const props = defineProps<{ settings: SiteSettings }>();
const quote = ref(""), source = ref("");
const controller = typeof AbortController === "undefined" ? null : new AbortController();
const socials = computed(() => props.settings.social.map((item) => ({
  ...item,
  icon: item.icon ?? `icon-${item.name.toLowerCase() === "email" ? "mail" : item.name.toLowerCase()}`,
  color: item.color ?? ({ github: "rgb(24, 23, 23)", x: "rgb(36, 46, 54)", twitter: "rgb(36, 46, 54)", email: "rgb(212, 70, 56)" }[item.name.toLowerCase()] ?? "rgb(var(--color-accent))"),
})));
onMounted(async () => {
  if (!props.settings.hitokoto || props.settings.heroQuote) return;
  const timer = setTimeout(() => controller?.abort(), 3000);
  try {
    const response = await fetch("https://v1.hitokoto.cn/?c=d&c=i&c=k", { signal: controller?.signal });
    if (!response.ok) return;
    const data = await response.json() as { hitokoto?: string; from?: string };
    if (data.hitokoto) { quote.value = data.hitokoto; source.value = data.from ?? ""; }
  } catch { /* 外部一言不可用时保留本地可读文案。 */ }
  finally { clearTimeout(timer); }
});
onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <section class="hero" aria-labelledby="hero-title">
    <div class="hero-inner">
      <div class="hero-copy">
        <h1 id="hero-title">Hi there, I'm <span class="highlight"><span class="highlight-bg" aria-hidden="true"></span>{{ settings.heroName || 'Hanbing' }}</span>👋<template v-if="settings.heroBio"><br>{{ settings.heroBio }}</template></h1>
        <div class="hero-description">{{ settings.heroDescription || "Clean, Cute, Fast." }}</div>
        <ul v-if="socials.length" class="social-list">
          <li v-for="social in socials" :key="social.url"><a class="social-link" :href="social.url" :title="social.name" target="_blank" rel="noopener noreferrer"><span class="social-bg" :style="{ background: social.color }"></span><i class="iconfont" :class="social.icon" aria-hidden="true"></i><span class="sr-only">{{ social.name }}</span></a></li>
        </ul>
      </div>
      <div class="hero-avatar"><div><img v-if="settings.avatar" :src="settings.avatar" :alt="`${settings.author}的头像`" loading="lazy"><span v-else class="avatar-fallback" aria-hidden="true">{{ settings.author.slice(0, 1) }}</span></div></div>
      <div class="hero-quote">
        <p>{{ settings.heroQuote || quote || "当第一颗卫星飞向大气层外，我们便以为自己终有一日会征服宇宙。" }}<span v-if="source">——{{ source }}</span></p>
        <a class="hero-down" href="#latest-posts" aria-label="阅读最新文章"><i class="iconfont icon-down" aria-hidden="true"></i></a>
      </div>
    </div>
  </section>
</template>
