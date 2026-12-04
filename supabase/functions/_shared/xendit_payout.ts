// _shared/xendit_payout.ts
// Shared Xendit Payouts logic for process-payment and auto-release-payments.
//
// Safety model:
//  * claim_payment_payout() (database, row-locked) is the only way to start a
//    payout, so two requests can never both submit the same payment.
//  * The idempotency key / reference is stable per attempt
//    ("coptrax-<payment_id>-<attempt>") and is stored on the payment before it
//    is sent. Xendit returns the original payout for the same key and body
//    and DUPLICATE_ERROR for the same key with a different body.
//  * Only a definite rejection marks a payment Failed (and therefore
//    retryable). Timeouts, 5xx, 408/409/429 and ambiguous responses leave the
//    payment Processing until it is reconciled with Xendit.
//  * A new attempt (new key) is created only after a confirmed failure.

// deno-lint-ignore no-explicit-any
type Db = any;

export const BANK_TO_CHANNEL: Record<string, string> = {
  "BDO Unibank": "PH_BDO",
  "BDO Network Bank": "PH_BDO",
  "Bank of the Philippine Islands (BPI)": "PH_BPI",
  "BPI Direct BanKo": "PH_BPI",
  "Metropolitan Bank and Trust Company (Metrobank)": "PH_METROBANK",
  "Land Bank of the Philippines": "PH_LANDBANK",
  "Philippine National Bank (PNB)": "PH_PNB",
  "RCBC": "PH_RCBC",
  "UnionBank of the Philippines": "PH_UNIONBANK",
  "China Bank": "PH_CHINABANK",
  "China Bank Savings": "PH_CHINABANK",
  "Security Bank": "PH_SECURITYBANK",
  "EastWest Bank": "PH_EASTWEST",
  "Philippine Savings Bank (PSBank)": "PH_PSBANK",
  "Maybank Philippines": "PH_MAYBANK",
  "Development Bank of the Philippines (DBP)": "PH_DBP",
  "Asia United Bank": "PH_AUB",
  "Philippine Bank of Communications (PBCOM)": "PH_PBCOM",
  "SeaBank Philippines": "PH_SEABANK",
  "GoTyme Bank": "PH_GOTYME",
  "Tonik Digital Bank": "PH_TONIK",
  "GCash": "PH_GCASH",
  "Maya Wallet": "PH_PAYMAYA",
  "Maya Bank": "PH_PAYMAYA",
};

export function resolveChannelCode(bankName: string): string | null {
  if (BANK_TO_CHANNEL[bankName]) return BANK_TO_CHANNEL[bankName];
  const lower = bankName.toLowerCase();
  for (const [key, code] of Object.entries(BANK_TO_CHANNEL)) {
    if (lower.includes(key.toLowerCase()) || key.toLowerCase().includes(lower)) return code;
  }
  return null;
}

// "Not found at Xendit" is only trusted this long after the request was sent,
// so an in-flight request that has not been recorded yet cannot be mistaken
// for a payout that never existed.
const NOT_FOUND_GRACE_MS = 15 * 60 * 1000;
const UNSENT_CLAIM_GRACE_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;

export interface Claim {
  claimed: boolean;
  reason?: string;
  reference_id?: string;
  attempt?: number;
  total_amount?: number;
  supplier_id?: string;
  payment_week?: string;
}

export const CLAIM_MESSAGES: Record<string, { status: number; error: string }> = {
  not_found: { status: 404, error: "Payment not found." },
  released: { status: 400, error: "Payment has already been released." },
  processing: { status: 409, error: "Payment is already being processed." },
  unconfirmed_failure: { status: 409, error: "The previous payout outcome has not been confirmed. Check the payment status first." },
  unresolved: { status: 409, error: "A previous payout attempt for this payment is unresolved. Check the payment status first." },
  paid_manually: { status: 409, error: "This payment was already recorded as paid manually." },
};

export async function claimPayout(db: Db, paymentId: string): Promise<Claim> {
  const { data, error } = await db.rpc("claim_payment_payout", { p_payment_id: paymentId });
  if (error) throw new Error(`Could not claim the payment: ${error.message}`);
  return data as Claim;
}

// Returns an unsent claim to Pending (pre-flight problems only). A claim that
// has already been sent is never rolled back.
export async function releaseClaim(db: Db, paymentId: string, referenceId: string) {
  await db.from("payments")
    .update({ payment_status: "Pending" })
    .eq("payment_id", paymentId)
    .eq("payment_status", "Processing")
    .eq("payout_reference_id", referenceId)
    .is("payout_sent_at", null);
}

async function markConfirmedFailed(db: Db, paymentId: string, referenceId: string): Promise<boolean> {
  const { data } = await db.from("payments")
    .update({ payment_status: "Failed", payout_failure_confirmed: true })
    .eq("payment_id", paymentId)
    .eq("payment_status", "Processing")
    .eq("payout_reference_id", referenceId)
    .select("payment_id");
  return Boolean(data && data.length > 0);
}

export type SubmitOutcome =
  | { outcome: "submitted"; payoutId: string; status: string }
  | { outcome: "rejected"; message: string; details: unknown }
  | { outcome: "uncertain"; message: string }
  | { outcome: "aborted"; message: string };

export async function submitPayout(
  db: Db,
  secretKey: string,
  args: {
    paymentId: string;
    referenceId: string;
    channelCode: string;
    accountName: string;
    accountNumber: string;
    amount: number;
    description: string;
  },
): Promise<SubmitOutcome> {
  const { paymentId, referenceId } = args;

  // Record "sent" BEFORE the request. If this cannot be saved nothing was sent
  // and the claim can safely be undone.
  const { data: marked, error: markErr } = await db.from("payments")
    .update({ payout_sent_at: new Date().toISOString() })
    .eq("payment_id", paymentId)
    .eq("payment_status", "Processing")
    .eq("payout_reference_id", referenceId)
    .select("payment_id");
  if (markErr || !marked || marked.length === 0) {
    await releaseClaim(db, paymentId, referenceId);
    return { outcome: "aborted", message: "Could not record the payout attempt. Nothing was sent." };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  let body: Record<string, unknown> = {};
  try {
    res = await fetch("https://api.xendit.co/v2/payouts", {
      method: "POST",
      headers: {
        "Authorization": `Basic ${btoa(secretKey + ":")}`,
        "Content-Type": "application/json",
        "idempotency-key": referenceId,
      },
      body: JSON.stringify({
        reference_id: referenceId,
        currency: "PHP",
        channel_code: args.channelCode,
        channel_properties: { account_holder_name: args.accountName, account_number: args.accountNumber },
        amount: args.amount,
        description: args.description,
      }),
      signal: ctrl.signal,
    });
    try { body = await res.json() as Record<string, unknown>; } catch { body = {}; }
  } catch (err) {
    console.error(`[xendit] Outcome unknown for ${paymentId}: ${err instanceof Error ? err.name : "error"}`);
    return {
      outcome: "uncertain",
      message: "The payout response could not be confirmed. The payment stays Processing and will be checked with Xendit before any retry.",
    };
  } finally {
    clearTimeout(timer);
  }

  if (res.ok) {
    const payoutId = String(body.payout_id ?? body.id ?? referenceId);
    const { error } = await db.from("payments")
      .update({ xendit_payout_id: payoutId })
      .eq("payment_id", paymentId)
      .eq("payout_reference_id", referenceId);
    if (error) console.error(`[xendit] Payout created but its id was not stored for ${paymentId}`);
    return { outcome: "submitted", payoutId, status: String(body.status ?? "") };
  }

  // A repeated key (DUPLICATE_ERROR) or any transient condition means a payout
  // may exist: never treat it as a failure.
  const errorCode = String(body.error_code ?? "").toUpperCase();
  const transient = res.status >= 500 || [408, 409, 425, 429].includes(res.status)
    || errorCode.includes("DUPLICATE") || errorCode.includes("SERVER_ERROR");
  if (transient) {
    return {
      outcome: "uncertain",
      message: "Xendit did not give a definite answer. The payment stays Processing and will be checked with Xendit before any retry.",
    };
  }

  await markConfirmedFailed(db, paymentId, referenceId);
  return { outcome: "rejected", message: String(body.message ?? "Xendit rejected the payout request."), details: body };
}

export type ReconcileState = "released" | "failed" | "processing" | "unknown";

// Resolves a Processing payment against Xendit. Never submits a payout.
export async function reconcilePayment(
  db: Db,
  secretKey: string,
  payment: {
    payment_id: string;
    payment_status: string;
    payout_reference_id: string | null;
    payout_sent_at: string | null;
    payout_claimed_at: string | null;
    supplier_id: string;
    total_amount: number;
  },
): Promise<{ state: ReconcileState; message: string }> {
  const ref = payment.payout_reference_id;
  if (payment.payment_status !== "Processing") {
    return { state: payment.payment_status === "Released" ? "released" : "failed", message: `Payment is ${payment.payment_status}.` };
  }
  if (!ref) {
    return { state: "processing", message: "Awaiting the Xendit confirmation for this payout." };
  }

  // Claimed but never sent (e.g. the function stopped before the request).
  if (!payment.payout_sent_at) {
    const claimedAt = payment.payout_claimed_at ? Date.parse(payment.payout_claimed_at) : NaN;
    if (Number.isFinite(claimedAt) && Date.now() - claimedAt > UNSENT_CLAIM_GRACE_MS) {
      await releaseClaim(db, payment.payment_id, ref);
      return { state: "failed", message: "The payout was never sent. The payment is back to Pending." };
    }
    return { state: "processing", message: "The payout is being submitted." };
  }

  let list: Array<Record<string, unknown>> = [];
  try {
    const r = await fetch(`https://api.xendit.co/v2/payouts?reference_id=${encodeURIComponent(ref)}`, {
      headers: { "Authorization": `Basic ${btoa(secretKey + ":")}` },
    });
    if (!r.ok) return { state: "unknown", message: "Xendit could not be reached to confirm this payout. Try again shortly." };
    const json = await r.json();
    list = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
  } catch {
    return { state: "unknown", message: "Xendit could not be reached to confirm this payout. Try again shortly." };
  }

  const found = list.find((p) => p.reference_id === ref);
  if (!found) {
    const sentAt = Date.parse(payment.payout_sent_at);
    if (Number.isFinite(sentAt) && Date.now() - sentAt > NOT_FOUND_GRACE_MS) {
      await markConfirmedFailed(db, payment.payment_id, ref);
      return { state: "failed", message: "Xendit has no record of this payout, so it was never created. You can retry." };
    }
    return { state: "processing", message: "Xendit has not recorded this payout yet. Check again in a few minutes." };
  }

  const status = String(found.status ?? "").toUpperCase();
  const payoutId = String(found.payout_id ?? found.id ?? "");
  if (payoutId) {
    await db.from("payments").update({ xendit_payout_id: payoutId })
      .eq("payment_id", payment.payment_id).eq("payout_reference_id", ref);
  }

  if (status === "SUCCEEDED" || status === "COMPLETED") {
    const { data, error } = await db.rpc("finalize_successful_payment", {
      p_payment_id: payment.payment_id, p_reference_number: ref,
    });
    if (error) return { state: "unknown", message: "The payout succeeded but could not be finalized. Try again." };
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.finalized) {
      await db.from("notifications").insert({
        user_id: payment.supplier_id,
        message: `Payment of ₱${Number(payment.total_amount).toLocaleString("en-PH", { minimumFractionDigits: 2 })} has been released. Reference: ${ref}`,
        notification_type: "Payment Released",
        related_entity_type: "payments",
        related_entity_id: payment.payment_id,
      });
    }
    return { state: "released", message: "Xendit confirmed the payout. The payment is Released." };
  }
  if (["FAILED", "CANCELLED", "REVERSED", "COMPLIANCE_REJECTED", "REJECTED"].includes(status)) {
    await markConfirmedFailed(db, payment.payment_id, ref);
    return { state: "failed", message: `Xendit reports the payout as ${status}. You can retry.` };
  }
  return { state: "processing", message: `Xendit reports the payout as ${status || "in progress"}.` };
}
