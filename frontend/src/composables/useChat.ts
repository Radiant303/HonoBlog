import { browserMessages } from "../common/i18n";
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";
import { streamChat } from "../api/chat";
import { ChatFailure, type ChatInput, type ChatTurn } from "../common/chat";

const historyPairs = 4;

function messagesFor(history: ChatTurn[], question: string): ChatInput["messages"] {
  const messages: ChatInput["messages"] = [];
  for (const turn of history) {
    messages.push(
      { role: "user", content: turn.question },
      { role: "assistant", content: Array.from(turn.text.trim()).slice(0, 4000).join("") },
    );
  }
  messages.push({ role: "user", content: question });
  return messages;
}

function appendThinking(turn: ChatTurn, kind: "process" | "summary", text: string): void {
  if (!turn.thinking) {
    if (!text.trim()) return;
    turn.thinking = { kind, text: "" };
  } else if (turn.thinking.kind !== "mixed" && turn.thinking.kind !== kind) {
    if (!text.trim()) return;
    turn.thinking.kind = "mixed";
  }
  turn.thinking.text += text;
}

export function useChat(pageSlug: () => string | undefined) {
  const turns = ref<ChatTurn[]>([]);
  const active = shallowRef<{
    controller: AbortController;
    turn: ChatTurn;
    timer: ReturnType<typeof setTimeout>;
  }>();
  const busy = computed(() => active.value !== undefined);
  const history: ChatTurn[] = [];
  const encoder = new TextEncoder();
  let earlierBytes = 0;
  let sequence = 0;

  function remember(turn: ChatTurn): void {
    history.push(turn);
    if (history.length <= historyPairs) return;
    const oldest = history.shift();
    if (!oldest) return;
    earlierBytes += encoder.encode(oldest.question).length + encoder.encode(oldest.text).length;
  }

  function fail(turn: ChatTurn, failure: ChatFailure): void {
    turn.thinking = undefined;
    turn.text = "";
    turn.failure = failure;
  }

  function cancel(reason?: ChatFailure): void {
    const job = active.value;
    if (!job) return;
    active.value = undefined;
    clearTimeout(job.timer);
    if (reason) fail(job.turn, reason);
    job.controller.abort();
  }

  function stop(): void {
    cancel(new ChatFailure("CANCELLED", browserMessages().stopped, true));
  }

  function reset(): void {
    cancel();
    turns.value = [];
    history.length = 0;
    earlierBytes = 0;
  }

  async function send(value: string): Promise<void> {
    const question = value.trim();
    if (question === "" || active.value !== undefined || Array.from(question).length > 2000) return;
    const last = turns.value.at(-1);
    if (last?.failure?.code === "CONTEXT_EXCEEDED") return;

    const input: ChatInput = {
      messages: messagesFor(history, question),
      pageSlug: pageSlug(),
      earlierBytes: earlierBytes || undefined,
    };
    if (last?.failure && last.question === question) turns.value.pop();

    const turn = reactive<ChatTurn>({ id: ++sequence, question, tools: [], text: "" });
    turns.value.push(turn);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      cancel(new ChatFailure("TIMEOUT", browserMessages().chatTimeout, true));
    }, 90_000);
    active.value = { controller, turn, timer };

    try {
      for await (const event of streamChat(input, controller.signal)) {
        if (active.value?.controller !== controller) return;
        switch (event.type) {
          case "thinking":
            appendThinking(turn, event.kind, event.text);
            break;
          case "thinking_reset":
            turn.thinking = undefined;
            break;
          case "tool":
            turn.tools.push(event);
            break;
          case "text_reset":
            turn.text = "";
            break;
          case "text":
            turn.text += event.text;
            break;
          case "done":
            turn.links = event.links;
            turn.status = event.status;
            remember(turn);
            return;
        }
      }
    } catch (error) {
      if (active.value?.controller !== controller) return;
      fail(turn, error instanceof ChatFailure ? error : new ChatFailure("NETWORK_ERROR", browserMessages().chatNetwork, true));
    } finally {
      clearTimeout(timer);
      if (active.value?.controller === controller) active.value = undefined;
    }
  }

  onMounted(() => window.addEventListener("pagehide", reset));
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", reset);
    reset();
  });

  return { turns, busy, send, stop, reset };
}
