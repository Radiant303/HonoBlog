<script setup lang="ts" generic="T extends string">
import { adminMessages as t } from "../../common/i18n/admin";
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import TableActionIcon from './TableActionIcon.vue';
import { usePopup } from './usePopup';

const props = defineProps<{
  id: string;
  label: string;
  options: Record<T, string>;
  disabled?: boolean;
  placeholder?: string;
  searchLabel?: string;
  faceted?: boolean;
  create?: boolean;
  compact?: boolean;
  contextKeys?: ReadonlySet<T>;
}>();
const value = defineModel<T>({ required: true });
const emit = defineEmits<{ change: []; remove: [key: T] }>();
const menu = ref<HTMLElement>();
const target = shallowRef<{ key: T; left: number; top: number }>();
const { trigger, popup, open, above, position, show: place, close } = usePopup(menu);
const search = ref<HTMLInputElement>(), query = ref(''), active = ref(-1);
const keys = computed(() => {
  const term = query.value.trim().toLowerCase();
  const matches = (Object.keys(props.options) as T[]).filter(key => props.options[key].toLowerCase().includes(term));
  if (props.create && term && !matches.some(key => key.toLowerCase() === term)) {
    matches.push(query.value.trim() as T);
  }
  if (props.create && !term && value.value) matches.push('' as T);
  return matches;
});
function optionText(key: T) {
  if (Object.hasOwn(props.options, key)) return props.options[key];
  return key ? t.value.newCategory(key) : t.value.clearCategory;
}
const listId = computed(() => props.id + '-options');
const activeId = computed(() => open.value && active.value >= 0 ? listId.value + '-' + active.value : undefined);
const current = computed(() => Object.hasOwn(props.options, value.value) ? props.options[value.value] : value.value);

function reveal(index: number) {
  active.value = Math.min(keys.value.length - 1, Math.max(0, index));
  void nextTick(() => {
    if (activeId.value) document.getElementById(activeId.value)?.scrollIntoView?.({ block: 'nearest' });
  });
}
async function show() {
  if (open.value || !trigger.value || trigger.value.matches(':disabled')) return;
  query.value = '';
  const width = props.faceted ? 288 : Math.max(props.compact ? 90 : 144, trigger.value.getBoundingClientRect().width);
  const desired = 10 + (props.searchLabel ? 40 : 0) + (props.faceted ? 50 : 0) + Math.max(keys.value.length, 1) * 32;
  place(width, Math.min(320, desired));
  await nextTick();
  search.value?.focus({ preventScroll: true });
  reveal(keys.value.indexOf(value.value));
}
function choose(key: T) {
  if (props.faceted) {
    value.value = (key === value.value ? '' : key) as T;
    search.value?.focus({ preventScroll: true });
    return;
  }
  if (key !== value.value) {
    value.value = key;
    emit('change');
  }
  close(true);
}
async function showMenu(event: MouseEvent | KeyboardEvent, index: number) {
  const key = keys.value[index];
  if (key === undefined || !props.contextKeys?.has(key)) return;
  event.preventDefault();
  active.value = index;
  const rect = document.getElementById(listId.value + '-' + index)?.getBoundingClientRect();
  const pointer = event instanceof MouseEvent && (event.clientX || event.clientY);
  const left = pointer ? event.clientX : (rect?.left ?? 0) + 20;
  const top = pointer ? event.clientY : (rect?.bottom ?? 0);
  target.value = { key, left, top };
  await nextTick();
  if (!menu.value || target.value?.key !== key) return;
  target.value = {
    key,
    left: Math.max(8, Math.min(left, window.innerWidth - menu.value.offsetWidth - 8)),
    top: Math.max(8, Math.min(top, window.innerHeight - menu.value.offsetHeight - 8)),
  };
  menu.value.querySelector('button')?.focus({ preventScroll: true });
}
function dismissMenu() {
  if (!target.value) return;
  target.value = undefined;
  (search.value ?? trigger.value)?.focus({ preventScroll: true });
}
function menuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    dismissMenu();
  } else if (event.key === 'Tab') close(true);
  else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const items = menu.value!.querySelectorAll('button');
    const first = event.key === 'Home' || (event.key !== 'End' && document.activeElement !== items[0]);
    items[first ? 0 : 1]?.focus({ preventScroll: true });
  }
}
function remove(key: T) {
  if (!props.contextKeys?.has(key)) return;
  close(true);
  emit('remove', key);
}
function keydown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (open.value && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
    void showMenu(event, active.value);
    return;
  }
  if (event.key === 'Tab') { if (open.value) close(true); return; }
  if (event.key === 'Escape' && open.value) {
    event.preventDefault();
    event.stopPropagation();
    close(true);
    return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!open.value) void show();
    else reveal(active.value + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (open.value && (event.key === 'Enter' || (event.key === ' ' && !props.searchLabel))) {
    event.preventDefault();
    const key = keys.value[active.value];
    if (key !== undefined) choose(key);
  } else if (open.value && !props.searchLabel && (event.key === 'Home' || event.key === 'End')) {
    event.preventDefault();
    reveal(event.key === 'Home' ? 0 : keys.value.length - 1);
  }
}
watch(() => props.disabled, disabled => { if (disabled) close(); });
watch(open, visible => { if (!visible) target.value = undefined; });
watch(query, () => reveal(0));
</script>

<template>
  <div class="admin-select field-select">
    <button ref="trigger" :id="id" type="button" class="admin-select-trigger" :class="{ 'filter-faceted': faceted }" role="combobox" aria-haspopup="listbox"
      :aria-expanded="open" :aria-label="label" :aria-controls="open ? listId : undefined" :aria-activedescendant="activeId"
      :disabled="disabled" :title="current" @click="open ? close() : show()" @keydown="keydown">
      <template v-if="faceted">
        <svg class="select-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 12h8m-4-4v8"/></svg>
        {{ t.status }}
        <template v-if="value"><span class="filter-separator show"/><span class="filter-selected-badge show">{{ current }}</span></template>
      </template>
      <template v-else>
        <span class="select-current">{{ current || placeholder }}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 9 5-5 5 5m-10 6 5 5 5-5"/></svg>
      </template>
    </button>
    <Teleport to="body">
      <Transition name="pick">
        <div v-if="open" ref="popup" class="popover-menu admin-select-menu settings-options" :class="{ above, 'faceted-menu': faceted }" :style="position" @keydown="keydown" @pointerdown="dismissMenu">
          <div v-if="searchLabel" class="faceted-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
            <input ref="search" v-model="query" role="combobox" aria-expanded="true" :aria-controls="listId" :aria-activedescendant="activeId"
              :aria-label="searchLabel" :placeholder="searchLabel+'…'" :maxlength="create ? 20 : undefined">
          </div>
          <div :id="listId" role="listbox" :aria-label="label" class="option-list" :class="{ 'faceted-group':faceted }" @scroll="dismissMenu">
            <button v-for="(key,index) in keys" :key="key" :id="listId+'-'+index" type="button" tabindex="-1" role="option"
              :aria-selected="key===value" :class="faceted ? { 'faceted-option':true, 'is-active':index===active } : { 'select-option':true, highlighted:index===active }" :title="optionText(key)"
              :aria-haspopup="contextKeys?.has(key) ? 'menu' : undefined"
              @mousedown.prevent @mousemove="!target && (active=index)" @click="choose(key)" @contextmenu="showMenu($event,index)">
              <span v-if="faceted" class="filter-radio"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg></span>
              <span class="select-current">{{ optionText(key) }}</span>
              <svg v-if="!faceted" class="select-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m4 12 5 5L20 6"/></svg>
            </button>
            <div v-if="!keys.length" class="model-empty" role="status">{{ create ? t.emptyCategories : t.noOptions }}</div>
          </div>
          <template v-if="faceted && value">
            <div class="faceted-separator show"/>
            <div class="faceted-clear-group show"><button type="button" class="faceted-clear" @mousedown.prevent @click="choose(value)">{{ t.clearFilters }}</button></div>
          </template>
        </div>
      </Transition>
      <div v-if="open && target" ref="menu" class="popover-menu open option-actions" role="menu" :aria-label="optionText(target.key)"
        :style="{ left: target.left + 'px', top: target.top + 'px' }" @keydown.stop="menuKeydown" @contextmenu.prevent>
        <button type="button" role="menuitem" tabindex="-1" @click="choose(target.key)"><TableActionIcon name="approved" />{{ t.select }}</button>
        <button type="button" role="menuitem" tabindex="-1" class="danger" @click="remove(target.key)"><TableActionIcon name="delete" />{{ t.delete }}</button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.field-select { min-width: 0; }
.field-select .admin-select-trigger { width: 100%; }
.admin-select-trigger:disabled { cursor: not-allowed; color: rgb(var(--color-text-secondary)); }
.settings-options {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 4px;
  border: 0;
  border-radius: var(--admin-radius);
  overflow: hidden;
  transform-origin: top;
}
.settings-options.above { transform-origin: bottom; }
.faceted-search + .option-list:not(.faceted-group) { margin-top: 4px; }
.option-list { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.settings-options .select-option { height: 32px; padding: 4px 32px 4px 8px; border-radius: var(--admin-radius-md); font-size: 14px; }
.select-option.highlighted { background: rgb(var(--color-muted)); }
.option-actions { z-index: 901; min-width: 124px; border-radius: 10px; }
.option-actions button { min-height: 32px; gap: 9px; padding-inline: 10px; border-radius: 6px; }
.option-actions button:is(:hover,:focus-visible) { outline: none; background: rgb(var(--color-muted)); }
.option-actions .danger { color: rgb(var(--color-danger)); }
.option-actions .danger:is(:hover,:focus-visible) { background: rgb(var(--color-danger) / .1); }
.pick-enter-active, .pick-leave-active { transition: opacity .1s, transform .1s; }
.pick-leave-active { pointer-events: none; }
.pick-enter-from, .pick-leave-to { opacity: 0; transform: translateY(-8px) scale(.95); }
.above.pick-enter-from, .above.pick-leave-to { transform: translateY(8px) scale(.95); }
@media (prefers-reduced-motion: reduce) {
  .pick-enter-active, .pick-leave-active { transition: none; }
}
</style>
