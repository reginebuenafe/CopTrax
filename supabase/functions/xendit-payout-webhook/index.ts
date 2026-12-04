// xendit-payout-webhook/index.ts
// Receives Xendit payout callbacks and finalizes the matching payment.
// Deploys with: supabase functions deploy xendit-payout-webhook --no-verify-jwt
//
// Security model
//  * Fail closed: without XENDIT_WEBHOOK_TOKEN configured, or without a matching
//    x-callback-token header, the request is rejected before the body is read
//    and before any database access. (Xendit authenticates callbacks with this
//    header; it is a secret and is never logged or returned.)
//  * Payments are matched by their stored attempt reference, then payout id.
//    An event for a different attempt of the same payment is ignored.
//  * Only a payment still Processing can change. Released and Failed are final,
//    so duplicate, delayed or out-of-order events cannot overwrite them.
//  * A forged callback cannot succeed even if it matches: the amount, when
//    present, must equal the payment total.

import { createClient } from "@supabase/supabase-js";

const XENDIT_WEBHOOK_TOKEN      = Deno.env.get("XENDIT_WEBHOOK_TOKEN") ?? "";
const SUPABASE_URL              = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const REFERENCE_RE = /^coptrax-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-\d+$/i;
const ID_RE = /^[A-Za-z0-9_.:-]{1,120}$/;

const SUCCESS_STATUSES = ["SUCCEEDED", "COMPLETED"];
const FAILURE_STATUSES = ["FAILED", "CANCELLED", "REVERSED", "COMPLIANCE_REJECTED", "REJECTED"];

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

// Constant-time comparison of two secrets (both hashed to equal length first).
async function tokensMatch(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

const ok = () => new Response("OK", { status: 200 });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  // 1. Authenticate BEFORE reading the body or touching the database.
  if (!XENDIT_WEBHOOK_TOKEN) {
    console.error("[xendit-payout-webhook] XENDIT_WEBHOOK_TOKEN is not configured; rejecting all callbacks.");
    return new Response("Webhook authentication is not configured", { status: 503 });
  }
  const callbackToken = req.headers.get("x-callback-token") ?? "";
  if (!callbackToken || !(await tokensMatch(callbackToken, XENDIT_WEBHOOK_TOKEN))) {
    console.warn("[xendit-payout-webhook] Missing or invalid callback token; request rejected.");
    return new Response("Unauthorized", { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }
  if (!body || typeof body !== "object") return new Response("Bad Request", { status: 400 });

  // 2. Parse and validate the event. The payout object may be at the root
  // (Payouts v2) or under `data`.
  const event      = typeof body.event === "string" ? body.event : "";
  const payoutData = (body.data && typeof body.data === "object" ? body.data : body) as Record<string, unknown>;
  const rawPayoutId = payoutData.payout_id ?? payoutData.id;
  const payoutId    = typeof rawPayoutId === "string" && ID_RE.test(rawPayoutId) ? rawPayoutId : undefined;
  const referenceId = typeof payoutData.reference_id === "string" && REFERENCE_RE.test(payoutData.reference_id)
    ? payoutData.reference_id : undefined;
  const status      = (typeof payoutData.status === "string" ? payoutData.status : "").toUpperCase();
  const eventUpper  = event.toUpperCase();

  console.log(`[xendit-payout-webhook] event="${event.slice(0, 60)}" status="${status}" reference_id="${referenceId ?? ""}"`);

  if (!payoutId && !referenceId) return ok(); // unknown shape; acknowledge so Xendit stops retrying

  const isSuccess = SUCCESS_STATUSES.includes(status) || eventUpper.includes("SUCCEEDED") || eventUpper.includes("COMPLETED");
  const isFailure = FAILURE_STATUSES.includes(status) || eventUpper.includes("FAILED") || eventUpper.includes("REJECTED")
    || eventUpper.includes("REVERSED");
  if (!isSuccess && !isFailure) return ok(); // intermediate status: nothing to change

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const columns = "payment_id, supplier_id, total_amount, payment_status, payout_reference_id, xendit_payout_id";

  // 3. Find the payment: attempt reference, then payout id, then legacy payouts.
  // deno-lint-ignore no-explicit-any
  let payment: any = null;
  if (referenceId) {
    const { data } = await supabase.from("payments").select(columns).eq("payout_reference_id", referenceId).maybeSingle();
    payment = data;
  }
  if (!payment && payoutId) {
    const { data } = await supabase.from("payments").select(columns).eq("xendit_payout_id", payoutId).maybeSingle();
    payment = data;
  }
  if (!payment && referenceId) {
    // Legacy payouts (before attempt tracking) used a timestamped reference and
    // may have stored it in xendit_payout_id.
    const { data } = await supabase.from("payments").select(columns).eq("xendit_payout_id", referenceId).maybeSingle();
    payment = data;
  }
  if (!payment && referenceId) {
    const paymentIdFromRef = referenceId.match(REFERENCE_RE)?.[1];
    if (paymentIdFromRef) {
      const { data } = await supabase.from("payments").select(columns)
        .eq("payment_id", paymentIdFromRef).is("xendit_payout_id", null).is("payout_reference_id", null).maybeSingle();
      payment = data;
    }
  }
  if (!payment) {
    console.log("[xendit-payout-webhook] No matching payment; ignoring");
    return ok();
  }

  // 4. Ignore events for a different attempt of this payment.
  if (payment.payout_reference_id && referenceId && payment.payout_reference_id !== referenceId) {
    console.warn(`[xendit-payout-webhook] Event for a previous attempt of payment ${payment.payment_id}; ignoring`);
    return ok();
  }

  // 5. Released and Failed are final: duplicates and late events change nothing.
  if (payment.payment_status !== "Processing") {
    if (payment.payment_status === "Released" && isFailure) {
      console.error(`[xendit-payout-webhook] ${status || event} arrived for Released payment ${payment.payment_id}: needs manual review`);
    } else if (payment.payment_status === "Failed" && isSuccess) {
      console.error(`[xendit-payout-webhook] Success arrived for Failed payment ${payment.payment_id}: needs manual review`);
    }
    return ok();
  }

  // 6. The amount, when present, must match the payment.
  const reportedAmount = Number(payoutData.amount);
  if (payoutData.amount !== undefined && Number.isFinite(reportedAmount)
      && Math.abs(reportedAmount - Number(payment.total_amount)) > 0.005) {
    console.error(`[xendit-payout-webhook] Amount mismatch for payment ${payment.payment_id}; ignoring`);
    return ok();
  }

  const amountText = Number(payment.total_amount).toLocaleString("en-PH", { minimumFractionDigits: 2 });

  if (isSuccess && !isFailure) {
    const ref = referenceId ?? payment.payout_reference_id ?? payoutId ?? String(payment.payment_id);
    const { data: rows, error } = await supabase.rpc("finalize_successful_payment", {
      p_payment_id: payment.payment_id,
      p_reference_number: ref,
    });
    if (error) {
      console.error(`[xendit-payout-webhook] Failed to finalize payment ${payment.payment_id}: ${error.message}`);
      return new Response("Payment finalization failed", { status: 500 });
    }
    const finalization = Array.isArray(rows) ? rows[0] : rows;
    if (!finalization?.finalized) return ok(); // already finalized by a duplicate event

    await supabase.from("notifications").insert({
      user_id: payment.supplier_id,
      message: `Payment of ₱${amountText} has been released. Reference: ${ref}`,
      notification_type: "Payment Released",
      related_entity_type: "payments",
      related_entity_id: payment.payment_id,
    });
    console.log(`[xendit-payout-webhook] Payment ${payment.payment_id} Released (${finalization.receipt_number})`);
    return ok();
  }

  // Confirmed failure: the next payout becomes a NEW attempt with a new key.
  const failureCode = String(payoutData.failure_code ?? "PAYOUT_FAILED").replace(/[^A-Z0-9_]/gi, "").slice(0, 60);
  let update = supabase.from("payments")
    .update({ payment_status: "Failed", payout_failure_confirmed: true })
    .eq("payment_id", payment.payment_id)
    .eq("payment_status", "Processing");
  if (payment.payout_reference_id) update = update.eq("payout_reference_id", payment.payout_reference_id);
  const { data: failedRows, error: failErr } = await update.select("payment_id");
  if (failErr) return new Response("Payment update failed", { status: 500 });
  if (!failedRows || failedRows.length === 0) return ok();

  await supabase.from("notifications").insert({
    user_id: payment.supplier_id,
    message: `Payment of ₱${amountText} could not be processed (${failureCode}). The business owner will retry.`,
    notification_type: "Payment Failed",
    related_entity_type: "payments",
    related_entity_id: payment.payment_id,
  });
  console.log(`[xendit-payout-webhook] Payment ${payment.payment_id} Failed (${failureCode})`);
  return ok();
});
