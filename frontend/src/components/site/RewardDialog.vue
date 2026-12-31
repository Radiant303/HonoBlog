<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import ModalDialog from "../shared/ModalDialog.vue";

const t = useMessages();
defineProps<{ reward: { alipay: string | null; wechat: string | null } }>();
const emit = defineEmits<{ close: [] }>();
</script>
<template><ModalDialog :title="t.thankYou" @close="emit('close')"><div class="reward-dialog"><p>{{ t.coffee }}</p><div v-if="reward.alipay || reward.wechat" class="reward-codes"><figure v-if="reward.wechat"><img :src="reward.wechat" :alt="t.wechatCode" loading="lazy" /><figcaption>{{ t.wechat }}</figcaption></figure><figure v-if="reward.alipay"><img :src="reward.alipay" :alt="t.alipayCode" loading="lazy" /><figcaption>{{ t.alipay }}</figcaption></figure></div><p v-else class="empty-state">{{ t.noPayments }}</p></div></ModalDialog></template>
