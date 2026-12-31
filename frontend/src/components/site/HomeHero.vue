<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed } from "vue";
import { heroDefaults, type HomeQuote } from "../../common/site";
import type { SiteSettings } from "../../common/types";

const t = useMessages();

const props = defineProps<{ settings: SiteSettings; quote?: HomeQuote | null }>();
const socials = computed(() => props.settings.social.map((item) => ({
  ...item,
  icon: item.icon ?? `icon-${item.name.toLowerCase() === "email" ? "mail" : item.name.toLowerCase()}`,
  color: item.color ?? ({ github: "rgb(24, 23, 23)", x: "rgb(36, 46, 54)", twitter: "rgb(36, 46, 54)", email: "rgb(212, 70, 56)" }[item.name.toLowerCase()] ?? "rgb(var(--color-accent))"),
})));
</script>

<template>
  <section class="hero" aria-labelledby="hero-title">
    <div class="hero-inner">
      <div class="hero-copy">
        <h1 id="hero-title">Hi there, I'm <span class="highlight"><span class="highlight-bg" aria-hidden="true"></span>{{ settings.heroName || heroDefaults.name }}</span>👋<template v-if="settings.heroBio"><br>{{ settings.heroBio }}</template></h1>
        <div class="hero-description">{{ settings.heroDescription || heroDefaults.description }}</div>
        <ul v-if="socials.length" class="social-list">
          <li v-for="social in socials" :key="social.url"><a class="social-link" :href="social.url" :title="social.name" target="_blank" rel="noopener noreferrer"><span class="social-bg" :style="{ background: social.color }"></span><i class="iconfont" :class="social.icon" aria-hidden="true"></i><span class="sr-only">{{ social.name }}</span></a></li>
        </ul>
      </div>
      <div class="hero-avatar"><div><img v-if="settings.avatar" :src="settings.avatar" :alt="t.avatar(settings.author)" loading="lazy"><span v-else class="avatar-fallback" aria-hidden="true">{{ settings.author.slice(0, 1) }}</span></div></div>
      <div class="hero-quote">
        <p>{{ settings.heroQuote || quote?.text || t.defaultQuote }}<span v-if="quote?.source">——{{ quote.source }}</span></p>
        <a class="hero-down" href="#latest-posts" :aria-label="t.readLatest"><i class="iconfont icon-down" aria-hidden="true"></i></a>
      </div>
    </div>
  </section>
</template>
