import { reactive } from "vue";
import { authApi } from "./api";
import type { User } from "./types";

export const session = reactive<{ user: User | null; needsSetup: boolean; loaded: boolean }>({ user: null, needsSetup: false, loaded: false });
let pending: ReturnType<typeof authApi.me> | undefined;

export async function restoreSession(force = false) {
  if (session.loaded && !force) return session;
  const request = pending ??= authApi.me();
  try {
    const result = await request;
    if (pending === request) {
      session.user = result.user;
      session.needsSetup = result.needsSetup;
      session.loaded = true;
    }
  } finally {
    if (pending === request) pending = undefined;
  }
  return session;
}
export function clearSession() { pending = undefined; session.user = null; session.loaded = true; }

export async function logoutSession() {
  await authApi.logout();
  clearSession();
}
