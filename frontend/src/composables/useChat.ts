import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";
import { streamChat } from "../api/chat";
import { ChatFailure, type ChatInput, type ChatTurn } from "../common/chat";

function messagesFor(turns: ChatTurn[], question: string) {
  const messages: ChatInput["messages"] = [];
  for (const turn of turns.filter(item => item.status).slice(-4)) {
    messages.push({ role: "user", content: turn.question },
      { role: "assistant", content: Array.from(turn.text.trim()).slice(0, 4000).join("") });
  }
  messages.push({ role: "user", content: question });
  return messages;
}

export function useChat(pageSlug: () => string | undefined) {
  const turns = ref<ChatTurn[]>([]);
  const active = shallowRef<{ controller: AbortController; turn: ChatTurn; timer: ReturnType<typeof setTimeout> }>();
  const busy = computed(() => !!active.value);
  let sequence = 0;

  function fail(turn: ChatTurn, failure: ChatFailure) {
    turn.text = "";
    turn.sources = undefined;
    turn.failure = failure;
  }
  function cancel(reason?: ChatFailure) {
    const job = active.value;
    if (!job) return;
    active.value = undefined;
    clearTimeout(job.timer);
    if (reason) fail(job.turn, reason);
    job.controller.abort();
  }
  function stop() { cancel(new ChatFailure("CANCELLED", "已停止生成。", true)); }
  function reset() { cancel(); turns.value = []; }

  async function send(value: string) {
    const question = value.trim();
    if (!question || active.value || Array.from(question).length > 2000) return;
    const input: ChatInput = { messages: messagesFor(turns.value, question), pageSlug: pageSlug() };
    const last = turns.value.at(-1);
    if (last?.failure && last.question === question) turns.value.pop();
    const turn = reactive<ChatTurn>({ id: ++sequence, question, tools: [], text: "" });
    turns.value.push(turn);
    const controller = new AbortController();
    const timer = setTimeout(() => cancel(new ChatFailure("TIMEOUT", "等待回复超时，请重试。", true)), 90_000);
    active.value = { controller, turn, timer };
    try {
      for await (const event of streamChat(input, controller.signal)) {
        if (active.value?.controller !== controller) return;
        switch (event.type) {
          case "tool": turn.tools.push(event); break;
          case "sources": turn.sources = event.items; break;
          case "text": turn.text += event.text; break;
          case "done": turn.status = event.status; return;
        }
      }
    } catch (error) {
      if (active.value?.controller !== controller) return;
      fail(turn, error instanceof ChatFailure ? error : new ChatFailure("NETWORK_ERROR", "无法连接问答服务，请检查网络。", true));
    } finally {
      clearTimeout(timer);
      if (active.value?.controller === controller) active.value = undefined;
    }
  }

  onMounted(() => window.addEventListener("pagehide", reset));
  onBeforeUnmount(() => { window.removeEventListener("pagehide", reset); reset(); });
  return { turns, busy, send, stop, reset };
}
