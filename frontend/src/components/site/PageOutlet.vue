<script setup lang="ts">
import { inject, provide } from "vue";
import { SITE_STATE_KEY, type PageData } from "../../common/types";

const props = defineProps<{ path: string; page: PageData }>();
const parent = inject(SITE_STATE_KEY)!;

// 每次导航都有独立页面键；旧页淡出期间继续读取自己的内容快照。
provide(SITE_STATE_KEY, { ...parent, path: props.path, page: props.page });
</script>

<template><slot /></template>
