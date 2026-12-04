import { useEffect, useRef, useState, useCallback } from "react";
import {
  LuFlaskConical, LuTruck, LuFileText, LuCheck, LuX,
  LuCircleAlert, LuArrowLeft, LuDroplets, LuFlag,
} from "react-icons/lu";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import ReportCorrectionModal from "../../components/ReportCorrectionModal";

function fmtKg(n) { return Number(n ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

export default function InspectionQueuePage() {
  const { user } = useAuth();
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null); // delivery being inspected
  const [moisture, setMoisture] = useState("");
  const [preview, setPreview] = useState(null);  // { discountValue, result }
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const lookupReqRef = useRef(0);       // only the latest request may update the assessment
  const lookupTimerRef = useRef(null);  // debounce
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [reportingIssue, setReportingIssue] = useState(false);
  const [issueSaved, setIssueSaved] = useState(false);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    const { data, error: queueError } = await supabase
      .from("deliveries")
      .select(`
        delivery_id, delivery_source, delivery_date, delivery_status, created_at, batch_number,
        supplier:supplier_id(user_id, first_name, last_name, phone),
        contract:contract_id(contract_number),
        delivery_allocations(contract_id, contract:contract_id(contract_number)),
        walkin_supplier:walkin_supplier_id(first_name, last_name),
        weighing_records(net_weight_kg)
      `)
      .eq("delivery_status", "Weighed")
      .eq("delivery_source", "Contract-based")
      .order("created_at", { ascending: false })
      .order("delivery_id", { ascending: false });

    if (queueError) {
      // Don't silently show "queue is empty" when the fetch actually failed
      // (e.g. an RLS policy denying access) — surface it instead.
      console.error("Failed to load inspection queue:", queueError);
      setError("Could not load the inspection queue. Please refresh or contact support.");
    }

    setDeliveries(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { (async () => { await fetchQueue(); })(); }, [fetchQueue]);

  // Cancels any pending or in-flight lookup so a late response can never
  // update the assessment for a different value or delivery.
  const invalidateLookup = useCallback(() => {
    clearTimeout(lookupTimerRef.current);
    lookupReqRef.current += 1;
    setLookingUp(false);
    setLookupError("");
  }, []);

  useEffect(() => () => clearTimeout(lookupTimerRef.current), []);

  // The PCA table is only ever read through assess_moisture(), the same
  // database function that validates the saved result.
  async function runLookup(mc, reqId) {
    setLookingUp(true);
    setLookupError("");
    const { data, error: rpcError } = await supabase.rpc("assess_moisture", { p_mc: mc });
    if (reqId !== lookupReqRef.current) return; // a newer value replaced this lookup
    setLookingUp(false);
    if (rpcError || !data) {
      setPreview(null);
      setLookupError("The PCA table could not be checked. Please retry.");
      return;
    }
    if (!data.ok) {
      setPreview(null);
      setLookupError(data.error ?? "The PCA table could not be checked. Please retry.");
      return;
    }
    setPreview({ result: data.result, discountValue: data.discount_value, discountId: data.discount_id });
  }

  function handleMoistureChange(val) {
    invalidateLookup();
    const reqId = lookupReqRef.current;
    setMoisture(val);
    setPreview(null); // an older result is never kept for a changed value
    setError("");
    if (val === "") return;

    const mc = Number(val);
    if (!Number.isFinite(mc) || mc < 0 || mc > 100) {
      setLookupError("Enter a valid moisture content between 0 and 100 cc.");
      return;
    }
    // Fixed business rules, identical to the database function.
    if (mc > 20.2) { setPreview({ result: "Rejected", discountValue: null }); return; }
    if (mc < 5.0)  { setPreview({ result: "Accepted", discountValue: 0.0 }); return; }

    setLookingUp(true);
    lookupTimerRef.current = setTimeout(() => runLookup(mc, reqId), 300);
  }

  function retryLookup() {
    const mc = Number(moisture);
    if (moisture === "" || !Number.isFinite(mc)) return;
    const reqId = ++lookupReqRef.current;
    runLookup(mc, reqId);
  }

  // Step 1: validate and open the confirmation modal (no DB writes yet)
  function openConfirmModal(e) {
    e.preventDefault();
    setError("");

    const mc = parseFloat(moisture);
    if (!Number.isFinite(mc) || mc < 0) { setError("Enter a valid moisture content cc."); return; }
    if (lookingUp) { setError("The moisture lookup is still in progress."); return; }
    if (lookupError || !preview) { setError(lookupError || "The moisture assessment is not available. Retry the lookup."); return; }

    setShowConfirmModal(true);
  }

  // Step 2: user confirmed in the modal — now actually submit
  async function confirmSubmit() {
    setError("");
    setSubmitting(true);

    const mc = parseFloat(moisture);

    // One atomic server call: inspection, quality result, delivery status and
    // (for accepted copra) the inventory batch commit together or not at all.
    // The server recomputes the result and deduction from the PCA table, so the
    // preview above is only a display aid.
    const { data: assessment, error: rpcErr } = await supabase.rpc("submit_lab_assessment", {
      p_delivery_id: selected.delivery_id,
      p_moisture: mc,
    });

    if (rpcErr || !assessment?.ok) {
      if (rpcErr) console.error("Failed to submit lab assessment:", rpcErr);
      setError(assessment?.error || "Failed to submit quality assessment. Please try again.");
      setSubmitting(false);
      setShowConfirmModal(false);
      return;
    }

    setSubmitting(false);
    setShowConfirmModal(false);
    setSuccess({
      result: assessment.result,
      moisture: assessment.moisture ?? mc,
      discount: assessment.discount_value ?? preview.discountValue,
      supplierName: getSupplierName(selected),
      netKg: selected.weighing_records?.[0]?.net_weight_kg,
    });
  }

  function getSupplierName(d) {
    return d.delivery_source === "Walkin"
      ? `${d.walkin_supplier?.first_name ?? ""} ${d.walkin_supplier?.last_name ?? ""}`.trim()
      : `${d.supplier?.first_name ?? ""} ${d.supplier?.last_name ?? ""}`.trim();
  }

  function resetInspection() {
    invalidateLookup();
    setSelected(null);
    setMoisture("");
    setPreview(null);
    setError("");
    setSuccess(null);
    setReportingIssue(false);
    setIssueSaved(false);
    fetchQueue();
  }

  async function submitIssueReport({ note, photo1FileId, photo2FileId }) {
    const { error: reportError } = await supabase.from("delivery_issue_reports").insert({
      delivery_id: selected.delivery_id,
      reported_by: user.id,
      issue_note: note,
      issue_type: "MC Correction",
      evidence_photo_1_file_id: photo1FileId,
      evidence_photo_2_file_id: photo2FileId,
    });

    if (reportError) {
      throw new Error("Could not save the issue report. Please try again.");
    }

    setIssueSaved(true);
    setReportingIssue(false);
  }

  // ── Success screen ───────────────────────────────────────────
  if (success) {
    return (
      <div className="min-h-[calc(100vh-137px)] flex items-center justify-center">
        <div className="max-w-md w-full mx-auto">
          <div className="bg-white border border-beige-dark/40 rounded-xl p-8 text-center">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5 ${
              success.result === "Accepted" ? "bg-green-pale" : "bg-red-50"
            }`}>
              {success.result === "Accepted"
                ? <LuCheck className="w-8 h-8 text-green-dark" />
                : <LuX className="w-8 h-8 text-red-500" />
              }
            </div>
            <h2 className="text-xl font-bold text-brown-dark mb-2">
              {success.result === "Accepted" ? "Quality Assessment Submitted" : "Quality Assessment Failed"}
            </h2>
            <p className="text-brown-light text-sm mb-5">
              <span className="font-semibold text-brown-dark">{success.supplierName}</span> ·{" "}
              Moisture: <span className="font-semibold text-brown-dark">{success.moisture}cc</span>
            </p>

            {success.result !== "Accepted" && (
              <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 text-sm text-red-700 mb-6">
                Moisture content {success.moisture}cc exceeds 20.2cc. This delivery is automatically rejected. No payment will be processed.
              </div>
            )}

            <button onClick={resetInspection}
              className="w-full py-3 rounded-xl bg-green-dark text-white font-bold text-sm hover:bg-green-dark/90 transition-all">
              Back to Queue
            </button>
            {issueSaved ? (
              <p className="text-sm text-green-dark text-center mt-4">Issue report sent for Business Owner review.</p>
            ) : (
              <button type="button" onClick={() => setReportingIssue(true)}
                className="w-full mt-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-red-700 hover:text-red-800">
                <LuFlag className="w-4 h-4" /> Report Issue
              </button>
            )}
          </div>
        </div>

        {reportingIssue && (
          <ReportCorrectionModal
            title="Report Issue — MC Correction"
            subtitle="This delivery reference is automatically linked. The recorded moisture content is not changed here — the Business Owner reviews your evidence and applies the correction."
            photo1Label="Photo of Apparatus Reading"
            photo1Hint="Evidence showing the correct moisture content reading from the apparatus."
            photo2Label="Photo of Paper Receipt"
            photo2Hint="Paper receipt/slip showing the correct MC."
            onClose={() => setReportingIssue(false)}
            onSubmit={submitIssueReport}
          />
        )}
      </div>
    );
  }

  // ── Inspection form ──────────────────────────────────────────
  if (selected) {
    const mc = parseFloat(moisture);

    return (
      <div className="max-w-lg mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => { invalidateLookup(); setSelected(null); setMoisture(""); setPreview(null); setError(""); }}
            className="text-brown-light hover:text-brown-dark transition-colors">
            <LuArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-brown-dark">Quality Inspection</h1>
            <p className="text-brown-light text-sm mt-0.5">{getSupplierName(selected)}</p>
          </div>
        </div>

        {/* Delivery summary — single row layout, uppercase tracked labels */}
        <div className="bg-white border border-beige-dark/40 rounded-xl p-5 mb-5">
          <p className="text-[10px] text-brown-light font-semibold uppercase tracking-widest mb-4">Delivery Info</p>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-[10px] text-brown-light uppercase tracking-widest mb-1">Supplier</p>
              <p className="font-bold text-brown-dark truncate">{getSupplierName(selected)}</p>
            </div>
            <div>
              <p className="text-[10px] text-brown-light uppercase tracking-widest mb-1">Delivery Date</p>
              <p className="font-bold text-brown-dark">
                {new Date(selected.delivery_date).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 mb-4 text-sm">
            <LuCircleAlert className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        <form onSubmit={openConfirmModal} className="space-y-4">
          {/* Moisture input */}
          <div className="bg-white border border-beige-dark/40 rounded-xl p-5">
            <label className="flex items-center gap-2 text-sm font-semibold text-brown-dark mb-3">
              <LuDroplets className="w-4 h-4 text-blue-400" /> Moisture Content (cc)
            </label>
            <div className="relative">
              <input
                type="number" step="0.1" min="0" max="100" required
                value={moisture}
                onChange={e => handleMoistureChange(e.target.value)}
                placeholder="e.g. 12.5"
                className="w-full px-4 py-3 rounded-xl border border-beige-dark bg-white text-brown-dark text-lg font-bold
                  placeholder-brown-light/40 focus:outline-none focus:ring-2 focus:ring-green-mid/30 focus:border-green-mid transition-all"
              />
              {lookingUp && (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                  <div className="w-4 h-4 border-2 border-green-dark border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
            {lookupError && (
              <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <span>{lookupError}</span>
                {Number.isFinite(Number(moisture)) && moisture !== "" && Number(moisture) >= 0 && Number(moisture) <= 100 && (
                  <button type="button" onClick={retryLookup} className="shrink-0 font-bold underline">Retry</button>
                )}
              </div>
            )}
          </div>

          {/* Note: the live Accepted/Rejected preview box was removed from here.
              The result is now shown for review inside the confirmation modal instead. */}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={() => { invalidateLookup(); setSelected(null); setMoisture(""); setPreview(null); setError(""); }}
              className="flex-1 py-3 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige transition-all">
              Cancel
            </button>
            <button type="submit" disabled={submitting || !preview || lookingUp || Boolean(lookupError)}
              className="flex-1 py-3 rounded-xl font-bold text-sm text-white bg-green-dark hover:bg-green-dark/90 transition-all disabled:opacity-60">
              Review &amp; Submit
            </button>
          </div>
        </form>

        {/* ── Confirmation modal ────────────────────────────────── */}
        {showConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !submitting && setShowConfirmModal(false)} />

            <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
              <div className="flex items-center gap-2 mb-1">
                <LuCircleAlert className="w-5 h-5 text-brown-mid" />
                <h3 className="text-base font-bold text-brown-dark">Review Your Input</h3>
              </div>
              <p className="text-brown-light text-xs mb-4">
                Please make sure the details below are correct before submitting. This cannot be undone.
              </p>

              <div className="bg-beige rounded-xl p-4 text-sm space-y-2 mb-5">
                <div className="flex justify-between">
                  <span className="text-brown-light">Supplier</span>
                  <span className="font-semibold text-brown-dark">{getSupplierName(selected)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brown-light">Moisture Content</span>
                  <span className="font-semibold text-brown-dark">{mc}cc</span>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2 mb-4 text-xs">
                  <LuCircleAlert className="w-4 h-4 shrink-0" /> {error}
                </div>
              )}

              <div className="flex gap-3">
                <button type="button" disabled={submitting} onClick={() => setShowConfirmModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige transition-all disabled:opacity-60">
                  Go Back
                </button>
                <button type="button" disabled={submitting} onClick={confirmSubmit}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-sm text-white transition-all disabled:opacity-60
                    ${preview?.result === "Rejected" ? "bg-red-500 hover:bg-red-600" : "bg-green-dark hover:bg-green-dark/90"}`}>
                  {submitting ? (
                    <span className="flex items-center justify-center gap-2 whitespace-nowrap">
                      <span className="w-4 h-4 shrink-0 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Submitting…
                    </span>
                  ) : "Confirm"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Queue list ───────────────────────────────────────────────
  return (
    <div className="pt-6">
      <div className="flex items-center gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-brown-dark">Inspection Queue</h1>
          <p className="text-brown-light text-sm mt-0.5">Deliveries awaiting quality inspection</p>
        </div>
        {!loading && deliveries.length > 0 && (
          <span className="ml-auto text-xs bg-amber-50 text-amber-700 font-semibold px-3 py-1.5 rounded-full border border-amber-200">
            {deliveries.length} pending
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 mb-5 text-sm">
          <LuCircleAlert className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-card border border-beige-dark/20 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-7 h-7 border-3 border-green-dark border-t-transparent rounded-full animate-spin" />
          </div>
        ) : deliveries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center px-4">
            <div className="w-14 h-14 bg-beige rounded-2xl flex items-center justify-center mb-4">
              <LuFlaskConical className="w-7 h-7 text-brown-light" />
            </div>
            <p className="text-brown-dark font-semibold">{error ? "Couldn't load queue" : "Queue is empty"}</p>
            <p className="text-brown-light text-sm mt-1">{error ? "See the error above and try refreshing." : "No deliveries awaiting inspection right now."}</p>
          </div>
        ) : (
          <ul className="divide-y divide-beige-dark/20">
            {deliveries.map(d => {
              const supplierName = getSupplierName(d);
              const netKg = d.weighing_records?.[0]?.net_weight_kg;
              return (
                <li key={d.delivery_id}>
                  <button
                    onClick={() => {
                      invalidateLookup();
                      setSelected(d);
                      setMoisture("");
                      setPreview(null);
                      setError("");
                      setReportingIssue(false);
                      setIssueSaved(false);
                    }}
                    className="w-full flex items-center gap-4 px-5 py-4 hover:bg-beige/40 transition-colors text-left"
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      d.delivery_source === "Walkin" ? "bg-orange-50" : "bg-green-pale"
                    }`}>
                      {d.delivery_source === "Walkin"
                        ? <LuTruck className="w-5 h-5 text-orange-500" />
                        : <LuFileText className="w-5 h-5 text-green-dark" />
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-brown-dark text-sm">{supplierName || "—"}</p>
                      </div>
                      <div className="flex items-center gap-3 mt-0.5">
                        <p className="text-brown-light text-xs">
                          {new Date(d.delivery_date).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
                        </p>
                        {netKg && (
                          <p className="text-brown-light text-xs">· {fmtKg(netKg)} kg net</p>
                        )}
                        {d.contract?.contract_number && (
                          <p className="text-brown-light text-xs">· {d.contract.contract_number}</p>
                        )}
                      </div>
                    </div>
                    <div className="text-purple-400 shrink-0">
                      <LuFlaskConical className="w-5 h-5" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
