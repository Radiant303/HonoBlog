<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { computed, ref, watch } from 'vue';
import AdminModal from '../../components/admin/AdminModal.vue';
import { transferLabels, type ImportReport, type SkippedItem } from '../../common/transfer';

const props = defineProps<{ report: ImportReport; total: number; fileName: string; busy: boolean; error: string }>();
defineEmits<{ close: []; confirm: [] }>();

const types = { posts: t.value.post, friends: t.value.friend, projects: t.value.project, about: t.value.aboutPage };
const icons = { posts: 'icon-file-list', friends: 'icon-hearts', projects: 'icon-flask', about: 'icon-ghost' };
const units = { published: t.value.unitPost, drafts: t.value.unitPost, friends: t.value.unitLink, projects: t.value.unitItem, about: t.value.unitItem };
const additions = computed(() => (Object.keys(transferLabels) as (keyof typeof transferLabels)[]).flatMap(key => {
  const count = props.report.added[key];
  return count ? [{ label: t.value[transferLabels[key]], unit: units[key], count }] : [];
}));
const addedTitle = computed(() => {
  const [only] = additions.value;
  return only && additions.value.length === 1
    ? t.value.addSingle(only.count, only.unit, only.label)
    : t.value.addCount(props.total);
});

function address(item: SkippedItem) {
  if (item.kind === 'posts') return '/posts/' + item.key;
  return item.kind === 'about' ? '/about' : item.key;
}

function comparison({ kind, existing, incoming }: NonNullable<SkippedItem['conflict']>) {
  const label = kind === 'tags' ? t.value.tags : t.value.category;
  const sameAddress = existing.slug === incoming.slug;
  const field = sameAddress ? label : t.value.address;
  const path = '/' + kind + '/';
  const before = Array.from(sameAddress ? existing.name : path + existing.slug);
  const after = Array.from(sameAddress ? incoming.name : path + incoming.slug);

  // 避开共同的前后缀，使空格、短横线等细微差别也能看清。
  const length = Math.min(before.length, after.length);
  let start = 0, end = 0;
  while (start < length && before[start] === after[start]) start++;
  while (start + end < length && before.at(-end - 1) === after.at(-end - 1)) end++;
  const parts = (text: string[], label: string) => ({
    label,
    prefix: text.slice(0, start).join(''),
    changed: text.slice(start, text.length - end).join(''),
    suffix: text.slice(text.length - end).join(''),
  });
  return {
    sharedLabel: sameAddress ? t.value.fieldAddress(label) : t.value.fieldName(label),
    sharedValue: sameAddress ? path + existing.slug : existing.name,
    values: [parts(before, t.value.existing + field), parts(after, t.value.incoming + field)],
    sameAddress,
  };
}

function revealItem(event: Event) {
  const item = event.currentTarget as HTMLDetailsElement;
  if (item.open) item.scrollIntoView?.({ block: 'nearest' });
}

function reason(item: SkippedItem) {
  return t.value.skippedReasons.get(item.reason) ?? item.reason;
}

const query = ref('');
const batchSize = 40;
const limit = ref(batchSize);
watch(query, () => { limit.value = batchSize; });
const matches = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  if (!keyword) return props.report.skipped;
  return props.report.skipped.filter(item => {
    const fields = [item.title, address(item), types[item.kind], reason(item)];
    if (item.conflict) {
      const { kind, existing, incoming } = item.conflict;
      for (const term of [existing, incoming]) fields.push(term.name, '/' + kind + '/' + term.slug);
    }
    return fields.join(' ').toLowerCase().includes(keyword);
  });
});
const visible = computed(() => matches.value.slice(0, limit.value).map(item => ({
  item, diff: item.conflict && comparison(item.conflict),
})));
</script>

<template>
  <AdminModal class="import-preview" :title="t.importPreview" :busy="busy" @close="$emit('close')">
    <div class="source">
      <i class="iconfont icon-archive" aria-hidden="true"/>
      <span class="file" :title="fileName">{{ fileName }}</span>
      <span v-if="total && report.skipped.length">{{ t.totalItems(total + report.skipped.length) }}</span>
    </div>

    <section v-if="total" :aria-label="t.added">
      <div class="heading">
        <h3>{{ addedTitle }}</h3>
        <span v-if="report.publicCount" class="public-count">
          {{ report.publicCount === total ? t.public : t.immediateCount(report.publicCount) }}
        </span>
      </div>
      <dl v-if="additions.length > 1" class="additions">
        <div v-for="item in additions" :key="item.label">
          <dt>{{ item.label }}</dt>
          <dd>{{ item.count }}</dd>
        </div>
      </dl>
    </section>

    <section v-if="report.skipped.length" :aria-label="t.skipped">
      <div class="heading">
        <h3>{{ t.skipCount(report.skipped.length, !total) }}</h3>
        <input v-if="report.skipped.length > 6" v-model="query" class="form-control" type="search"
          :aria-label="t.searchSkipped" :placeholder="t.searchAddress">
      </div>
      <div class="skipped">
        <details v-for="({ item, diff }, index) in visible" :key="index + ':' + item.kind + ':' + item.key" @toggle="revealItem">
          <summary>
            <i class="iconfont" :class="icons[item.kind]" :title="types[item.kind]" aria-hidden="true"/>
            <span class="name" :title="item.title"><span class="sr-only">{{ types[item.kind] }}</span>{{ item.title }}</span>
            <span class="reason">{{ reason(item) }}</span>
            <i class="iconfont icon-right" aria-hidden="true"/>
          </summary>
          <dl class="detail">
            <template v-if="diff">
              <div v-for="value in diff.values" :key="value.label" :class="{ paired: diff.sameAddress }">
                <dt>{{ value.label }}</dt>
                <dd>{{ value.prefix }}<mark v-if="value.changed">{{ value.changed }}</mark>{{ value.suffix }}</dd>
              </div>
              <div><dt>{{ diff.sharedLabel }}</dt><dd>{{ diff.sharedValue }}</dd></div>
            </template>
            <div><dt>{{ t.fieldAddress(types[item.kind]) }}</dt><dd>{{ address(item) }}</dd></div>
          </dl>
        </details>
        <button v-if="matches.length > limit" type="button" class="btn" @click="limit += batchSize">{{ t.more }}</button>
        <p v-if="!matches.length" class="empty" role="status">{{ t.noMatches }}</p>
      </div>
    </section>
    <p v-else-if="!total" class="empty">{{ t.noAdditions }}</p>
    <p v-if="error" class="invalid" role="alert">{{ error }}</p>
    <template v-if="total" #footer>
      <button type="button" class="btn" autofocus :disabled="busy" @click="$emit('close')">{{ t.cancel }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy" @click="$emit('confirm')">
        {{ busy ? t.importing : t.confirmImport }}
      </button>
    </template>
  </AdminModal>
</template>

<style scoped>
.import-preview {
  --inset: 22px;
  --line: color-mix(in srgb, currentColor 11%, transparent);
  --soft: color-mix(in srgb, currentColor 3%, rgb(var(--color-bg-popover)));
  width: min(564px, calc(100vw - 24px));
  font-variant-numeric: tabular-nums;
}
.import-preview :deep(.operation-dialog-panel) { display: flex; flex-direction: column; overflow: hidden; }
.import-preview :deep(.admin-modal-head) { flex: none; padding: 14px var(--inset) 8px; border: 0; }
.import-preview :deep(.admin-modal-head h2) { font-weight: 600; }
.import-preview :deep(.admin-modal-head button) { margin-right: -6px; }
.import-preview :deep(.admin-modal-body) { padding: 2px var(--inset) 4px; overflow-y: auto; scrollbar-width: thin; }
.import-preview :deep(.admin-modal-body:last-child) { padding-bottom: var(--inset); }
.import-preview :deep(.admin-modal-footer) { padding: 14px var(--inset) 18px; border: 0; background: transparent; }
.source, .heading, .additions, .additions div, summary { display: flex; align-items: center; }
.source, dt, .reason, .iconfont, .empty { color: rgb(var(--color-text-secondary)); }
.source { gap: 8px; white-space: nowrap; }
.file, .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.iconfont { flex: none; font-size: 16px; }
section { margin-top: 20px; }
h3 { font-size: inherit; font-weight: 600; margin: 0; }
.heading { justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.heading input { width: min(54%, 190px); }
.public-count { color: color-mix(in srgb, rgb(var(--color-success)) 78%, currentColor); }
dl, dd { margin: 0; }
.additions, .skipped { margin-top: 9px; border: 1px solid var(--line); border-radius: var(--admin-radius-md); }
.additions { background: var(--soft); padding: 12px 0; flex-wrap: wrap; row-gap: 10px; }
.additions div { flex: 1 1 auto; justify-content: center; gap: 8px; padding-inline: 10px; }
.additions div + div { border-left: 1px solid var(--line); }
.additions dd { font-weight: 600; }
.skipped { overflow: hidden; }
details + details { border-top: 1px solid var(--color-border-default); }
summary { position: relative; padding: 11px 14px; gap: 10px; list-style: none; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary:hover { background: var(--soft); }
summary:focus-visible { outline-offset: -2px; border-radius: 6px; }
.name { font-weight: 500; }
.reason { flex: none; }
.icon-right { font-size: inherit; }
details[open] summary { align-items: flex-start; }
details[open] .icon-right { transform: rotate(90deg); }
details[open] .name { white-space: normal; overflow-wrap: anywhere; }
.detail { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 16px; padding: 0 14px 14px 40px; }
.detail div { grid-column: 1 / -1; display: grid; grid-template-columns: 76px minmax(0, 1fr); }
.detail .paired { grid-column: auto; }
.detail dd { overflow-wrap: anywhere; }
mark { white-space: break-spaces; background: rgb(var(--color-warning) / .23); color: inherit; padding-inline: 2px; border-radius: 3px; }
.skipped .btn { display: flex; margin: 10px auto; }
.empty { padding-block: 12px; text-align: center; }
.invalid { margin-top: 16px; color: rgb(var(--color-danger)); }
@media (max-width: 540px) {
  .import-preview { --inset: 16px; }
  .import-preview :deep(.admin-modal-head) { padding-block: 10px 6px; min-height: 48px; }
  .additions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .additions div { justify-content: space-between; padding-inline: 14px; }
  .additions div:nth-child(odd) { border-left: 0; }
  summary { gap: 8px; padding-inline: 10px; }
  details[open] summary { flex-wrap: wrap; padding-right: 32px; row-gap: 4px; }
  details[open] .name { flex: 1 1 auto; max-width: calc(100% - 24px); }
  details[open] .reason { margin-left: auto; }
  details[open] .icon-right { position: absolute; right: 10px; bottom: 11px; }
  .detail { padding-inline: 34px 10px; }
  .detail .paired { grid-column: 1 / -1; }
  .detail div { grid-template-columns: 68px minmax(0, 1fr); }
}
</style>
