import { createClient } from "@supabase/supabase-js";

export function createCommonClient(options: { detectSessionInUrl: boolean; storageKey?: string }) {
  return createClient(
    import.meta.env.VITE_SUPABASE_URL || "https://mtllkwmmuqmipavnxqpd.supabase.co",
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_iBm8XG4NUrxSSIxv7mq1zw_ox3c4HE8",
    { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, ...options } },
  );
}
