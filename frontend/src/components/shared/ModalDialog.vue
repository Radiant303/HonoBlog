<script setup lang="ts">
import { ref } from "vue";
import { useFocusTrap } from "../../composables/useFocusTrap";
const props = defineProps<{ title: string; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const open = ref(true), container = ref<HTMLElement | null>(null);
useFocusTrap(open, container, () => emit("close"));
</script>
<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click.self="emit('close')">
      <section ref="container" class="modal-card" :class="{ 'modal-wide': props.wide }" role="dialog" aria-modal="true" :aria-label="props.title" tabindex="-1">
        <header class="modal-heading"><h2>{{ props.title }}</h2><button class="icon-button" type="button" aria-label="关闭弹窗" @click="emit('close')">×</button></header>
        <slot />
      </section>
    </div>
  </Teleport>
</template>
