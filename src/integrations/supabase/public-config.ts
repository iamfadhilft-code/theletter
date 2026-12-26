// Public (non-secret) Supabase project config used as a server-side fallback
// when SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY are not injected into process.env.
// Private credentials (e.g. SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL) must always
// come strictly from server-side environment variables.
const DEFAULT_SUPABASE_URL = "https://vncxukfgbtfcifjtnpjn.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_s1SgvcUsrsDJ2mMuLM6TSw_Jwhh3gl4";

export function getSupabasePublicConfig() {
  return {
    url: process.env["SUPABASE_URL"]?.trim() || DEFAULT_SUPABASE_URL,
    publishableKey:
      process.env["SUPABASE_PUBLISHABLE_KEY"]?.trim() || DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  };
}
