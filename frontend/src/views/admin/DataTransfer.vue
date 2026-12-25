<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref, watch } from 'vue';
import AdminFilePicker from '../../components/admin/AdminFilePicker.vue';
import { transferLabels } from '../../common/transfer';
import ImportPreview from './ImportPreview.vue';
import { useDataTransfer } from '../../composables/useDataTransfer';

const { action, error, exportError, fileName, report, total, scope, canExport,
  parts, download, saveFile, preview, apply, clear } = useDataTransfer();
const active = ref(true);
const picker = ref<InstanceType<typeof AdminFilePicker>>();
const exporting = computed(() => action.value === 'export');
const importing = computed(() => action.value === 'import');
const showPreview = computed(() => active.value && !!report.value);
watch(showPreview, open => {
  if (!open && active.value) picker.value?.focus();
}, { flush: 'post' });
onActivated(() => { active.value = true; });
onDeactivated(() => { active.value = false; });
defineExpose({ canExport, exporting });
</script>

<template>
  <div class="settings-fields">
    <form id="data-export-form" class="settings-section" @submit.prevent="download">
      <h2>导出范围</h2>
      <label v-for="(label, key) in transferLabels" :key="key" class="switch-field">
        <strong>{{ label }}</strong>
        <span class="switch"><input v-model="scope[key]" type="checkbox" :disabled="!!action"><span class="switch-track"/></span>
      </label>
      <span v-if="exportError" class="invalid" role="alert">{{ exportError }}</span>
      <template v-if="parts.length">
        <span role="status">数据超过 32 MB，已拆分为 {{ parts.length }} 份。请依次下载并逐份导入。</span>
        <div class="downloads">
          <button v-for="(file, i) in parts" :key="file.name" type="button" class="btn" @click="saveFile(file)">
            下载第 {{ i + 1 }} 份
          </button>
        </div>
      </template>
    </form>
    <section class="settings-section">
      <h2>增量导入</h2>
      <AdminFilePicker ref="picker" accept=".json,application/json" label="选择 JSON 文件"
        :disabled="!!action" :busy-label="action === 'preview' ? '正在预览…' : undefined"
        :file-name="fileName" @select="preview" />
      <span v-if="error && !report" class="invalid" role="alert">{{ error }}</span>
    </section>
  </div>

  <ImportPreview v-if="showPreview && report" :file-name="fileName" :report="report" :total="total"
    :busy="importing" :error="error" @close="clear" @confirm="apply" />
</template>

<style scoped>
.downloads { display: flex; flex-wrap: wrap; gap: 8px; }
.invalid { color: rgb(var(--color-danger)); }
</style>
