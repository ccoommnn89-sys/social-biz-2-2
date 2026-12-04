import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://xgumnyoqwdhsywlhiayr.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_AH_unE-nieCsHC3C4MFLtg_gEg_K-qK";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    experimental: { passkey: true },
  },
});
