<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import AdminModal from './AdminModal.vue';
defineProps<{ title:string; text:string; busy?:boolean }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
</script>
<template>
  <AdminModal :title="title" :busy="busy" alert @close="emit('cancel')">
    <p class="confirm-text">{{ text }}</p>
    <template #footer><button class="btn" autofocus type="button" :disabled="busy" @click="emit('cancel')">{{ t.cancel }}</button><button class="btn btn-danger" type="button" :disabled="busy" @click="emit('confirm')">{{ busy ? t.deleting : t.confirmDelete }}</button></template>
  </AdminModal>
</template>
