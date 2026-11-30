import { createCommonClient } from "./auth-client";

export const adminSupabase = createCommonClient({
  storageKey: "common-admin-auth-token",
  detectSessionInUrl: true,
});
