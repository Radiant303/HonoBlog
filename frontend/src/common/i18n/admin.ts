import { computed, ref } from "vue";
import { resolveLocale } from "./index";
import { adminZhCN } from "./admin-zh-CN";
import { adminEnUS } from "./admin-en-US";

export const adminLocale = ref(resolveLocale());
export const adminMessages = computed(() => adminLocale.value === "en-US" ? adminEnUS : adminZhCN);
