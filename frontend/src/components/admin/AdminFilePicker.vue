<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { ref, useId } from 'vue';

defineProps<{ accept: string; label?: string; hint?: string; fileName?: string; disabled?: boolean; busyLabel?: string }>();
const emit = defineEmits<{ select: [file: File] }>();
const chooser = ref<HTMLInputElement>();
const trigger = ref<HTMLButtonElement>();
const description = useId();
defineExpose({ focus: () => trigger.value?.focus() });

function select() {
  const input = chooser.value;
  const file = input?.files?.[0];
  if (!input || !file) return;
  input.value = '';
  emit('select', file);
}
</script>

<template>
  <div class="file-picker">
    <input ref="chooser" type="file" hidden :accept="accept" :disabled="disabled" @change="select">
    <button ref="trigger" type="button" class="btn" :aria-describedby="fileName || hint ? description : undefined" :disabled="disabled" @click="chooser?.click()">
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 16V3m-5 5 5-5 5 5M3 15v3a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-3"/>
      </svg>
      {{ busyLabel || (fileName ? t.changeFile : label || t.chooseFile) }}
    </button>
    <span v-if="fileName || hint" :id="description" :title="fileName || undefined">{{ fileName || hint }}</span>
  </div>
</template>

<style scoped>
.file-picker { display: flex; gap: 8px 12px; align-items: center; flex-wrap: wrap; min-width: 0; }
.btn { flex: none; height: 32px; min-height: 32px; gap: 6px; padding-inline: 12px; }
svg { width: 16px; height: 16px; }
span {
  min-width: 0;
  flex: 1 1 150px;
  font-size: 13px;
  color: rgb(var(--color-text-secondary));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
