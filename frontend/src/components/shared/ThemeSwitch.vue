<script setup lang="ts">
import { computed } from "vue";
import type { ThemePreference } from "../../common/site";

const props = withDefaults(defineProps<{ preference: ThemePreference; label?: string }>(), { label: "主题" });
const emit = defineEmits<{ change: [value: ThemePreference] }>();
const options = [
  { value: "light", label: "浅色主题", icon: "icon-sun" },
  { value: "system", label: "跟随系统", icon: "icon-computer" },
  { value: "dark", label: "深色主题", icon: "icon-moon" },
] as const;
const offset = computed(() => ({ light: 4, system: 36, dark: 68 })[props.preference]);
</script>

<template>
  <div class="theme-switch" role="radiogroup" :aria-label="label">
    <div class="theme-thumb" :style="{ transform: `translateX(${offset}px)` }" aria-hidden="true"></div>
    <div class="theme-buttons">
      <button v-for="option in options" :key="option.value" type="button" role="radio"
        :data-theme-value="option.value" :aria-checked="preference === option.value"
        :aria-label="option.label" :title="option.label" @click="emit('change', option.value)">
        <i class="iconfont" :class="option.icon" aria-hidden="true"></i>
      </button>
    </div>
  </div>
</template>
