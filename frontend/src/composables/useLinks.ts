import { adminMessages as t } from "../common/i18n/admin";
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { management } from '../api/management';
import type { LinkDraft, LinkKind, LinkRecord } from '../common/management';
import { UI, toastError } from '../common/ui';

function formatLinkSuccessMessage(label: string, record: LinkRecord | undefined, shouldRemove: boolean, currentId: number): string {
  if (shouldRemove) return t.value.linkDeleted(label);
  if (record) return t.value.linkVisibility(label, record.visible);
  return t.value.linkSaved(label, currentId !== 0);
}

export function useLinks(kind: LinkKind) {
  const label = kind === 'projects' ? t.value.project : t.value.friend;
  const imageLabel = kind === 'projects' ? t.value.cover : t.value.avatar;
  const records = ref<LinkRecord[]>([]);
  const page = ref(1);
  const more = ref(false);
  const loading = ref(true);
  const error = ref('');
  const editing = ref<LinkDraft>();
  const id = ref(0);
  const removing = ref<LinkRecord>();
  const busy = ref(false);
  const preview = computed(() => {
    const image = editing.value?.image ?? '';
    const url = image.toLowerCase();
    if (url.startsWith('https://') || url.startsWith('http://')) return image;
    return image.startsWith('/') && !image.startsWith('//') ? image : '';
  });

  let requestController: AbortController | undefined;
  let requestedPage = 1;

  async function load(targetPage = requestedPage): Promise<void> {
    requestedPage = targetPage;
    requestController?.abort();
    const activeRequest = new AbortController();
    requestController = activeRequest;
    loading.value = true;
    error.value = '';

    try {
      const result = await management.list(kind, targetPage, activeRequest.signal);
      if (activeRequest.signal.aborted) return;
      if (targetPage > 1 && result.items.length === 0) {
        await load(targetPage - 1);
        return;
      }
      records.value = result.items;
      page.value = targetPage;
      more.value = result.hasMore;
    } catch (cause) {
      if (activeRequest.signal.aborted) return;
      error.value = cause instanceof Error ? cause.message : t.value.linksFailed(label);
      toastError(t.value.linksFailed(label), cause);
    } finally {
      if (activeRequest === requestController) loading.value = false;
    }
  }

  function edit(record?: LinkRecord): void {
    id.value = record?.id ?? 0;
    editing.value = {
      title: record?.title ?? '',
      image: record?.image ?? '',
      description: record?.description ?? '',
      link: record?.link ?? '',
      sortOrder: record?.sortOrder ?? 0,
      visible: record?.visible ?? true,
      version: record?.version,
    };
  }

  async function commit(record?: LinkRecord, shouldRemove = false): Promise<void> {
    if (busy.value) return;
    const draft = editing.value;
    if (!record && !draft) return;

    busy.value = true;
    error.value = '';
    try {
      if (record) await management.change(kind, record, shouldRemove);
      else if (draft) await management.saveLink(kind, id.value, draft);

      UI.toast(formatLinkSuccessMessage(label, record, shouldRemove, id.value), {
        description: record?.title ?? editing.value?.title,
      });
      editing.value = undefined;
      removing.value = undefined;
      const targetPage = !record && id.value === 0 ? 1 : page.value;
      await load(targetPage);
    } catch (cause) {
      toastError(t.value.linkError(label, shouldRemove), cause);
      removing.value = undefined;
    } finally {
      busy.value = false;
    }
  }

  onMounted(() => { void load(); });
  onBeforeUnmount(() => requestController?.abort());

  return {
    label,
    imageLabel,
    records,
    page,
    more,
    loading,
    error,
    editing,
    id,
    removing,
    busy,
    preview,
    load,
    edit,
    commit,
  };
}
