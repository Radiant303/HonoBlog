<script setup lang="ts">
import { useMessages } from "../common/i18n";
import { computed } from "vue";
import type { ApiRequestError, HealthResponse } from "../common/api";

const t = useMessages();

const props = defineProps<{ health: HealthResponse | null; error: ApiRequestError | null }>();
const emit = defineEmits<{ retry: [] }>();

const state = computed(() => {
  if (props.health) return "success";
  if (props.error) return "error";
  return "loading";
});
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
        <h2 id="health-title">{{ t.health }}</h2>
      </div>
      <span class="status-dot" aria-hidden="true" />
    </div>

    <div class="status-content" aria-live="polite">
      <p v-if="state === 'loading'" class="status-message">{{ t.checkingHealth }}</p>

      <template v-else-if="state === 'success' && health">
        <p class="status-message">{{ t.healthy }}</p>
        <dl class="health-details">
          <div>
            <dt>{{ t.migration }}</dt>
            <dd>{{ health.migrationVersion }}</dd>
          </div>
          <div>
            <dt>{{ t.requestId }}</dt>
            <dd>{{ health.requestId }}</dd>
          </div>
        </dl>
      </template>

      <template v-else-if="error">
        <p class="status-message">{{ t.unhealthy }}</p>
        <p class="error-message">{{ error.message }}</p>
        <dl class="health-details">
          <div>
            <dt>{{ t.errorCode }}</dt>
            <dd>{{ error.code }}</dd>
          </div>
          <div v-if="error.requestId">
            <dt>{{ t.requestId }}</dt>
            <dd>{{ error.requestId }}</dd>
          </div>
        </dl>
      </template>
    </div>

    <button class="retry-button" type="button" :disabled="state === 'loading'" @click="emit('retry')">
      {{ state === "loading" ? t.checking : t.checkAgain }}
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
