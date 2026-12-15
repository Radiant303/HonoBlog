<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
const props=defineProps<{label:string; placeholder:string; faceted?:boolean; options:Record<string,string>}>();
const model=defineModel<string>({required:true});
const trigger=ref<HTMLButtonElement>(),input=ref<HTMLInputElement>();
const open=ref(false),query=ref(''),focus=ref(0);
const alignRight = ref(false);
const filtered=computed(()=>Object.entries(props.faceted ? props.options : {'':props.placeholder,...props.options}).filter(([,v])=>v.toLowerCase().includes(query.value.trim().toLowerCase())));
async function toggle() {
  open.value=!open.value;
  if (open.value) {
    query.value='';
    alignRight.value = trigger.value!.getBoundingClientRect().left + 296 > window.innerWidth;
    focus.value=props.faceted ? 0 : Math.max(0,filtered.value.findIndex(([id])=>id===model.value));
    await nextTick();
    input.value?.focus();
  }
}
function close(){open.value=false;trigger.value?.focus();}
function select(key:string) {
  if (props.faceted) {
    model.value = model.value === key ? '' : key;
    input.value?.focus();
  } else {
    model.value=key;
    close();
  }
}
function keydown(e:KeyboardEvent){
  if(e.isComposing) return;
  if(e.key==='Enter') {e.preventDefault();const item=filtered.value[focus.value];if(item)select(item[0]);}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();focus.value=Math.max(0,Math.min(filtered.value.length-1,focus.value+(e.key==='ArrowDown'?1:-1)));
    void nextTick(()=>trigger.value?.parentElement?.querySelector('.is-active')?.scrollIntoView({block:'nearest'}));
  }
}
</script>
<template>
  <div class="admin-select" @keydown.esc.stop="close" @focusout="e=>{if(!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node))open=false}">
    <button ref="trigger" class="admin-select-trigger" :class="{'filter-faceted':faceted}" type="button"
      :aria-label="label" aria-haspopup="listbox" :aria-expanded="open" @click="toggle">
      <template v-if="faceted">
        <svg class="select-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/><path d="M8 12h8m-4-4v8"/>
        </svg>
        状态
        <template v-if="model"><span class="filter-separator show"/><span class="filter-selected-badge show">{{options[model]}}</span></template>
      </template>
      <template v-else>
        <span class="select-current">{{options[model] || placeholder}}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m7 9 5-5 5 5m-10 6 5 5 5-5"/></svg>
      </template>
    </button>
    <div v-if="open" class="popover-menu faceted-menu open" :class="{'align-right':alignRight}">
      <div class="faceted-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input ref="input" v-model="query" :placeholder="'搜索'+label" :aria-label="'搜索'+label" @input="focus=0" @keydown="keydown">
      </div>
      <div class="faceted-list" role="listbox" :aria-label="label">
        <div class="faceted-group">
          <button v-for="([key,text],index) in filtered" :key="key" type="button" role="option" :aria-selected="model===key"
            class="faceted-option" :class="{'is-active':index===focus}" @mousemove="focus=index" @mousedown.prevent @click="select(key)">
            <span class="filter-radio"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg></span>
            <span class="select-current">{{text}}</span>
          </button>
          <span v-if="!filtered.length" class="faceted-empty show">无匹配{{faceted?'状态':'分类'}}</span>
        </div>
      </div>
      <template v-if="faceted && model">
        <div class="faceted-separator show"/>
        <div class="faceted-clear-group show"><button type="button" class="faceted-clear" @click="select('')">清除筛选器</button></div>
      </template>
    </div>
  </div>
</template>
<style scoped>
.faceted-menu { position: absolute; top: calc(100% + 4px); left: 0; max-width: calc(100vw - 48px); }
.faceted-menu.align-right { left: auto; right: 0; }
</style>
