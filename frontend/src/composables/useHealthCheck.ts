import { browserMessages } from "../common/i18n";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { fetchHealth } from "../api/health";
import { ApiRequestError, type HealthResponse } from "../common/api";

export function useHealthCheck() {
  const health = ref<HealthResponse | null>(null);
  const error = ref<ApiRequestError | null>(null);
  let controller: AbortController | undefined;

  async function checkHealth(): Promise<void> {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    health.value = null;
    error.value = null;

    try {
      const result = await fetchHealth(signal);
      if (!signal.aborted) health.value = result;
    } catch (caught) {
      if (signal.aborted || (caught instanceof DOMException && caught.name === "AbortError")) return;
      error.value = caught instanceof ApiRequestError
        ? caught
        : new ApiRequestError("UNKNOWN_ERROR", browserMessages().healthError);
    }
  }

  onMounted(checkHealth);
  onBeforeUnmount(() => controller?.abort());
  return { health, error, checkHealth };
}
