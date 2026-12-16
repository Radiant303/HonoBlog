import { computed, onBeforeUnmount, ref } from "vue";
import { UI, toastError } from "../common/ui";
import { modelsApi } from "../admin/api";
import type { ModelItem, Protocol } from "../admin/types";
import { ApiRequestError } from "../common/api";

const defaults: Record<Protocol, string> = { openai: "https://api.openai.com/v1", "openai-responses": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1", gemini: "https://generativelanguage.googleapis.com/v1beta" };
const defaultMaxOutputTokens = 32_768;
export function useModelConfig() {
  const protocol = ref<Protocol>("openai"), baseUrl = ref(defaults.openai), apiKey = ref(""), hasApiKey = ref(false);
  const modelId = ref(""), models = ref<ModelItem[]>([]), reasoning = ref<"auto" | "low" | "medium" | "high">("auto");
  const loading = ref(false), saving = ref(false), ready = ref(false), showKey = ref(false);
  let controller: AbortController | undefined, timer: ReturnType<typeof setTimeout> | undefined, sequence = 0;
  const selectedLimit = computed(() => models.value.find((model) => model.id === modelId.value)?.contextLength ?? null);
  const customLength = ref<number>();
  const contextLength = computed({
    get: () => customLength.value ?? Math.min(131_072, selectedLimit.value ?? Infinity),
    set: (length: number) => { customLength.value = length; },
  });
  const maxOutputTokens = ref(defaultMaxOutputTokens);
  const validOutput = computed(() => Number.isSafeInteger(maxOutputTokens.value) && maxOutputTokens.value > 0);
  const canSave = computed(() => ready.value && !loading.value && !saving.value && !!modelId.value &&
    (models.value.length ? models.value.some(model => model.id === modelId.value) : hasApiKey.value) &&
    Number.isSafeInteger(contextLength.value) && contextLength.value > 0 &&
    (!selectedLimit.value || contextLength.value <= selectedLimit.value) && validOutput.value);
  function message(cause: unknown) { return cause instanceof ApiRequestError ? cause.message : "请求失败，请检查网络后重试。"; }
  function cancel() { controller?.abort(); controller = undefined; clearTimeout(timer); sequence++; loading.value = false; }
  function invalidate(clearKey: boolean) {
    cancel(); models.value = []; modelId.value = "";
    if (clearKey) { apiKey.value = ""; hasApiKey.value = false; }
  }
  function connectionChanged(kind: "protocol" | "base") { if (kind === "protocol") baseUrl.value = defaults[protocol.value]; invalidate(true); }
  function keyChanged() { invalidate(false); }
  async function restore() {
    try { const { config } = await modelsApi.get(); if (!config) { ready.value = true; return; }
      protocol.value = config.protocol; baseUrl.value = config.baseUrl; modelId.value = config.modelId;
      reasoning.value = config.reasoning; contextLength.value = config.contextLength;
      maxOutputTokens.value = config.maxOutputTokens ?? defaultMaxOutputTokens;
      hasApiKey.value = config.hasApiKey; ready.value = true;
    } catch (cause) { toastError("模型配置加载失败", message(cause)); ready.value = true; }
  }
  async function fetchModels() {
    if (loading.value) return;
    if (!apiKey.value.trim() && !hasApiKey.value) { UI.toast("缺少 API Key", { type: "warning" }); return; }
    if (!baseUrl.value.trim()) { UI.toast("缺少 Base URL", { type: "warning" }); return; }
    cancel(); const active = controller = new AbortController(), current = ++sequence;
    loading.value = true; timer = setTimeout(() => active.abort(), 15_000);
    const previous = modelId.value;
    try {
      const result = await modelsApi.list({ protocol: protocol.value, baseUrl: baseUrl.value, ...(apiKey.value.trim() ? { apiKey: apiKey.value.trim() } : {}) }, active.signal);
      if (current !== sequence) return;
      models.value = result.items; modelId.value = result.items.some((model) => model.id === previous) ? previous : "";
      if (!result.items.length) UI.toast("暂无可用模型", { type: "warning", description: "请检查接入设置" });
      else UI.toast("模型列表已获取", { description: "共 " + result.items.length + " 个模型" });
    } catch (cause) {
      if (current !== sequence) return;
      toastError("模型列表获取失败", active.signal.aborted ? "获取超过 15 秒，请重试" : message(cause));
    } finally {
      if (current === sequence) { clearTimeout(timer); loading.value = false; controller = undefined; }
    }
  }
  function selectModel(model: ModelItem) { modelId.value = model.id; }
  async function save() {
    if (!canSave.value) {
      const description = !validOutput.value ? "最大输出长度必须是正整数。"
        : selectedLimit.value && contextLength.value > selectedLimit.value ? `上下文长度不能超过 ${selectedLimit.value} Tokens。`
        : "请先获取并选择模型，并填写有效的上下文长度。";
      UI.toast("模型配置不完整", { type: "warning", description });
      return false;
    }
    saving.value = true;
    try {
      const result = await modelsApi.save({ protocol: protocol.value, baseUrl: baseUrl.value, ...(apiKey.value.trim() ? { apiKey: apiKey.value.trim() } : {}),
        modelId: modelId.value, reasoning: reasoning.value, contextLength: contextLength.value, maxOutputTokens: maxOutputTokens.value });
      apiKey.value = ""; showKey.value = false; hasApiKey.value = result.config.hasApiKey;
      modelId.value = result.config.modelId;
      UI.toast("模型设置已保存", { description: modelId.value }); return true;
    } catch (cause) { toastError("模型设置保存失败", message(cause)); return false; }
    finally { saving.value = false; }
  }
  onBeforeUnmount(cancel);
  return { protocol, baseUrl, apiKey, hasApiKey, modelId, models, reasoning, contextLength, maxOutputTokens, validOutput,
    selectedLimit, loading, saving, ready, showKey, canSave, connectionChanged, keyChanged,
    restore, fetchModels, selectModel, save, cancel };
}
