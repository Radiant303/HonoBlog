import { reactive } from "vue";
import { authApi } from "./api";
import type { User } from "./types";

export const session = reactive<{ user: User | null; needsSetup: boolean; loaded: boolean }>({ user: null, needsSetup: false, loaded: false });
export async function restoreSession(force = false) {
  if (session.loaded && !force) return session;
  try { const result = await authApi.me(); session.user = result.user; session.needsSetup = result.needsSetup; }
  finally { session.loaded = true; }
  return session;
}
export function clearSession() { session.user = null; session.loaded = true; }
