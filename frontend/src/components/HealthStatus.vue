<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { fetchHealth } from "../api/health";
import { ApiRequestError, type HealthResponse } from "../common/api";

type CheckState = "loading" | "success" | "error";

const state = ref<CheckState>("loading");
const health = ref<HealthResponse | null>(null);
const error = ref<ApiRequestError | null>(null);
let controller: AbortController | null = null;

async function checkHealth(): Promise<void> {
  controller?.abort();
  controller = new AbortController();
  state.value = "loading";
  error.value = null;

  try {
    health.value = await fetchHealth(controller.signal);
    state.value = "success";
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "AbortError") return;
    error.value =
      caught instanceof ApiRequestError
        ? caught
        : new ApiRequestError("UNKNOWN_ERROR", "健康检查发生未知错误。");
    health.value = null;
    state.value = "error";
  }
}

onMounted(checkHealth);
onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <section
    class="health-card"
    :class="`is-${state}`"
    aria-labelledby="health-title"
    :aria-busy="state === 'loading'"
  >
    <div class="health-heading">
      <div>
        <p class="card-label">GET /api/health</p>
        <h2 id="health-title">后端健康状态</h2>
      </div>
      <span class="status-dot" aria-hidden="true" />
    </div>

    <div class="status-content" aria-live="polite">
      <p v-if="state === 'loading'" class="status-message">正在检查后端与数据库…</p>

      <template v-else-if="state === 'success' && health">
        <p class="status-message">后端连接正常，SQLite 可用。</p>
        <dl class="health-details">
          <div>
            <dt>迁移版本</dt>
            <dd>{{ health.migrationVersion }}</dd>
          </div>
          <div>
            <dt>请求标识</dt>
            <dd>{{ health.requestId }}</dd>
          </div>
        </dl>
      </template>

      <template v-else-if="error">
        <p class="status-message">后端连接失败。</p>
        <p class="error-message">{{ error.message }}</p>
        <dl class="health-details">
          <div>
            <dt>错误代码</dt>
            <dd>{{ error.code }}</dd>
          </div>
          <div v-if="error.requestId">
            <dt>请求标识</dt>
            <dd>{{ error.requestId }}</dd>
          </div>
        </dl>
      </template>
    </div>

    <button class="retry-button" type="button" :disabled="state === 'loading'" @click="checkHealth">
      {{ state === "loading" ? "检查中…" : "重新检查" }}
    </button>
  </section>
</template>

<style scoped>
.health-card {
  width: min(100%, 680px);
  padding: 28px;
  border: 1px solid var(--card-border);
  border-radius: 20px;
  background: var(--card-bg);
  box-shadow: 0 18px 60px rgb(27 59 48 / 8%);
}

.health-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
}

.card-label {
  margin: 0 0 8px;
  color: var(--detail);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}

h2 {
  margin: 0;
  font-size: 22px;
}

.status-dot {
  width: 12px;
  height: 12px;
  margin-top: 8px;
  border-radius: 50%;
  background: #c68a28;
  box-shadow: 0 0 0 6px #c68a2818;
}

.is-success .status-dot {
  background: #238563;
  box-shadow: 0 0 0 6px #23856318;
}

.is-error .status-dot {
  background: #c44b4b;
  box-shadow: 0 0 0 6px #c44b4b18;
}

.status-content {
  min-height: 148px;
  padding: 28px 0 20px;
}

.status-message {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
}

.error-message {
  margin: 10px 0 0;
  color: var(--error);
}

.health-details {
  display: grid;
  gap: 12px;
  margin: 24px 0 0;
}

.health-details div {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 16px;
}

.health-details dt {
  color: var(--detail);
}

.health-details dd {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 13px;
}

.retry-button {
  min-width: 120px;
  padding: 11px 18px;
  border: 0;
  border-radius: 10px;
  background: var(--button-bg);
  color: var(--button-text);
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}

.retry-button:hover:not(:disabled) {
  background: var(--button-hover);
}

.retry-button:focus-visible {
  outline: 3px solid #8bc7ae;
  outline-offset: 3px;
}

.retry-button:disabled {
  cursor: wait;
  opacity: 0.65;
}

@media (max-width: 480px) {
  .health-card {
    padding: 22px;
  }

  .health-details div {
    grid-template-columns: 1fr;
    gap: 4px;
  }
}
</style>
