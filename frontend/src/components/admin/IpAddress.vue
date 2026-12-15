<script setup lang="ts">
defineProps<{ ip: string | null }>();
</script>

<template>
  <td class="ip-address text-secondary" :title="ip || '未记录'">
    <span v-if="ip" :class="{ extended: ip.length > 39 }"><template v-for="(part, i) in ip.split(':')" :key="i"><template v-if="i">:<wbr></template>{{ part }}</template></span>
    <span v-else>—</span>
  </td>
</template>
