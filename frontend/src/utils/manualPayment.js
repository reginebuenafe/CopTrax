export const CHEQUE_NOTICE =
  "Recorded as released. This does not confirm that the cheque has cleared the bank, and a post-dated cheque is not settled funds until it clears.";

// Accepts the record as an object or the single-element array PostgREST returns.
export function getManualRecord(payment) {
  const r = payment?.payment_manual_records;
  return Array.isArray(r) ? r[0] ?? null : r ?? null;
}

export function todayManila() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}
