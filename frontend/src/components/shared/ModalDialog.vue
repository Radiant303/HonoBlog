<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { vFocusTrap } from "./focusTrap";

const t = useMessages();
const props = defineProps<{ title: string; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();
function close() { emit("close"); }
</script>
<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click.self="close">
      <section v-focus-trap="close" class="modal-card" :class="{ 'modal-wide': props.wide }" role="dialog" aria-modal="true" :aria-label="props.title" tabindex="-1">
        <header class="modal-heading"><h2>{{ props.title }}</h2><button class="icon-button" type="button" :aria-label="t.closeDialog" @click="close">×</button></header>
        <slot />
      </section>
    </div>
  </Teleport>
</template>
