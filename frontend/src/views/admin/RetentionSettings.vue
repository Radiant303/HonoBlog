<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { computed } from 'vue';
import AdminModal from '../../components/admin/AdminModal.vue';
import { useLogRetention } from '../../composables/useLogRetention';

const fields = computed(() => ({ viewsDays:t.value.viewsLogs, auditDays:t.value.auditLogs, chatDays:t.value.chatLogs }));
const { draft, error, saving, confirming, load, save } = useLogRetention();
const canSave = computed(() => !!draft.value && !saving.value);
defineExpose({ canSave, saving });
</script>
<template>
  <section class="settings-section">
    <h2>{{ t.retention }}</h2>
    <p v-if="error" role="alert" class="admin-error">{{error}} <button v-if="!draft" class="btn" @click="load">{{ t.retry }}</button></p>
    <form v-if="draft || !error" id="log-retention-form" :aria-busy="!draft" @submit.prevent="canSave && (confirming=true)">
      <span v-if="!draft" class="sr-only" role="status">{{ t.loadingRetention }}</span>
      <label v-for="(name,key) in fields" :key="key" class="form-group">
        <span class="form-label">{{name}}{{ t.days }}</span>
        <span v-if="!draft" class="skeleton-block control" aria-hidden="true" />
        <input v-else v-model.number="draft[key]" class="form-control" type="number" required min="0" max="3650" step="1" :title="t.retentionHint" :disabled="saving">
      </label>
    </form>
    <AdminModal v-if="confirming && draft" :title="t.confirmRetention" :busy="saving" alert @close="confirming=false">
      <p>{{ t.retentionWarning }}</p>
      <p v-for="(name,key) in fields" :key="key">{{name}}　{{draft[key] ? t.dayCount(draft[key]) : t.forever}}</p>
      <template #footer>
        <button class="btn" autofocus :disabled="saving" @click="confirming=false">{{ t.cancel }}</button>
        <button class="btn btn-primary" :disabled="saving" @click="save">{{ t.confirmSave }}</button>
      </template>
    </AdminModal>
  </section>
</template>
<style scoped>
p { font-size:14px; color:rgb(var(--color-text-secondary)); margin-bottom:14px; }
form { max-width:460px; display:grid; gap:16px; margin-top:16px; }
.form-group { margin:0; }
</style>
