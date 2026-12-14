import { computed, onBeforeUnmount, ref } from "vue";
import { modelsApi } from "../admin/api";
import type { ModelItem, Protocol } from "../admin/types";
import { ApiRequestError } from "../common/api";

const defaults: Record<Protocol, string> = { openai: "https://api.openai.com/v1", "openai-responses": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1", gemini: "https://generativelanguage.googleapis.com/v1beta" };
export function useModelConfig() {
  const protocol = ref<Protocol>("openai"), baseUrl = ref(defaults.openai), apiKey = ref(""), hasApiKey = ref(false);
  const modelId = ref(""), modelQuery = ref(""), models = ref<ModelItem[]>([]), reasoning = ref<"auto" | "low" | "medium" | "high">("auto"), contextLength = ref(32768);
  const loading = ref(false), saving = ref(false), ready = ref(false), error = ref(""), notice = ref(""), menuOpen = ref(false), showKey = ref(false);
  let controller: AbortController | undefined, timer: ReturnType<typeof setTimeout> | undefined, sequence = 0;
  const filteredModels = computed(() => models.value.filter((model) => model.id.toLowerCase().includes(modelQuery.value.trim().toLowerCase())));
  const selectedLimit = computed(() => models.value.find((model) => model.id === modelId.value)?.contextLength ?? null);
  const canSave = computed(() => ready.value && !loading.value && !saving.value && models.value.some((model) => model.id === modelId.value) && Number.isSafeInteger(contextLength.value) && contextLength.value > 0 && (!selectedLimit.value || contextLength.value <= selectedLimit.value));
  function message(cause: unknown) { error.value = cause instanceof ApiRequestError ? cause.message : "请求失败，请检查网络后重试。"; }
  function cancel() { controller?.abort(); controller = undefined; clearTimeout(timer); sequence++; loading.value = false; }
  function invalidate(clearKey: boolean) {
    cancel(); models.value = []; modelId.value = ""; modelQuery.value = ""; menuOpen.value = false; error.value = ""; notice.value = "";
    if (clearKey) { apiKey.value = ""; hasApiKey.value = false; }
  }
  function connectionChanged(kind: "protocol" | "base") { if (kind === "protocol") baseUrl.value = defaults[protocol.value]; invalidate(true); }
  function keyChanged() { invalidate(false); }
  async function restore() {
    try { const { config } = await modelsApi.get(); if (!config) { ready.value = true; return; }
      protocol.value = config.protocol; baseUrl.value = config.baseUrl; modelId.value = config.modelId; modelQuery.value = config.modelId;
      reasoning.value = config.reasoning; contextLength.value = config.contextLength; hasApiKey.value = config.hasApiKey; ready.value = true;
    } catch (cause) { message(cause); ready.value = true; }
  }
  async function fetchModels() {
    if (loading.value) return;
    error.value = ""; notice.value = "";
    if (!apiKey.value.trim() && !hasApiKey.value) { error.value = "请输入 API Key。"; return; }
    if (!baseUrl.value.trim()) { error.value = "请输入 Base URL。"; return; }
    cancel(); const active = controller = new AbortController(), current = ++sequence;
    loading.value = true; timer = setTimeout(() => active.abort(), 15_000);
    const previous = modelId.value;
    try {
      const result = await modelsApi.list({ protocol: protocol.value, baseUrl: baseUrl.value, ...(apiKey.value.trim() ? { apiKey: apiKey.value.trim() } : {}) }, active.signal);
      if (current !== sequence) return;
      models.value = result.items; modelId.value = result.items.some((model) => model.id === previous) ? previous : "";
      modelQuery.value = modelId.value;
      if (!result.items.length) error.value = "未获取到可用模型，请检查接入设置。";
      else notice.value = `已获取 ${result.items.length} 个模型，未自动选择首项。`;
    } catch (cause) { if (current === sequence) { if (cause instanceof DOMException && cause.name === "AbortError") error.value = "获取超过 15 秒或已取消，请重试。"; else message(cause); } }
    finally { clearTimeout(timer); if (current === sequence) { loading.value = false; controller = undefined; } }
  }
  function selectModel(model: ModelItem) { modelId.value = model.id; modelQuery.value = model.id; menuOpen.value = false; error.value = ""; }
  async function save() {
    error.value = ""; notice.value = "";
    if (!canSave.value) { error.value = selectedLimit.value && contextLength.value > selectedLimit.value ? `上下文长度不能超过 ${selectedLimit.value} Tokens。` : "请先获取并选择模型，并填写有效的上下文长度。"; return false; }
    saving.value = true;
    try {
      const result = await modelsApi.save({ protocol: protocol.value, baseUrl: baseUrl.value, ...(apiKey.value.trim() ? { apiKey: apiKey.value.trim() } : {}),
        modelId: modelId.value, reasoning: reasoning.value, contextLength: contextLength.value });
      apiKey.value = ""; showKey.value = false; hasApiKey.value = result.config.hasApiKey;
      modelId.value = result.config.modelId; modelQuery.value = result.config.modelId;
      notice.value = "模型设置已保存，密钥输入已清空。配置回读仅显示 hasApiKey。"; return true;
    } catch (cause) { message(cause); return false; }
    finally { saving.value = false; }
  }
  onBeforeUnmount(cancel);
  return { protocol, baseUrl, apiKey, hasApiKey, modelId, modelQuery, models, reasoning, contextLength, filteredModels,
    selectedLimit, loading, saving, ready, error, notice, menuOpen, showKey, canSave, connectionChanged, keyChanged,
    restore, fetchModels, selectModel, save, cancel };
}
