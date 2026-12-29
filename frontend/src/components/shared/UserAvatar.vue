<script setup lang="ts">
import { ref, watch } from 'vue';
import { defaultAvatarUrl } from '../../common/site';
const props = defineProps<{src:string|null}>();
const failed = ref(false);
watch(() => props.src, () => failed.value = false);
</script>
<template><img class="account-image" width="32" height="32" :src="!failed && src ? src : defaultAvatarUrl" alt="" loading="lazy" referrerpolicy="no-referrer" @error="failed = true"></template>
<style scoped>.account-image:not(.comment-avatar, .admin-avatar){width:32px;height:32px;flex:none;border-radius:50%;object-fit:cover}</style>
