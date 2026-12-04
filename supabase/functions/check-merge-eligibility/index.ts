// check-merge-eligibility/index.ts
// Flips Walk-in Holding batches to "Ready to Merge" once their
// merge_eligible_date is reached and notifies the Business Owner. The daily
// pg_cron job calls the SQL function directly; this endpoint is the manual
// trigger.
//
// Authorization (one of):
//   - an active Business Owner's JWT, or
//   - the private x-cron-secret (the same app_config.payment_cron_secret used
//     by auto-release-payments), for scheduled calls.
// Deploy with --no-verify-jwt; the checks below are the access control.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

    const cronSecret = req.headers.get("x-cron-secret") ?? "";
    let authorized = false;

    if (cronSecret) {
      const { data: cfg, error: cfgErr } = await supabase
        .from("app_config").select("value").eq("key", "payment_cron_secret").maybeSingle();
      if (cfgErr || !cfg?.value) {
        console.error("[merge-eligibility] Cron authentication is not configured.");
        return respond({ error: "Server configuration error" }, 500);
      }
      authorized = sameSecret(cronSecret, cfg.value);
    } else {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
      if (token) {
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (!userErr && userData?.user) {
          const { data: profile } = await supabase
            .from("users")
            .select("account_status, roles(role_name)")
            .eq("user_id", userData.user.id)
            .maybeSingle();
          const role = (profile?.roles as { role_name?: string } | null)?.role_name;
          authorized = profile?.account_status === "Active" && role === "Business Owner";
        }
      }
    }

    if (!authorized) return respond({ error: "Unauthorized" }, 401);

    const { error } = await supabase.rpc("check_merge_eligibility");
    if (error) {
      console.error("check_merge_eligibility failed:", error.message);
      return respond({ error: "The merge eligibility check failed." }, 500);
    }

    return respond({ success: true, ran_at: new Date().toISOString() });
  } catch (err) {
    console.error("check-merge-eligibility error:", err instanceof Error ? err.message : "unknown");
    return respond({ error: "The merge eligibility check failed." }, 500);
  }
});
