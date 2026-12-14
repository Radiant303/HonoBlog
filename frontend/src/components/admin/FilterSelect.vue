<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
const props=defineProps<{label:string; placeholder:string; options:Record<string,string>}>();
const model=defineModel<string>({required:true});
const trigger=ref<HTMLButtonElement>(),input=ref<HTMLInputElement>();
const open=ref(false),query=ref(''),focus=ref(0);
const filtered=computed(()=>Object.entries({'':props.placeholder,...props.options}).filter(([,v])=>v.toLowerCase().includes(query.value.trim().toLowerCase())));
async function toggle() {
  open.value=!open.value;
  if(open.value){query.value='';focus.value=Math.max(0,filtered.value.findIndex(([id])=>id===model.value));await nextTick();input.value?.focus();}
}
function close(){open.value=false;trigger.value?.focus();}
function select(key:string){model.value=key;close();}
function keydown(e:KeyboardEvent){
  if(e.isComposing) return;
  if(e.key==='Enter') {e.preventDefault();const item=filtered.value[focus.value];if(item)select(item[0]);}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();focus.value=Math.max(0,Math.min(filtered.value.length-1,focus.value+(e.key==='ArrowDown'?1:-1)));
    void nextTick(()=>input.value?.parentElement?.querySelector('.focused')?.scrollIntoView({block:'nearest'}));
  }
}
</script>
<template>
  <div class="filter-choice" @keydown.esc.stop="close" @focusout="e=>{if(!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node))open=false}">
    <button ref="trigger" class="btn" type="button" :aria-label="label" aria-haspopup="listbox" :aria-expanded="open" @click="toggle"><span>{{options[model] || placeholder}}</span>⌄</button>
    <div v-if="open" class="choices">
      <input ref="input" v-model="query" class="form-control" :placeholder="'搜索'+label" :aria-label="'搜索'+label" @input="focus=0" @keydown="keydown">
      <div role="listbox" :aria-label="label">
        <button v-for="([key,text],index) in filtered" :key="key" type="button" role="option" :aria-selected="model===key" :class="{focused:index===focus}" @mousedown.prevent @click="select(key)">{{text}}</button>
        <span v-if="!filtered.length">没有可选项</span>
      </div>
    </div>
  </div>
</template>
<style scoped>
.filter-choice{position:relative;min-width:0}.filter-choice>.btn{width:100%;justify-content:space-between}.filter-choice span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.choices{position:absolute;z-index:20;left:0;right:0;top:calc(100% + 4px);border:1px solid var(--color-border-default);border-radius:14px;background:rgb(var(--color-bg-popover));padding:6px;box-shadow:0 4px 16px #0002;font-size:13px}.choices div{display:grid;max-height:176px;overflow:auto}.choices button,.choices span{text-align:left;padding:8px;border-radius:8px;overflow-wrap:anywhere}.choices button[aria-selected=true]{color:rgb(var(--color-accent))}.focused,.choices button:hover{background:rgb(var(--color-muted))}
</style>
