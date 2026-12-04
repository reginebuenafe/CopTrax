// auto-release-payments/index.ts
// Runs every Friday at 5:00 PM PHT (09:00 UTC) through a protected pg_cron call.
// Submits every Pending batch whose payment_week is due, using the same atomic
// claim and stable-reference logic as process-payment, and reconciles
// payouts left Processing by an earlier uncertain outcome.
//
// Deploy with --no-verify-jwt after applying the migration that provisions
// the protected pg_cron invocation.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  claimPayout, reconcilePayment, releaseClaim, resolveChannelCode, submitPayout,
} from "../_shared/xendit_payout.ts";

const XENDIT_SECRET_KEY         = Deno.env.get("XENDIT_SECRET_KEY") ?? "";
const SUPABASE_URL              = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: cronConfig, error: cronConfigErr } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "payment_cron_secret")
    .maybeSingle();

  if (cronConfigErr || !cronConfig?.value) {
    console.error("[auto-release] Payment cron authentication is not configured.");
    return respond({ error: "Server configuration error" }, 500);
  }
  if ((req.headers.get("x-cron-secret") ?? "") !== cronConfig.value) {
    return respond({ error: "Unauthorized" }, 401);
  }
  if (!XENDIT_SECRET_KEY) {
    console.error("[auto-release] XENDIT_SECRET_KEY not configured.");
    return respond({ error: "Server configuration error" }, 500);
  }

  try {
    const results: { payment_id: string; status: string; error?: string }[] = [];

    // 1. Resolve payouts left Processing (uncertain outcome) before anything new.
    const { data: open } = await supabase
      .from("payments")
      .select("payment_id, supplier_id, total_amount, payment_status, payout_reference_id, payout_sent_at, payout_claimed_at")
      .eq("payment_status", "Processing")
      .not("payout_reference_id", "is", null);
    for (const p of open ?? []) {
      const r = await reconcilePayment(supabase, XENDIT_SECRET_KEY, p);
      results.push({ payment_id: p.payment_id, status: `reconciled:${r.state}`, error: r.state === "unknown" ? r.message : undefined });
    }

    // 2. Pending batches whose disbursement week is today or earlier (Manila date).
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().split("T")[0];
    const { data: payments, error: fetchErr } = await supabase
      .from("payments")
      .select("payment_id, supplier_id")
      .eq("payment_status", "Pending")
      .lte("payment_week", today);
    if (fetchErr) {
      console.error("[auto-release] Failed to fetch pending payments:", fetchErr.message);
      return respond({ error: "Failed to load pending payments" }, 500);
    }

    for (const payment of payments ?? []) {
      const pid = payment.payment_id;

      // Pre-flight checks before claiming
      const { data: bankAccount } = await supabase
        .from("bank_accounts")
        .select("bank_name, account_name, account_number")
        .eq("user_id", payment.supplier_id)
        .single();
      if (!bankAccount) { results.push({ payment_id: pid, status: "failed", error: "No bank account on file" }); continue; }
      const channelCode = resolveChannelCode(bankAccount.bank_name);
      if (!channelCode) { results.push({ payment_id: pid, status: "failed", error: `Unsupported bank: ${bankAccount.bank_name}` }); continue; }

      const claim = await claimPayout(supabase, pid);
      if (!claim.claimed) { results.push({ payment_id: pid, status: "skipped", error: claim.reason }); continue; }

      const r = await submitPayout(supabase, XENDIT_SECRET_KEY, {
        paymentId: pid,
        referenceId: claim.reference_id!,
        channelCode,
        accountName: bankAccount.account_name,
        accountNumber: bankAccount.account_number,
        amount: Number(claim.total_amount),
        description: `CopTrax auto-payout – payment ${pid.slice(0, 8)}`,
      });

      if (r.outcome === "aborted") {
        await releaseClaim(supabase, pid, claim.reference_id!);
        results.push({ payment_id: pid, status: "failed", error: r.message });
      } else if (r.outcome === "rejected") {
        results.push({ payment_id: pid, status: "failed", error: r.message });
      } else if (r.outcome === "uncertain") {
        results.push({ payment_id: pid, status: "processing", error: r.message });
      } else {
        results.push({ payment_id: pid, status: "processing" });
        console.log(`[auto-release] Submitted payout for payment_id=${pid} reference_id=${claim.reference_id}`);
      }
    }

    return respond({ released: results.filter((r) => r.status === "processing").length, results });
  } catch (err) {
    console.error("[auto-release] Unexpected error:", err instanceof Error ? err.message : "error");
    return respond({ error: "Unexpected error" }, 500);
  }
});
