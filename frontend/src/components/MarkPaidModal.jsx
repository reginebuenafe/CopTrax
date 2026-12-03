import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuBanknote, LuCamera, LuCircleAlert, LuFileText, LuLoader, LuScanLine, LuTriangleAlert, LuUpload, LuX } from "react-icons/lu";
import { supabase } from "../lib/supabase";
import { prepareImageForOcr } from "../utils/prepareImageForOcr";
import CameraModal from "./CameraModal";
import BankSelect from "./BankSelect";
import ConfirmDialog from "./ConfirmDialog";
import { CHEQUE_NOTICE, todayManila } from "../utils/manualPayment";
import { matchPhBank } from "../utils/phBanks";

// Must match the methods accepted by record_manual_payment().
const METHODS = ["Cash", "Cheque", "Bank Transfer"];
const CHEQUE_NUMBER_RE = /^[A-Za-z0-9-]{4,30}$/;
const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const PROOF_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const WARNING_TEXT = "This action cannot be undone. By confirming, you acknowledge that the payment has been made outside Xendit. CopTrax will only record the payment and will not initiate any fund transfer.";

function peso(n) {
  return "₱" + Number(n ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function batchReference(payment) {
  return `PB-${String(payment.payment_id).slice(0, 8).toUpperCase()}`;
}

function fmtDate(d) {
  if (!d) return "N/A";
  return new Date(`${d}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

const inputClass = "w-full px-3.5 py-2.5 rounded-xl border border-beige-dark bg-white text-sm text-brown-dark focus:outline-none focus:ring-2 focus:ring-green-mid/30 focus:border-green-mid transition-all disabled:opacity-60";

function Field({ label, required, hint, className = "", children }) {
  return (
    <div className={className}>
      <label className="mb-1.5 block text-sm font-medium text-brown-dark">
        {label} {required ? <span className="text-red-500">*</span> : <span className="text-xs font-normal text-brown-light">(optional)</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-amber-800">{hint}</p>}
    </div>
  );
}

function SummaryRow({ label, className = "", children }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className={`grid grid-cols-[9.5rem_minmax(0,1fr)] gap-3 ${className}`}>
      <span className="text-brown-light">{label}</span>
      <span className="break-words font-semibold text-brown-dark">{children}</span>
    </div>
  );
}

/**
 * MarkPaidModal: records a payment made outside Xendit, for a contractual
 * payment batch (`payment`) or a Walk-in delivery (`walkin`). Nothing is saved
 * until the confirmation step; the server RPC (record_manual_payment)
 * re-validates everything, writes the audit trail atomically and never calls
 * Xendit.
 *
 * walkin = { delivery_id, supplierName, amount }
 */
export default function MarkPaidModal({ payment, walkin, onClose, onPaid }) {
  // The payer is NERC Copra Trading; the signed-in Business Owner who records
  // the payment is captured server-side and never typed in.
  const isWalkin = Boolean(walkin);
  const targetId = isWalkin ? walkin.delivery_id : payment.payment_id;
  const supplierName = isWalkin
    ? walkin.supplierName
    : `${payment.supplier?.first_name ?? ""} ${payment.supplier?.last_name ?? ""}`.trim();
  const total = isWalkin ? Number(walkin.amount) : Number(payment.total_amount);
  const bank = isWalkin ? null : payment.supplier?.bank_accounts?.[0] ?? payment.supplier?.bank_accounts ?? null;
  const today = todayManila();

  const [method, setMethod] = useState("Cash");
  // Every field starts empty. Each payment method keeps its own fields, scan
  // results and attached proof, so one method never affects another.
  const blankForm = () => ({
    f: {
      payment_date: "",
      received_by: "",
      receipt_number: "",
      cheque_number: "",
      issuing_bank: "",
      payee_name: "",
      cheque_date: "",
      release_date: "",
      reference: "",
      sending_bank: "",
      receiving_bank: "",
      account_holder: "",
      account_last4: "",
      transfer_date: "",
      remarks: "",
    },
    proofFile: null,
    scanned: {},
    scanNote: "",
  });
  const [forms, setForms] = useState(() => ({ Cash: blankForm(), Cheque: blankForm(), "Bank Transfer": blankForm() }));
  const { f, proofFile, scanned, scanNote } = forms[method];
  // Setters act on the currently selected method; method buttons are disabled while scanning.
  const setField = name => value => setForms(prev => {
    const cur = prev[method];
    return { ...prev, [method]: { ...cur, [name]: typeof value === "function" ? value(cur[name]) : value } };
  });
  const setF = setField("f");
  const setProofFile = setField("proofFile");
  const setScanned = setField("scanned");
  const setScanNote = setField("scanNote");
  const [scanning, setScanning] = useState(false);
  const [cameraMode, setCameraMode] = useState(null); // "cheque" | "transfer"
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [conflict, setConflict] = useState(null);
  const [justification, setJustification] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const uploadedRef = useRef(null); // { file, path } so a retry never re-uploads
  const scanRef = useRef(null);
  const transferScanRef = useRef(null);
  const proofRef = useRef(null);

  const set = (key, value) => setF(prev => ({ ...prev, [key]: value }));
  const setTyped = (key, value) => { set(key, value); setScanned(prev => (prev[key] ? { ...prev, [key]: false } : prev)); };

  function validate() {
    const req = (v, msg) => (!String(v).trim() ? msg : "");
    let v = "";
    if (method === "Cash") {
      v = req(f.payment_date, "Enter the payment date.")
        || (f.payment_date > today ? "Payment date cannot be in the future." : "")
        || req(f.received_by, "Enter who received the cash.");
    } else if (method === "Cheque") {
      v = (!CHEQUE_NUMBER_RE.test(f.cheque_number.trim()) ? "Enter a valid cheque number (4–30 letters, digits or hyphens)." : "")
        || req(f.issuing_bank, "Enter the issuing bank.")
        || req(f.payee_name, "Enter the payee name.")
        || req(f.cheque_date, "Enter the cheque date.")
        || req(f.release_date, "Enter the date the cheque was released.")
        || (f.release_date > today ? "Date released cannot be in the future." : "")
        || req(f.received_by, "Enter who received the cheque.");
    } else {
      v = req(f.reference, "Enter the transaction reference number.")
        || req(f.sending_bank, "Enter the sending bank (your bank).")
        || req(f.receiving_bank, "Enter the receiving bank (the supplier's bank).")
        || req(f.account_holder, "Enter the recipient account holder name.")
        || (!/^\d{4}$/.test(f.account_last4) ? "Enter exactly the last 4 digits of the recipient account number." : "")
        || req(f.transfer_date, "Enter the transfer date.")
        || (f.transfer_date > today ? "Transfer date cannot be in the future." : "")
        || "";
    }
    if (!v && !proofFile) {
      v = method === "Bank Transfer" ? "Attach the proof of transfer"
        : method === "Cheque" ? "Attach the cheque photo as proof of payment."
        : "Attach the proof of payment (signed cash voucher or acknowledgment receipt).";
    }
    if (!v && f.remarks.length > 1000) v = "Remarks are too long (max 1000 characters).";
    return v;
  }

  function checkProof(file) {
    if (!PROOF_TYPES.includes(file.type)) return "Proof must be a JPG, PNG, WebP or PDF file.";
    if (file.size > MAX_PROOF_BYTES) return "Proof file is too large (max 5 MB).";
    return "";
  }

  function pickProof(file) {
    if (!file) return;
    const problem = checkProof(file);
    if (problem) { setError(problem); return; }
    setError("");
    setProofFile(file);
  }

  function handleContinue(e) {
    e.preventDefault();
    const v = validate();
    if (v) { setError(v); return; }
    setError("");
    setAcknowledged(false);
    setConfirmError("");
    setConfirmOpen(true);
  }

  function dataUrlToFile(dataUrl, name) {
    const [head, body] = dataUrl.split(",");
    const mime = head.match(/:(.*?);/)[1];
    const bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0));
    return new File([bytes], name, { type: mime });
  }

  // The scanned cheque / receipt is itself the proof of payment. Photos use the
  // compressed JPEG made for the scan, so unusual types (e.g. HEIC) still work.
  function attachScanAsProof(photo, dataUrl) {
    const original = photo instanceof Blob ? photo : photo?.file;
    const file = dataUrl?.startsWith("data:image/jpeg") ? dataUrlToFile(dataUrl, `scan-${Date.now()}.jpg`) : original;
    if (!file) return "";
    const problem = checkProof(file);
    if (problem) return `The scanned file was not attached as proof: ${problem}`;
    setProofFile(file);
    return "";
  }

  async function scanCheque(photo) {
    setScanning(true);
    setError("");
    setScanNote("");
    let proofProblem = "";
    try {
      const dataUrl = await prepareImageForOcr(photo);
      proofProblem = attachScanAsProof(photo, dataUrl);
      const { data, error: fnError } = await supabase.functions.invoke("extract-cheque-info", {
        body: { image_data_url: dataUrl },
      });
      if (fnError) {
        let msg = "Could not read the cheque. Please enter the details manually.";
        try {
          const body = await fnError.context?.json?.();
          if (body?.error) msg = body.error;
        } catch { /* keep default */ }
        setError(msg);
        return;
      }
      // Only fields the AI actually identified are filled in; nothing is invented.
      const found = {
        cheque_number: data?.cheque_number || "",
        issuing_bank: matchPhBank(data?.bank_name),
        payee_name: data?.payee || "",
        cheque_date: /^\d{4}-\d{2}-\d{2}$/.test(data?.cheque_date ?? "") ? data.cheque_date : "",
      };
      const keys = Object.keys(found).filter(k => found[k]);
      if (keys.length === 0) {
        setError("No cheque details were detected. Please enter them manually.");
        return;
      }
      setF(prev => ({ ...prev, ...Object.fromEntries(keys.map(k => [k, found[k]])) }));
      setScanned(Object.fromEntries(keys.map(k => [k, true])));
      const notes = ["Detected values are marked below. Please verify each one against the cheque.", proofProblem || "The scanned photo was attached as the proof of payment."];
      const missing = Object.keys(found).filter(k => !found[k]).length;
      if (missing) notes.push(`${missing} field(s) could not be read; please enter them manually.`);
      const detectedAmount = Number(data?.amount);
      if (data?.amount && Number.isFinite(detectedAmount) && Math.abs(detectedAmount - total) > 0.005) {
        notes.push(`The cheque amount read (${peso(detectedAmount)}) differs from the amount payable (${peso(total)}).`);
      }
      setScanNote(notes.join(" "));
    } catch (e) {
      setError(e?.message ?? "Could not read the cheque. Please enter the details manually.");
    } finally {
      setScanning(false);
    }
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("The file could not be read."));
      reader.readAsDataURL(file);
    });
  }

  async function scanTransfer(photo) {
    setScanning(true);
    setError("");
    setScanNote("");
    let proofProblem = "";
    try {
      const file = photo instanceof Blob ? photo : photo?.file;
      const dataUrl = file?.type === "application/pdf" ? await fileToDataUrl(file) : await prepareImageForOcr(photo);
      proofProblem = attachScanAsProof(photo, dataUrl);
      const { data, error: fnError } = await supabase.functions.invoke("extract-cheque-info", {
        body: { image_data_url: dataUrl, document_type: "bank_transfer" },
      });
      if (fnError) {
        let msg = "Could not read the receipt. Please enter the details manually.";
        try {
          const body = await fnError.context?.json?.();
          if (body?.error) msg = body.error;
        } catch { /* keep default */ }
        setError(msg);
        return;
      }
      // Only fields the AI actually identified are filled in; nothing is invented.
      const detectedDate = /^\d{4}-\d{2}-\d{2}$/.test(data?.transfer_date ?? "") ? data.transfer_date : "";
      const found = {
        reference: data?.reference_number || "",
        sending_bank: matchPhBank(data?.sender_bank),
        receiving_bank: matchPhBank(data?.receiver_bank),
        account_holder: data?.recipient_name || "",
        account_last4: /^\d{4}$/.test(data?.account_last4 ?? "") ? data.account_last4 : "",
        transfer_date: detectedDate && detectedDate <= today ? detectedDate : "",
      };
      const keys = Object.keys(found).filter(k => found[k]);
      if (keys.length === 0) {
        setError("No transfer details were detected. Please enter them manually.");
        return;
      }
      setF(prev => ({ ...prev, ...Object.fromEntries(keys.map(k => [k, found[k]])) }));
      setScanned(Object.fromEntries(keys.map(k => [k, true])));
      const notes = ["Detected values are marked below. Please verify each one against the receipt.", proofProblem || "The scanned file was attached as the proof of payment."];
      const missing = Object.keys(found).filter(k => !found[k]).length;
      if (missing) notes.push(`${missing} field(s) could not be read; please enter them manually.`);
      if (detectedDate && detectedDate > today) notes.push("The date on the receipt is in the future, so it was not used.");
      const registeredLast4 = String(bank?.account_number ?? "").replace(/\D/g, "").slice(-4);
      if (found.account_last4 && registeredLast4 && found.account_last4 !== registeredLast4) {
        notes.push("The recipient account differs from the supplier's registered bank account.");
      }
      const detectedAmount = Number(data?.amount);
      if (data?.amount && Number.isFinite(detectedAmount) && Math.abs(detectedAmount - total) > 0.005) {
        notes.push(`The amount on the receipt (${peso(detectedAmount)}) differs from the amount payable (${peso(total)}).`);
      }
      setScanNote(notes.join(" "));
    } catch (e) {
      setError(e?.message ?? "Could not read the receipt. Please enter the details manually.");
    } finally {
      setScanning(false);
    }
  }

  function buildDetails() {
    const remarks = f.remarks.trim();
    if (method === "Cash") {
      return { payment_date: f.payment_date, received_by: f.received_by.trim(), receipt_number: f.receipt_number.trim(), remarks };
    }
    if (method === "Cheque") {
      return {
        cheque_number: f.cheque_number.trim(), issuing_bank: f.issuing_bank.trim(), payee_name: f.payee_name.trim(),
        cheque_date: f.cheque_date, release_date: f.release_date, received_by: f.received_by.trim(), remarks,
      };
    }
    return {
      reference: f.reference.trim(), sending_bank: f.sending_bank.trim(), receiving_bank: f.receiving_bank.trim(),
      account_holder: f.account_holder.trim(), account_last4: f.account_last4, transfer_date: f.transfer_date, remarks,
    };
  }

  async function uploadProof() {
    if (!proofFile) return null;
    if (uploadedRef.current?.file === proofFile) return uploadedRef.current.path;
    const path = `${targetId}/${crypto.randomUUID()}.${PROOF_EXT[proofFile.type]}`;
    const { error: upErr } = await supabase.storage.from("payment-proofs")
      .upload(path, proofFile, { contentType: proofFile.type, upsert: false });
    if (upErr) throw new Error("Could not upload the proof of payment. Please try again.");
    uploadedRef.current = { file: proofFile, path };
    return path;
  }

  async function handleConfirm() {
    if (submittingRef.current) return; // duplicate-click guard
    if (conflict && justification.trim().length < 10) {
      setConfirmError("Enter a justification of at least 10 characters to proceed with a possible duplicate.");
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setConfirmError("");
    try {
      const proofPath = await uploadProof();
      const { data, error: rpcError } = await supabase.rpc("record_manual_payment", {
        p_payment_id: isWalkin ? null : payment.payment_id,
        p_delivery_id: isWalkin ? walkin.delivery_id : null,
        p_method: method,
        p_details: buildDetails(),
        p_proof_path: proofPath,
        p_override_justification: conflict ? justification.trim() : null,
      });
      if (rpcError) throw new Error(rpcError.message ?? "Failed to record the payment.");
      if (data?.status === "duplicate_warning") {
        setConflict(data.conflict ?? {});
        return;
      }
      setConfirmOpen(false);
      onPaid({ ...data, actual_payment_date: actualDate });
    } catch (e) {
      setConfirmError(e?.message ?? "Failed to record the payment.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const reference = method === "Cheque" ? f.cheque_number.trim() : method === "Bank Transfer" ? f.reference.trim() : f.receipt_number.trim();
  const actualDate = method === "Cash" ? f.payment_date : method === "Cheque" ? f.release_date : f.transfer_date;
  const postDated = method === "Cheque" && f.cheque_date > today;
  const scanHint = key => (scanned[key] ? "Detected from photo. Please verify." : "");
  const justificationShort = Boolean(conflict) && justification.trim().length < 10;

  const payee = isWalkin ? "Seller" : "Supplier";
  const grid = "grid grid-cols-1 gap-4 md:grid-cols-2";

  const proofPicker = (
    <Field className="md:col-span-2"
      label={method === "Cheque" ? "Cheque photo / proof of payment" : method === "Bank Transfer" ? "Proof of transfer" : `Proof of payment`}
      required>
      {proofFile ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-beige-dark px-3 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2 text-brown-dark"><LuFileText className="h-4 w-4 shrink-0 text-green-dark" /><span className="truncate">{proofFile.name || "Captured photo"}</span></span>
          <button type="button" onClick={() => setProofFile(null)} disabled={submitting} className="shrink-0 text-xs font-semibold text-red-600 hover:underline">Remove</button>
        </div>
      ) : (
        <button type="button" onClick={() => proofRef.current?.click()}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-beige-dark py-2.5 text-xs font-semibold text-brown-mid hover:bg-beige">
          <LuUpload className="h-3.5 w-3.5" /> Upload receipt (JPG, PNG, WebP or PDF, max 5 MB)
        </button>
      )}
      <input ref={proofRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden"
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; pickProof(file); }} />
    </Field>
  );

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl">
        {/* Header: always visible */}
        <div className="flex shrink-0 items-center gap-3 border-b border-beige-dark/40 px-6 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-pale">
            <LuBanknote className="h-5 w-5 text-green-dark" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-brown-dark">Mark as Paid</h2>
            <p className="text-sm text-brown-light">Record a payment you made to the {payee.toLowerCase()} outside Xendit.</p>
          </div>
          <button type="button" onClick={onClose} disabled={submitting} aria-label="Close"
            className="text-brown-light hover:text-brown-dark disabled:opacity-50">
            <LuX className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="mb-4 grid grid-cols-1 gap-4 rounded-xl bg-beige px-5 py-4 sm:grid-cols-3">
            <div className="min-w-0">
              <p className="text-xs text-brown-light">Paid by</p>
              <p className="mt-0.5 break-words text-sm font-semibold text-brown-dark">NERC Copra Trading</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-brown-light">Paid to ({payee.toLowerCase()})</p>
              <p className="mt-0.5 break-words text-sm font-semibold text-brown-dark">{supplierName || "Unknown"}</p>
            </div>
            <div className="min-w-0 sm:text-right">
              <p className="text-xs text-brown-light">Total payable</p>
              <p className="mt-0.5 text-xl font-bold leading-tight text-green-dark">{peso(total)}</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <LuCircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <form id="mark-paid-form" onSubmit={handleContinue} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-brown-dark">Mode of payment</label>
              <div className="grid grid-cols-3 gap-2">
                {METHODS.map(m => (
                  <button key={m} type="button" disabled={scanning || submitting} onClick={() => { setMethod(m); setError(""); }}
                    className={`rounded-xl border px-2 py-2.5 text-sm font-semibold transition-all ${method === m ? "border-green-dark bg-green-pale text-green-dark" : "border-beige-dark text-brown-mid hover:bg-beige"}`}>
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {method === "Cash" && (
              <div className={grid}>
                <Field label="Payment date" required>
                  <input type="date" required max={today} value={f.payment_date} onChange={e => set("payment_date", e.target.value)} className={inputClass} />
                </Field>
                <Field label={`Received by`} required>
                  <input type="text" required maxLength={150} value={f.received_by} onChange={e => set("received_by", e.target.value)} placeholder="Enter the name of the person who received the cash" className={inputClass} />
                </Field>
                {proofPicker}
              </div>
            )}

            {method === "Cheque" && (
              <div className={grid}>
                <div className="rounded-xl border border-dashed border-beige-dark p-3 md:col-span-2">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brown-mid">
                    <LuScanLine className="h-4 w-4" /> Scan the cheque to fill in the details
                  </p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setCameraMode("cheque")} disabled={scanning}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-beige-dark py-2 text-xs font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
                      <LuCamera className="h-3.5 w-3.5" /> Use camera
                    </button>
                    <button type="button" onClick={() => scanRef.current?.click()} disabled={scanning}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-beige-dark py-2 text-xs font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
                      <LuUpload className="h-3.5 w-3.5" /> Upload photo
                    </button>
                    <input ref={scanRef} type="file" accept="image/*" className="hidden"
                      onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) scanCheque(file); }} />
                  </div>
                  {scanning && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-brown-light"><LuLoader className="h-3.5 w-3.5 animate-spin" /> Reading cheque…</p>
                  )}
                  {scanNote && !scanning && <p className="mt-2 text-xs text-amber-800">{scanNote}</p>}
                </div>

                <Field label="Cheque number" required hint={scanHint("cheque_number")}>
                  <input type="text" required value={f.cheque_number} onChange={e => setTyped("cheque_number", e.target.value)}
                    maxLength={30} disabled={scanning} placeholder="Enter the cheque number" className={inputClass} />
                </Field>
                <Field label="Issuing bank (your bank)" required hint={scanHint("issuing_bank")}>
                  <BankSelect required value={f.issuing_bank} onChange={v => setTyped("issuing_bank", v)} disabled={scanning} className={inputClass} />
                </Field>
                <Field label={`Payee name (${payee.toLowerCase()})`} required hint={scanHint("payee_name")}>
                  <input type="text" required maxLength={200} value={f.payee_name} onChange={e => setTyped("payee_name", e.target.value)} disabled={scanning} placeholder="Enter the payee name" className={inputClass} />
                </Field>
                <Field label="Cheque date" required hint={scanHint("cheque_date") || (postDated ? "Post-dated cheque: not yet payable." : "")}>
                  <input type="date" required value={f.cheque_date} onChange={e => setTyped("cheque_date", e.target.value)} disabled={scanning} className={inputClass} />
                </Field>
                <Field label="Date released" required>
                  <input type="date" required max={today} value={f.release_date} onChange={e => set("release_date", e.target.value)} className={inputClass} />
                </Field>
                <Field label={`Received by`} required>
                  <input type="text" required maxLength={150} value={f.received_by} onChange={e => set("received_by", e.target.value)} placeholder="Enter the name of the person who received the cheque" className={inputClass} />
                </Field>
                {proofPicker}
              </div>
            )}

            {method === "Bank Transfer" && (
              <div className={grid}>
                <div className="rounded-xl border border-dashed border-beige-dark p-3 md:col-span-2">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-brown-mid">
                    <LuScanLine className="h-4 w-4" /> Scan the transfer receipt to fill in the details
                  </p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setCameraMode("transfer")} disabled={scanning}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-beige-dark py-2 text-xs font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
                      <LuCamera className="h-3.5 w-3.5" /> Use camera
                    </button>
                    <button type="button" onClick={() => transferScanRef.current?.click()} disabled={scanning}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-beige-dark py-2 text-xs font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
                      <LuUpload className="h-3.5 w-3.5" /> Upload receipt / screenshot
                    </button>
                    <input ref={transferScanRef} type="file" accept="image/*,application/pdf" className="hidden"
                      onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) scanTransfer(file); }} />
                  </div>
                  {scanning && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-brown-light"><LuLoader className="h-3.5 w-3.5 animate-spin" /> Reading receipt…</p>
                  )}
                  {scanNote && !scanning && <p className="mt-2 text-xs text-amber-800">{scanNote}</p>}
                </div>

                <Field label="Transaction reference number" required hint={scanHint("reference")}>
                  <input type="text" required maxLength={100} value={f.reference} onChange={e => setTyped("reference", e.target.value)} disabled={scanning}
                    placeholder="Enter the reference from your bank transfer" className={inputClass} />
                </Field>
                <Field label="Transfer date" required hint={scanHint("transfer_date")}>
                  <input type="date" required max={today} value={f.transfer_date} onChange={e => setTyped("transfer_date", e.target.value)} disabled={scanning} className={inputClass} />
                </Field>
                <Field label="Sending bank (your bank)" required hint={scanHint("sending_bank")}>
                  <BankSelect required value={f.sending_bank} onChange={v => setTyped("sending_bank", v)} disabled={scanning} className={inputClass} />
                </Field>
                <Field label={`Receiving bank (${payee.toLowerCase()}'s bank)`} required hint={scanHint("receiving_bank")}>
                  <BankSelect required value={f.receiving_bank} onChange={v => setTyped("receiving_bank", v)} disabled={scanning} className={inputClass} />
                </Field>
                <Field label="Recipient account holder" required hint={scanHint("account_holder")}>
                  <input type="text" required maxLength={200} value={f.account_holder} onChange={e => setTyped("account_holder", e.target.value)} disabled={scanning} placeholder="Enter the recipient account holder name" className={inputClass} />
                </Field>
                <Field label="Recipient account number (last 4 digits)" required hint={scanHint("account_last4")}>
                  <input type="text" required inputMode="numeric" maxLength={4} value={f.account_last4} disabled={scanning}
                    onChange={e => setTyped("account_last4", e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Enter the last 4 digits" className={inputClass} />
                </Field>
                {proofPicker}
              </div>
            )}

            <Field label="Remarks" className="w-full">
              <textarea rows={2} maxLength={1000} value={f.remarks} onChange={e => set("remarks", e.target.value)} placeholder="Add any notes about this payment" className={inputClass} />
            </Field>
          </form>
        </div>

        {/* Footer: always visible */}
        <div className="flex shrink-0 gap-3 border-t border-beige-dark/40 px-6 py-4">
          <button type="button" onClick={onClose} disabled={submitting}
            className="flex-1 rounded-xl border border-beige-dark py-3 text-sm font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
            Cancel
          </button>
          <button type="submit" form="mark-paid-form" disabled={submitting || scanning}
            className="flex-1 rounded-xl bg-green-dark py-3 text-sm font-bold text-white hover:bg-green-dark/90 disabled:opacity-60">
            Continue
          </button>
        </div>
      </div>

      {cameraMode && (
        <CameraModal
          facing="environment"
          title={cameraMode === "transfer" ? "Scan transfer receipt" : "Scan cheque"}
          instructions={cameraMode === "transfer"
            ? "Hold the receipt or screen steady and make sure the reference number and banks are clearly visible."
            : "Place the cheque flat and make sure the cheque details are clearly visible."}
          onClose={() => setCameraMode(null)}
          onCapture={photo => {
            const mode = cameraMode;
            setCameraMode(null);
            if (mode === "transfer") scanTransfer(photo); else scanCheque(photo);
          }}
        />
      )}

      <ConfirmDialog
        open={confirmOpen}
        wide
        prominentIcon
        title={isWalkin ? "Are you sure you want to mark this Walk-in payment as paid?" : "Are you sure you want to mark this payment as paid?"}
        confirmLabel={submitting ? "Recording…" : "Confirm Payment"}
        busy={submitting}
        confirmDisabled={!acknowledged || justificationShort}
        onCancel={() => { setConfirmOpen(false); setConflict(null); setJustification(""); }}
        onConfirm={handleConfirm}
      >
        <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-800">
          <LuTriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> <span>{WARNING_TEXT}</span>
        </div>
        {method === "Cheque" && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {CHEQUE_NOTICE}{postDated ? " This cheque is post-dated and cannot be presented for payment before its cheque date." : ""}
          </p>
        )}
        <div className="grid grid-cols-1 gap-x-8 gap-y-1.5 rounded-xl bg-beige px-4 py-3 text-sm md:grid-cols-2">
          <SummaryRow label="Paid by">NERC Copra Trading</SummaryRow>
          <SummaryRow label={`Paid to (${payee.toLowerCase()})`}>{supplierName || "Unknown"}</SummaryRow>
          {!isWalkin && <SummaryRow label="Payment batch">{batchReference(payment)}</SummaryRow>}
          <div className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-3"><span className="text-brown-light">Total payable</span><span className="font-bold text-green-dark">{peso(total)}</span></div>
          <SummaryRow label="Payment method">{method}</SummaryRow>
          <SummaryRow label={method === "Cheque" ? "Date released" : method === "Bank Transfer" ? "Transfer date" : "Payment date"}>{fmtDate(actualDate)}</SummaryRow>
          {method === "Cash" && <SummaryRow label="Received by">{f.received_by.trim()}</SummaryRow>}
          {method === "Cash" && <SummaryRow label="Receipt / voucher no.">{reference}</SummaryRow>}
          {method === "Cheque" && (
            <>
              <SummaryRow label="Cheque number">{reference}</SummaryRow>
              <SummaryRow label="Issuing bank">{f.issuing_bank.trim()}</SummaryRow>
              <SummaryRow label="Payee">{f.payee_name.trim()}</SummaryRow>
              <SummaryRow label="Cheque date">{fmtDate(f.cheque_date)}{postDated ? " (post-dated)" : ""}</SummaryRow>
              <SummaryRow label="Received by">{f.received_by.trim()}</SummaryRow>
            </>
          )}
          {method === "Bank Transfer" && (
            <>
              <SummaryRow label="Transaction reference">{reference}</SummaryRow>
              <SummaryRow label="Sending bank">{f.sending_bank.trim()}</SummaryRow>
              <SummaryRow label="Receiving bank">{f.receiving_bank.trim()}</SummaryRow>
              <SummaryRow label="Recipient account holder">{f.account_holder.trim()}</SummaryRow>
              <SummaryRow label="Recipient account">{`•••• ${f.account_last4}`}</SummaryRow>
            </>
          )}
          <SummaryRow className="md:col-span-2" label="Proof of payment">{proofFile ? (proofFile.name || "Captured photo") : ""}</SummaryRow>
          <SummaryRow className="md:col-span-2" label="Remarks">{f.remarks.trim()}</SummaryRow>
        </div>

        {conflict && (
          <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
            <p className="font-bold">Possible duplicate: this {method === "Cheque" ? "cheque number" : "transaction reference"} was already recorded{conflict.bank ? ` for ${conflict.bank}` : ""}
              {conflict.actual_payment_date ? ` on ${fmtDate(String(conflict.actual_payment_date).slice(0, 10))}` : ""}
              {conflict.amount_paid != null ? ` (${peso(conflict.amount_paid)})` : ""}.</p>
            <p>If this is a genuinely different payment, enter a justification to proceed. It will be recorded in the audit trail.</p>
            <textarea rows={2} value={justification} onChange={e => setJustification(e.target.value)} maxLength={500}
              placeholder="Justification (required, at least 10 characters)" className={inputClass} />
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-brown-dark">
          <input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} disabled={submitting}
            className="mt-0.5 h-4 w-4 shrink-0 accent-green-dark" />
          <span>I confirm that the payment has been made and that the information provided is accurate.</span>
        </label>

        {confirmError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <LuCircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {confirmError}
          </div>
        )}
      </ConfirmDialog>
    </div>,
    document.body,
  );
}
