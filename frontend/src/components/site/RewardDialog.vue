<script setup lang="ts">
import ModalDialog from "../shared/ModalDialog.vue";
defineProps<{ reward: { alipay: string | null; wechat: string | null } }>();
const emit = defineEmits<{ close: [] }>();
</script>
<template><ModalDialog title="谢谢你的鼓励" @close="emit('close')"><div class="reward-dialog"><p>如果这篇文章对你有帮助，可以请作者喝一杯咖啡。</p><div v-if="reward.alipay || reward.wechat" class="reward-codes"><figure v-if="reward.wechat"><img :src="reward.wechat" alt="微信赞赏码" loading="lazy" /><figcaption>微信赞赏</figcaption></figure><figure v-if="reward.alipay"><img :src="reward.alipay" alt="支付宝赞赏码" loading="lazy" /><figcaption>支付宝赞赏</figcaption></figure></div><p v-else class="empty-state">作者还没有配置赞赏码。</p></div></ModalDialog></template>
