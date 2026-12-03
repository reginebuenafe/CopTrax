import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuFileText, LuLoader, LuTriangleAlert, LuX } from "react-icons/lu";
import { supabase } from "../lib/supabase";
import { CHEQUE_NOTICE, todayManila } from "../utils/manualPayment";

function fmtDate(d) {
  if (!d) return "N/A";
  return new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

function fmtDateTime(d) {
  if (!d) return "N/A";
  return new Date(d).toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function peso(n) {
  return "₱" + Number(n ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function Row({ label, children }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className="grid grid-cols-[10.5rem_minmax(0,1fr)] gap-3">
      <span className="text-brown-light">{label}</span>
      <span className="break-words font-medium text-brown-dark">{children}</span>
    </div>
  );
}

// In-app viewer for a private proof file (short-lived signed URL, no new tab).
function ProofModal({ path, onClose }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const isPdf = /\.pdf$/i.test(path);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    let active = true;
    supabase.storage.from("payment-proofs").createSignedUrl(path, 300).then(({ data, error: err }) => {
      if (!active) return;
      if (err || !data?.signedUrl) setError("Could not load the proof of payment.");
      else setUrl(data.signedUrl);
    });
    const onKey = e => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { active = false; window.removeEventListener("keydown", onKey); };
  }, [path]);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Proof of payment"
        className="relative flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-beige-dark/40 px-5 py-3">
          <h3 className="text-base font-bold text-brown-dark">Proof of payment</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-brown-light hover:text-brown-dark">
            <LuX className="h-5 w-5" />
          </button>
        </div>
        <div className="flex min-h-[12rem] flex-1 items-center justify-center overflow-auto bg-beige/50 p-4">
          {error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : !url ? (
            <LuLoader className="h-6 w-6 animate-spin text-brown-light" />
          ) : isPdf ? (
            <iframe src={url} title="Proof of payment" className="h-[70vh] w-full rounded-lg bg-white" />
          ) : (
            <img src={url} alt="Proof of payment" className="max-h-[75vh] max-w-full rounded-lg object-contain" onError={() => setError("The proof image could not be displayed.")} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const REF_LABEL = { Cash: "Receipt/voucher no.", Cheque: "Cheque no.", "Bank Transfer": "Transaction ref." };
const DATE_LABEL = { Cash: "Payment date", Cheque: "Date released", "Bank Transfer": "Transfer date" };

/**
 * Read-only view of a manually recorded payment. Owner-only fields (remarks,
 * recorder, proof, duplicate override) render only when present, so the same
 * component serves the supplier's restricted view.
 */
export default function ManualPaymentDetails({ record }) {
  const [proofOpen, setProofOpen] = useState(false);
  if (!record) return null;

  const method = record.payment_method;
  const postDated = method === "Cheque" && record.cheque_date && String(record.cheque_date).slice(0, 10) > todayManila();
  const recorder = record.recorder ? `${record.recorder.first_name ?? ""} ${record.recorder.last_name ?? ""}`.trim() : "";

  return (
    <div className="max-w-md space-y-1.5 rounded-xl bg-beige px-4 py-3 text-xs">
      <span className="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">Manual / External payment</span>
      <Row label="Paid by">NERC Copra Trading</Row>
      <Row label="Payment method">{method}</Row>
      <Row label={REF_LABEL[method] ?? "Reference"}>{record.reference_number}</Row>
      <Row label={DATE_LABEL[method] ?? "Payment date"}>{fmtDate(record.actual_payment_date)}</Row>
      <Row label="Recorded on">{fmtDateTime(record.recorded_at)}</Row>
      <Row label="Recorded by">{recorder}</Row>
      <Row label="Amount paid">{peso(record.amount_paid)}</Row>
      <Row label="Received by">{record.received_by}</Row>
      {method === "Cheque" && (
        <>
          <Row label="Issuing bank (payer)">{record.issuing_bank}</Row>
          <Row label="Payee (recipient)">{record.payee_name}</Row>
          <Row label="Cheque date">{fmtDate(record.cheque_date)}{postDated ? " (post-dated)" : ""}</Row>
        </>
      )}
      {method === "Bank Transfer" && (
        <>
          <Row label="Sending bank (payer)">{record.sending_bank}</Row>
          <Row label="Receiving bank (recipient)">{record.receiving_bank}</Row>
          <Row label="Recipient account holder">{record.account_holder}</Row>
          <Row label="Recipient account">{record.account_last4 ? `•••• ${record.account_last4}` : ""}</Row>
        </>
      )}
      <Row label="Remarks">{record.remarks}</Row>
      {record.proof_path && (
        <div className="pt-1">
          <button type="button" onClick={() => setProofOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-green-mid/40 bg-white px-2.5 py-1 font-semibold text-green-dark hover:bg-green-pale">
            <LuFileText className="h-3 w-3" /> View proof of payment
          </button>
          {proofOpen && <ProofModal path={record.proof_path} onClose={() => setProofOpen(false)} />}
        </div>
      )}
      {record.duplicate_override && (
        <p className="flex items-start gap-1.5 rounded-lg bg-white px-2.5 py-2 text-amber-800">
          <LuTriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Possible duplicate reference was overridden. Justification: {record.override_justification}</span>
        </p>
      )}
      {method === "Cheque" && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-900">{CHEQUE_NOTICE}</p>
      )}
    </div>
  );
}
