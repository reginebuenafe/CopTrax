// process-payment/index.ts
// Called by the Business Owner to release a payment batch through Xendit.
//
// * Only an active Business Owner can call it.
// * The payment is claimed atomically in the database (claim_payment_payout),
//   so simultaneous requests, the scheduled release and manual payments cannot
//   submit the same payout twice.
// * Each attempt has a stable reference / idempotency key
//   ("coptrax-<payment_id>-<attempt>").
// * A payment already Processing is never re-submitted: it is reconciled with
//   Xendit instead. Only a confirmed failure allows a new attempt.
// * The xendit-payout-webhook function finalizes the payment (Released/Failed).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { writeAuditLog } from "../_shared/audit_log.ts";
import {
  CLAIM_MESSAGES, claimPayout, reconcilePayment, releaseClaim, resolveChannelCode, submitPayout,
} from "../_shared/xendit_payout.ts";

const XENDIT_SECRET_KEY         = Deno.env.get("XENDIT_SECRET_KEY") ?? "";
const SUPABASE_URL              = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { payment_id } = await req.json();
    if (typeof payment_id !== "string" || !UUID_RE.test(payment_id)) {
      return json({ error: "A valid payment_id is required" }, 400);
    }

    // ── Auth: only an ACTIVE Business Owner may release payments ─────────────
    const jwtMatch = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i);
    if (!jwtMatch) return json({ error: "Unauthorized: missing authorization token." }, 401);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: { user: caller }, error: authErr } = await supabase.auth.getUser(jwtMatch[1]);
    if (authErr || !caller) return json({ error: "Unauthorized: invalid or expired token." }, 401);

    const { data: callerProfile } = await supabase
      .from("users")
      .select("account_status, roles!inner(role_name)")
      .eq("user_id", caller.id)
      .single();
    const profile = callerProfile as { account_status?: string; roles?: { role_name?: string } } | null;
    if (profile?.roles?.role_name !== "Business Owner" || profile?.account_status !== "Active") {
      return json({ error: "Forbidden: only the Business Owner can release payments." }, 403);
    }

    const { data: payment, error: pErr } = await supabase
      .from("payments")
      .select("payment_id, supplier_id, total_amount, payment_status, payout_reference_id, payout_sent_at, payout_claimed_at")
      .eq("payment_id", payment_id)
      .single();
    if (pErr || !payment) return json({ error: "Payment not found" }, 404);

    if (payment.payment_status === "Released") {
      return json({ error: "Payment has already been released." }, 400);
    }

    // An in-progress payout is never submitted again. Reconcile it with Xendit.
    if (payment.payment_status === "Processing") {
      if (!XENDIT_SECRET_KEY) return json({ error: "Xendit secret key is not configured on the server." }, 500);
      const r = await reconcilePayment(supabase, XENDIT_SECRET_KEY, payment);
      return json({ reconciled: true, state: r.state, processing: r.state === "processing" || r.state === "unknown", message: r.message });
    }

    // ── Pre-flight checks BEFORE claiming, so nothing needs rolling back ─────
    if (!XENDIT_SECRET_KEY) return json({ error: "Xendit secret key is not configured on the server." }, 500);

    const { data: bankAccount } = await supabase
      .from("bank_accounts")
      .select("bank_name, account_name, account_number")
      .eq("user_id", payment.supplier_id)
      .single();
    if (!bankAccount) {
      return json({ error: "Supplier has no bank account on file. Ask the supplier to add bank details first." }, 422);
    }
    const channelCode = resolveChannelCode(bankAccount.bank_name);
    if (!channelCode) {
      return json({ error: `Bank "${bankAccount.bank_name}" is not supported for automatic payout. Please process manually.` }, 422);
    }

    // ── Atomic claim (row-locked in the database) ────────────────────────────
    const claim = await claimPayout(supabase, payment_id);
    if (!claim.claimed) {
      const m = CLAIM_MESSAGES[claim.reason ?? ""] ?? { status: 409, error: "Payment cannot be released right now." };
      return json({ error: m.error }, m.status);
    }

    const result = await submitPayout(supabase, XENDIT_SECRET_KEY, {
      paymentId: payment_id,
      referenceId: claim.reference_id!,
      channelCode,
      accountName: bankAccount.account_name,
      accountNumber: bankAccount.account_number,
      amount: Number(claim.total_amount),
      description: `CopTrax payout – payment ${payment_id.slice(0, 8)}`,
    });

    if (result.outcome === "aborted") {
      await releaseClaim(supabase, payment_id, claim.reference_id!);
      return json({ error: result.message }, 500);
    }
    if (result.outcome === "rejected") {
      return json({ error: result.message, details: result.details }, 502);
    }
    if (result.outcome === "uncertain") {
      return json({ processing: true, warning: result.message }, 202);
    }

    console.log(`[process-payment] payout created payment_id=${payment_id} reference_id=${claim.reference_id} status=${result.status}`);

    try {
      await writeAuditLog(supabase, {
        userId: caller.id,
        action: "Released payment",
        entityType: "payments",
        entityId: payment_id,
      });
    } catch (auditErr) {
      console.error(`[process-payment] Audit log failed for payment_id=${payment_id}:`, auditErr);
      return json({
        processing: true,
        xendit_payout_id: result.payoutId,
        warning: "Payout was created, but the audit log could not be recorded.",
      }, 202);
    }

    return json({ processing: true, xendit_payout_id: result.payoutId });
  } catch (err) {
    console.error("[process-payment] Unexpected error:", err instanceof Error ? err.message : "error");
    return json({ error: "Payment processing failed unexpectedly. Check the payment status before retrying." }, 500);
  }
});
