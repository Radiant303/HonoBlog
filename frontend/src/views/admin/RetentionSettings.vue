<script setup lang="ts">
import { computed } from 'vue';
import AdminModal from '../../components/admin/AdminModal.vue';
import { useLogRetention } from '../../composables/useLogRetention';

const fields = { viewsDays:'访问日志', auditDays:'操作审计', chatDays:'AI 问答日志' };
const { draft, error, saving, confirming, load, save } = useLogRetention();
const canSave = computed(() => !!draft.value && !saving.value);
defineExpose({ canSave, saving });
</script>
<template>
  <section class="settings-section">
    <h2>日志保留期限</h2>
    <p v-if="error" role="alert" class="admin-error">{{error}} <button v-if="!draft" class="btn" @click="load">重试</button></p>
    <form v-if="draft || !error" id="log-retention-form" :aria-busy="!draft" @submit.prevent="canSave && (confirming=true)">
      <span v-if="!draft" class="sr-only" role="status">正在读取保留期限…</span>
      <label v-for="(name,key) in fields" :key="key" class="form-group">
        <span class="form-label">{{name}}（天）</span>
        <span v-if="!draft" class="skeleton-block control" aria-hidden="true" />
        <input v-else v-model.number="draft[key]" class="form-control" type="number" required min="0" max="3650" step="1" title="0 为永久保留，最长 3650 天" :disabled="saving">
      </label>
    </form>
    <AdminModal v-if="confirming && draft" title="确认日志保留期限" :busy="saving" alert @close="confirming=false">
      <p>系统每天清理一次。超过保留期限的日志将永久删除，不再计入统计。填 0 可永久保留。</p>
      <p v-for="(name,key) in fields" :key="key">{{name}}　{{draft[key] ? draft[key]+' 天' : '永久保留'}}</p>
      <template #footer>
        <button class="btn" autofocus :disabled="saving" @click="confirming=false">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="save">确认保存</button>
      </template>
    </AdminModal>
  </section>
</template>
<style scoped>
p { font-size:14px; color:rgb(var(--color-text-secondary)); margin-bottom:14px; }
form { max-width:460px; display:grid; gap:16px; margin-top:16px; }
.form-group { margin:0; }
</style>
