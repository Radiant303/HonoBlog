import { adminMessages as t } from "../common/i18n/admin";
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { transfer } from '../api/transfer';
import { ApiRequestError } from '../common/api';
import { maxArchiveBytes, type ImportReport } from '../common/transfer';
import { UI } from '../common/ui';
import { archiveFiles } from '../utils/transfer';

export function useDataTransfer() {
  const action = ref<'export' | 'preview' | 'import'>();
  const error = ref(''), exportError = ref(''), fileName = ref('');
  const report = shallowRef<ImportReport>();
  const parts = shallowRef<File[]>([]);
  const scope = ref({ published: true, drafts: true, friends: true, projects: true, about: true });
  const selected = computed(() => Object.entries(scope.value).filter(([, enabled]) => enabled).map(([key]) => key));
  const canExport = computed(() => !action.value && selected.value.length > 0);
  watch(selected, () => { parts.value = []; exportError.value = ''; });
  const total = computed(() => report.value
    ? Object.values(report.value.added).reduce((sum, count) => sum + count, 0) : 0);
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let content = '';

  function saveFile(file: File) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    UI.toast(t.value.downloadStarted);
  }

  async function download() {
    if (!canExport.value) return;
    action.value = 'export';
    exportError.value = '';
    parts.value = [];
    try {
      const file = await transfer.download(selected.value, signal);
      if (signal.aborted) return;
      const files = archiveFiles(file);
      if (files.length === 1) saveFile(files[0]!);
      else parts.value = files;
    } catch (cause) {
      if (!signal.aborted) exportError.value = (cause as Error).message;
    } finally { action.value = undefined; }
  }

  function clear() {
    content = '';
    report.value = undefined;
    error.value = fileName.value = '';
  }

  async function preview(file: File) {
    if (action.value) return;
    clear();
    fileName.value = file.name;
    action.value = 'preview';
    try {
      if (file.size > maxArchiveBytes) throw new Error(t.value.largeFile);
      const text = await file.text();
      if (signal.aborted) return;
      if (JSON.parse(text)?.format !== 'honoblog-content') throw new Error(t.value.invalidExport);
      const result = await transfer.preview(text, signal);
      if (signal.aborted) return;
      report.value = result;
      if (total.value) content = text;
    } catch (cause) {
      if (!signal.aborted) error.value = cause instanceof SyntaxError ? t.value.invalidJson : (cause as Error).message;
    } finally { action.value = undefined; }
  }

  async function apply() {
    if (action.value || !report.value || !content || !total.value) return;
    action.value = 'import';
    error.value = '';
    try {
      const result = await transfer.apply(content, report.value.previewId, signal);
      if (signal.aborted) return;
      report.value = result;
      UI.toast(t.value.imported(total.value, result.skipped.length));
      clear();
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.code === 'IMPORT_CHANGED') {
        report.value = undefined;
        content = '';
      }
      if (!signal.aborted) error.value = (cause as Error).message;
    } finally { action.value = undefined; }
  }

  onBeforeUnmount(() => lifetime.abort());
  return { action, error, exportError, fileName, report, total, scope, canExport,
    parts, download, saveFile, preview, apply, clear };
}
