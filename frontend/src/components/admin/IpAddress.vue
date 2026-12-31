<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
defineProps<{ ip: string | null }>();
</script>

<template>
  <td class="ip-address text-secondary" :data-label="t.ip" :title="ip || t.unknown">
    <span v-if="ip" :class="{ extended: ip.length > 39 }"><template v-for="(part, i) in ip.split(':')" :key="i"><template v-if="i">:<wbr></template>{{ part }}</template></span>
    <span v-else>—</span>
  </td>
</template>
