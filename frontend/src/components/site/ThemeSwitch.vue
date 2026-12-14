<script setup lang="ts">
import { computed, inject } from "vue";
import { THEME_KEY } from "../../stores/theme";
const theme = inject(THEME_KEY)!;
const options = [{ value: "light", label: "浅色主题", icon: "icon-sun" }, { value: "system", label: "跟随系统", icon: "icon-computer" }, { value: "dark", label: "深色主题", icon: "icon-moon" }] as const;
const offset = computed(() => ({ light: 4, system: 36, dark: 68 })[theme.preference.value]);
</script>

<template>
  <div class="theme-switch" role="radiogroup" aria-label="主题"><div class="theme-thumb" :style="{ transform: `translateX(${offset}px)` }" aria-hidden="true"></div><div class="theme-buttons"><button v-for="option in options" :key="option.value" type="button" role="radio" :data-theme-value="option.value" :aria-checked="theme.preference.value === option.value" :aria-label="option.label" :title="option.label" @click="theme.set(option.value)"><i class="iconfont" :class="option.icon" aria-hidden="true"></i></button></div></div>
</template>
