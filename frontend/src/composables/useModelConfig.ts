import { adminMessages as t } from "../common/i18n/admin";
import { computed, onBeforeUnmount, ref } from "vue";
import { UI, toastError } from "../common/ui";
import { modelsApi } from "../admin/api";
import type { ModelItem, Protocol } from "../admin/types";
import { ApiRequestError } from "../common/api";

const defaults: Record<Protocol, string> = {
  openai: "https://api.openai.com/v1",
  "openai-responses": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};
const defaultContextLength = 131_072;
const defaultMaxOutputTokens = 32_768;

function formatRequestErrorMessage(cause: unknown): string {
  return cause instanceof ApiRequestError ? cause.message : t.value.requestFailed;
}

function createConnectionPayload(protocol: Protocol, baseUrl: string, apiKey: string) {
  const trimmedKey = apiKey.trim();
  return { protocol, baseUrl, ...(trimmedKey !== "" ? { apiKey: trimmedKey } : {}) };
}

export function useModelConfig() {
  const protocol = ref<Protocol>("openai");
  const baseUrl = ref(defaults.openai);
  const apiKey = ref("");
  const hasApiKey = ref(false);
  const modelId = ref("");
  const models = ref<ModelItem[]>([]);
  const reasoning = ref<"auto" | "low" | "medium" | "high">("auto");
  const loading = ref(false);
  const saving = ref(false);
  const ready = ref(false);
  const showKey = ref(false);
  const customLength = ref<number>();
  const maxOutputTokens = ref(defaultMaxOutputTokens);

  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sequence = 0;

  const selectedLimit = computed(() => models.value.find((model) => model.id === modelId.value)?.contextLength ?? null);
  const contextLength = computed({
    get: () => customLength.value ?? Math.min(defaultContextLength, selectedLimit.value ?? Infinity),
    set: (length: number) => { customLength.value = length; },
  });
  const validOutput = computed(() => Number.isSafeInteger(maxOutputTokens.value) && maxOutputTokens.value > 0);
  const canSave = computed(() => {
    if (!ready.value || loading.value || saving.value || modelId.value === "") return false;
    const hasSelectedModel = models.value.length > 0
      ? models.value.some((model) => model.id === modelId.value)
      : hasApiKey.value;
    if (!hasSelectedModel) return false;
    if (!Number.isSafeInteger(contextLength.value) || contextLength.value <= 0) return false;
    if (selectedLimit.value !== null && contextLength.value > selectedLimit.value) return false;
    return validOutput.value;
  });

  function cancel(): void {
    controller?.abort();
    controller = undefined;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    sequence++;
    loading.value = false;
  }

  function invalidate(clearKey: boolean): void {
    cancel();
    models.value = [];
    modelId.value = "";
    if (clearKey) {
      apiKey.value = "";
      hasApiKey.value = false;
    }
  }

  function connectionChanged(changedField: "protocol" | "base"): void {
    if (changedField === "protocol") baseUrl.value = defaults[protocol.value];
    invalidate(true);
  }

  function keyChanged(): void {
    invalidate(false);
  }

  async function restore(): Promise<void> {
    try {
      const { config } = await modelsApi.get();
      if (!config) {
        ready.value = true;
        return;
      }
      protocol.value = config.protocol;
      baseUrl.value = config.baseUrl;
      modelId.value = config.modelId;
      reasoning.value = config.reasoning;
      contextLength.value = config.contextLength;
      maxOutputTokens.value = config.maxOutputTokens ?? defaultMaxOutputTokens;
      hasApiKey.value = config.hasApiKey;
      ready.value = true;
    } catch (cause) {
      toastError(t.value.modelLoadFailed, formatRequestErrorMessage(cause));
      ready.value = true;
    }
  }

  async function fetchModels(): Promise<void> {
    if (loading.value) return;
    if (apiKey.value.trim() === "" && !hasApiKey.value) {
      UI.toast(t.value.noKey, { type: "warning" });
      return;
    }
    if (baseUrl.value.trim() === "") {
      UI.toast(t.value.noUrl, { type: "warning" });
      return;
    }

    cancel();
    const activeController = new AbortController();
    controller = activeController;
    const currentSequence = ++sequence;
    loading.value = true;
    timer = setTimeout(() => activeController.abort(), 15_000);
    const previousModelId = modelId.value;

    try {
      const result = await modelsApi.list(
        createConnectionPayload(protocol.value, baseUrl.value, apiKey.value),
        activeController.signal,
      );
      if (currentSequence !== sequence) return;
      models.value = result.items;
      const stillAvailable = result.items.some((model) => model.id === previousModelId);
      modelId.value = stillAvailable ? previousModelId : "";
      if (result.items.length === 0) {
        UI.toast(t.value.noModels, { type: "warning", description: t.value.checkConnection });
      } else {
        UI.toast(t.value.modelsLoaded, { description: t.value.modelsCount(result.items.length) });
      }
    } catch (cause) {
      if (currentSequence !== sequence) return;
      toastError(t.value.modelsFailed, activeController.signal.aborted ? t.value.modelsTimeout : formatRequestErrorMessage(cause));
    } finally {
      if (currentSequence === sequence) {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
        loading.value = false;
        controller = undefined;
      }
    }
  }

  function selectModel(model: ModelItem): void {
    modelId.value = model.id;
  }

  function buildValidationErrorMessage(): string {
    if (!validOutput.value) return t.value.invalidOutput;
    if (selectedLimit.value !== null && contextLength.value > selectedLimit.value) {
      return t.value.contextLimit(selectedLimit.value);
    }
    return t.value.selectFirst;
  }

  async function save(): Promise<boolean> {
    if (!canSave.value) {
      UI.toast(t.value.incompleteModel, { type: "warning", description: buildValidationErrorMessage() });
      return false;
    }

    saving.value = true;
    try {
      const result = await modelsApi.save({
        ...createConnectionPayload(protocol.value, baseUrl.value, apiKey.value),
        modelId: modelId.value,
        reasoning: reasoning.value,
        contextLength: contextLength.value,
        maxOutputTokens: maxOutputTokens.value,
      });
      apiKey.value = "";
      showKey.value = false;
      hasApiKey.value = result.config.hasApiKey;
      modelId.value = result.config.modelId;
      UI.toast(t.value.modelSaved, { description: modelId.value });
      return true;
    } catch (cause) {
      toastError(t.value.modelSaveFailed, formatRequestErrorMessage(cause));
      return false;
    } finally {
      saving.value = false;
    }
  }

  onBeforeUnmount(cancel);

  return {
    protocol,
    baseUrl,
    apiKey,
    hasApiKey,
    modelId,
    models,
    reasoning,
    contextLength,
    maxOutputTokens,
    validOutput,
    selectedLimit,
    loading,
    saving,
    ready,
    showKey,
    canSave,
    connectionChanged,
    keyChanged,
    restore,
    fetchModels,
    selectModel,
    save,
    cancel,
  };
}
