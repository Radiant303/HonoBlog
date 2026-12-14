import { onBeforeUnmount, ref } from 'vue';
export function useNotice() {
  const notice = ref('');
  let timer: ReturnType<typeof setTimeout>;
  function notify(message:string) {
    notice.value = message;
    clearTimeout(timer);
    timer = setTimeout(() => notice.value = '',3000);
  }
  onBeforeUnmount(() => clearTimeout(timer));
  return { notice, notify };
}
