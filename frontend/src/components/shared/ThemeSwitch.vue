<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed } from "vue";
import type { ThemePreference } from "../../common/site";

const t = useMessages();

const props = defineProps<{ preference: ThemePreference; label?: string }>();
const emit = defineEmits<{ change: [value: ThemePreference] }>();
const options = computed(() => [
  { value: "light", label: t.value.light, icon: "icon-sun" },
  { value: "system", label: t.value.system, icon: "icon-computer" },
  { value: "dark", label: t.value.dark, icon: "icon-moon" },
] as const);
const offset = computed(() => ({ light: 4, system: 36, dark: 68 })[props.preference]);
</script>

<template>
  <div class="theme-switch" role="radiogroup" :aria-label="label ?? t.theme">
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
