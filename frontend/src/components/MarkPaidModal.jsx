import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuBanknote, LuCamera, LuCircleAlert, LuLoader, LuScanLine, LuUpload, LuX } from "react-icons/lu";
import { supabase } from "../lib/supabase";
import { prepareImageForOcr } from "../utils/prepareImageForOcr";
import CameraModal from "./CameraModal";
import ConfirmDialog from "./ConfirmDialog";

// Must match the methods accepted by mark_payment_paid_manually().
const METHODS = ["Cash", "Cheque", "Bank Transfer"];
const CHEQUE_NUMBER_RE = /^[A-Za-z0-9-]{4,30}$/;

function peso(n) {
  return "₱" + Number(n ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function batchReference(payment) {
  return `PB-${String(payment.payment_id).slice(0, 8).toUpperCase()}`;
}

/**
 * MarkPaidModal — records a contractual payment batch that was paid outside
 * Xendit. Nothing is saved until the final "Confirm Payment" dialog; the
 * server RPC (mark_payment_paid_manually) re-validates everything and never
 * calls Xendit.
 */
export default function MarkPaidModal({ payment, onClose, onPaid }) {
  const supplierName = `${payment.supplier?.first_name ?? ""} ${payment.supplier?.last_name ?? ""}`.trim();
  const total = Number(payment.total_amount);

  const [method, setMethod] = useState("Cash");
  const [reference, setReference] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanNote, setScanNote] = useState("");
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const fileRef = useRef(null);

  // Cash has no reference: ignore anything typed before switching to it.
  const trimmedRef = method === "Cash" ? "" : reference.trim();
  const referenceLabel = method === "Cheque" ? "Cheque number" : method === "Bank Transfer" ? "Transaction reference" : "Reference";

  function validate() {
    if (method === "Cheque" && !CHEQUE_NUMBER_RE.test(trimmedRef)) {
      return "Enter a valid cheque number (4–30 letters, digits or hyphens).";
    }
    if (method === "Bank Transfer" && !trimmedRef) return "Enter the bank transfer reference.";
    if (trimmedRef.length > 100) return "Reference is too long.";
    return "";
  }

  function handleContinue(e) {
    e.preventDefault();
    const v = validate();
    if (v) { setError(v); return; }
    setError("");
    setConfirmOpen(true);
  }

  async function scanCheque(photo) {
    setScanning(true);
    setError("");
    setScanNote("");
    try {
      const dataUrl = await prepareImageForOcr(photo);
      const { data, error: fnError } = await supabase.functions.invoke("extract-cheque-info", {
        body: { image_data_url: dataUrl },
      });
      if (fnError) {
        let msg = "Could not read the cheque. Please enter the cheque number manually.";
        try {
          const body = await fnError.context?.json?.();
          if (body?.error) msg = body.error;
        } catch { /* keep default */ }
        setError(msg);
        return;
      }
      if (!data?.cheque_number) {
        setError("No cheque number was detected. Please enter it manually.");
        return;
      }
      setReference(data.cheque_number);
      const notes = ["Detected cheque number — please verify it against the cheque."];
      const detectedAmount = Number(data.amount);
      if (data.amount && Number.isFinite(detectedAmount) && Math.abs(detectedAmount - total) > 0.005) {
        notes.push(`The cheque amount read (${peso(detectedAmount)}) differs from the batch total (${peso(total)}).`);
      }
      setScanNote(notes.join(" "));
    } catch (e) {
      setError(e?.message ?? "Could not read the cheque. Please enter the cheque number manually.");
    } finally {
      setScanning(false);
    }
  }

  async function handleConfirm() {
    if (submittingRef.current) return; // duplicate-click guard
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("mark_payment_paid_manually", {
      p_payment_id: payment.payment_id,
      p_method: method,
      p_reference: trimmedRef || null,
    });
    submittingRef.current = false;
    setSubmitting(false);
    setConfirmOpen(false);
    if (rpcError) {
      setError(rpcError.message ?? "Failed to mark the payment as paid.");
      return;
    }
    onPaid(data);
  }

  const inputClass = "w-full px-3.5 py-2.5 rounded-xl border border-beige-dark bg-white text-sm text-brown-dark focus:outline-none focus:ring-2 focus:ring-green-mid/30 focus:border-green-mid transition-all";

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <button type="button" onClick={onClose} disabled={submitting} aria-label="Close"
          className="absolute right-4 top-4 text-brown-light hover:text-brown-dark disabled:opacity-50">
          <LuX className="h-5 w-5" />
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-pale">
            <LuBanknote className="h-5 w-5 text-green-dark" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-brown-dark">Mark as Paid</h2>
            <p className="text-sm text-brown-light">Record a payment made outside Xendit.</p>
          </div>
        </div>

        <div className="mb-4 space-y-2 rounded-xl bg-beige px-4 py-3 text-sm">
          <div className="flex justify-between gap-3"><span className="text-brown-light">Supplier</span><span className="text-right font-semibold text-brown-dark">{supplierName}</span></div>
          <div className="flex justify-between gap-3 border-t border-beige-dark/30 pt-2"><span className="font-semibold text-brown-dark">Total payable</span><span className="text-lg font-bold text-green-dark">{peso(total)}</span></div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <LuCircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <form onSubmit={handleContinue} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-brown-dark">Mode of payment</label>
            <div className="grid grid-cols-3 gap-2">
              {METHODS.map(m => (
                <button key={m} type="button" disabled={scanning || submitting} onClick={() => { setMethod(m); setError(""); setScanNote(""); }}
                  className={`rounded-xl border px-2 py-2.5 text-sm font-semibold transition-all ${method === m ? "border-green-dark bg-green-pale text-green-dark" : "border-beige-dark text-brown-mid hover:bg-beige"}`}>
                  {m}
                </button>
              ))}
            </div>
          </div>

          {method !== "Cash" && (
          <div>
            <label className="mb-1.5 block text-sm font-medium text-brown-dark">
              {referenceLabel} <span className="text-red-500">*</span>
            </label>
            <input type="text" required value={reference} onChange={e => { setReference(e.target.value); setScanNote(""); }}
              maxLength={100} disabled={scanning}
              placeholder={method === "Cheque" ? "e.g. 0012345678" : "Bank reference / transaction no."}
              className={inputClass} />
          </div>
          )}

          {method === "Cheque" && (
            <div className="rounded-xl border border-dashed border-beige-dark p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brown-mid">
                <LuScanLine className="h-4 w-4" /> Scan the cheque to fill in the number
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setCameraOpen(true)} disabled={scanning}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-beige-dark py-2 text-xs font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
                  <LuCamera className="h-3.5 w-3.5" /> Use camera
                </button>
                <button type="button" onClick={() => fileRef.current?.click()} disabled={scanning}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-beige-dark py-2 text-xs font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
                  <LuUpload className="h-3.5 w-3.5" /> Upload photo
                </button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) scanCheque(f); }} />
              </div>
              {scanning && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-brown-light"><LuLoader className="h-3.5 w-3.5 animate-spin" /> Reading cheque…</p>
              )}
              {scanNote && !scanning && <p className="mt-2 text-xs text-amber-800">{scanNote}</p>}
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} disabled={submitting}
              className="flex-1 rounded-xl border border-beige-dark py-3 text-sm font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
              Cancel
            </button>
            <button type="submit" disabled={submitting || scanning}
              className="flex-1 rounded-xl bg-green-dark py-3 text-sm font-bold text-white hover:bg-green-dark/90 disabled:opacity-60">
              Continue
            </button>
          </div>
        </form>
      </div>

      {cameraOpen && (
        <CameraModal
          facing="environment"
          title="Scan cheque"
          instructions="Place the cheque flat and make sure the cheque number is clearly visible."
          onClose={() => setCameraOpen(false)}
          onCapture={photo => { setCameraOpen(false); scanCheque(photo); }}
        />
      )}

      <ConfirmDialog
        open={confirmOpen}
        prominentIcon
        title="Are you sure you want to mark this payment as paid?"
        confirmLabel="Confirm Payment"
        busy={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirm}
      >
        <p>Please ensure that the payment has already been issued to the supplier and that all payment details are correct before proceeding.</p>
        <div className="space-y-1.5 rounded-xl bg-beige px-4 py-3 text-sm">
          <div className="flex justify-between gap-3"><span className="text-brown-light">Supplier</span><span className="text-right font-semibold text-brown-dark">{supplierName}</span></div>
          <div className="flex justify-between gap-3"><span className="text-brown-light">Payment batch</span><span className="font-mono font-semibold text-brown-dark">{batchReference(payment)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-brown-light">Total amount</span><span className="font-bold text-green-dark">{peso(total)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-brown-light">Mode of payment</span><span className="font-semibold text-brown-dark">{method}</span></div>
          {trimmedRef && (
            <div className="flex justify-between gap-3"><span className="text-brown-light">{method === "Cheque" ? "Cheque number" : "Reference"}</span><span className="break-all text-right font-semibold text-brown-dark">{trimmedRef}</span></div>
          )}
        </div>
      </ConfirmDialog>
    </div>,
    document.body,
  );
}
