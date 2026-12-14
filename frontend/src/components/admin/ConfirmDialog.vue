<script setup lang="ts">
import AdminModal from './AdminModal.vue';
defineProps<{ title:string; text:string; busy?:boolean }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
</script>
<template>
  <AdminModal :title="title" :busy="busy" alert @close="emit('cancel')">
    <p class="confirm-text">{{ text }}</p>
    <template #footer><button class="btn" autofocus type="button" :disabled="busy" @click="emit('cancel')">取消</button><button class="btn btn-danger" type="button" :disabled="busy" @click="emit('confirm')">{{ busy ? '正在删除…' : '确认删除' }}</button></template>
  </AdminModal>
</template>
