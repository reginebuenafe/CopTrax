import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LuArrowLeft, LuScale, LuCircleAlert,
  LuCheck, LuCalendar, LuTruck, LuSearch, LuUser,
  LuFlag, LuTriangleAlert,
} from "react-icons/lu";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import ReportCorrectionModal from "../../components/ReportCorrectionModal";
import { manilaToday } from "../../utils/manilaDate";

function fmtKg(n) { return Number(n ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

export default function ContractualDeliveryForm() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [supplierQuery, setSupplierQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searching, setSearching] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const searchRef = useRef(null);

  const [form, setForm] = useState({
    deliveryDate: manilaToday(),
    truckPlate: "",
    grossWeight: "",
    tareWeight: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [reportingIssue, setReportingIssue] = useState(false);
  const [issueSaved, setIssueSaved] = useState(false);
  // Read-only server preview of the allocation (null = loading/unavailable).
  const [allocPreview, setAllocPreview] = useState(null);
  const previewReqRef = useRef(0); // ignores responses from superseded requests

  const gross = parseFloat(form.grossWeight) || 0;
  const tare = parseFloat(form.tareWeight) || 0;
  const net = gross > tare ? gross - tare : 0;

  const searchSuppliers = useCallback(async (q) => {
    if (q.trim().length < 2) { setSearchResults([]); return; }
    setSearching(true);
    const { data } = await supabase
      .from("users")
      .select("user_id, first_name, last_name, roles!inner(role_name)")
      .eq("account_status", "Active")
      .eq("roles.role_name", "Supplier")
      .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%`)
      .limit(10);
    setSearchResults(data ?? []);
    setShowDropdown(true);
    setSearching(false);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => searchSuppliers(supplierQuery), 300);
    return () => clearTimeout(timer);
  }, [supplierQuery, searchSuppliers]);

  useEffect(() => {
    function onClickOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) setShowDropdown(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function selectSupplier(supplier) {
    setSelectedSupplier(supplier);
    setSupplierQuery(`${supplier.first_name} ${supplier.last_name}`);
    setShowDropdown(false);
  }

  function set(field) {
    return e => setForm(current => ({ ...current, [field]: e.target.value }));
  }

  function validateForm() {
    if (!selectedSupplier) { setError("Search and select a supplier."); return false; }
    if (gross <= 0) { setError("Enter a valid gross weight."); return false; }
    if (tare < 0) { setError("Tare weight cannot be negative."); return false; }
    if (tare >= gross) { setError("Tare weight must be less than gross weight."); return false; }
    return true;
  }

  function handleReview(e) {
    e.preventDefault();
    setError("");
    if (!validateForm()) return;
    setAllocPreview(null);
    setReviewing(true);
    const reqId = ++previewReqRef.current;
    // Informational only: the preview never blocks saving, and the real
    // allocation is still made atomically by record_contractual_delivery().
    supabase.rpc("preview_contractual_delivery", {
      p_supplier_id: selectedSupplier.user_id,
      p_gross_kg: gross,
      p_tare_kg: tare,
    }).then(({ data, error: previewErr }) => {
      if (reqId === previewReqRef.current && !previewErr && data && !data.error) setAllocPreview(data);
    });
  }

  async function confirmSubmit() {
    setError("");
    setSubmitting(true);

    // Deliveries are always recorded under today's Philippine date; the server
    // enforces this regardless of what is sent.
    const deliveryDate = manilaToday();

    // The server RPC remains the sole source of truth for contract allocation.
    const { data: rpcData, error: rpcErr } = await supabase.rpc("record_contractual_delivery", {
      p_supplier_id: selectedSupplier.user_id,
      p_weigher_id: user.id,
      p_delivery_date: deliveryDate,
      p_truck_plate: form.truckPlate.trim() || "",
      p_gross_kg: gross,
      p_tare_kg: tare,
    });

    if (rpcErr) {
      setError("Failed to record delivery. Please try again.");
      setSubmitting(false);
      return;
    }
    if (rpcData?.error) {
      setError(rpcData.error);
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setReviewing(false);
    setSuccess({
      deliveryId: rpcData.delivery_id,
      supplierName: `${selectedSupplier.first_name} ${selectedSupplier.last_name}`,
      deliveryDate,
      grossWeight: gross,
      tareWeight: tare,
      netWeight: rpcData.net_kg ?? net,
    });
  }

  async function submitIssue({ note, photo1FileId, photo2FileId }) {
    const { error: reportError } = await supabase.from("delivery_issue_reports").insert({
      delivery_id: success.deliveryId,
      reported_by: user.id,
      issue_note: note,
      issue_type: "Weight Correction",
      evidence_photo_1_file_id: photo1FileId,
      evidence_photo_2_file_id: photo2FileId,
    });

    if (reportError) {
      throw new Error("Could not save the issue report. Please try again.");
    }

    setIssueSaved(true);
    setReportingIssue(false);
  }

  function resetForm() {
    setSuccess(null);
    setSelectedSupplier(null);
    setSupplierQuery("");
    setForm({ deliveryDate: manilaToday(), truckPlate: "", grossWeight: "", tareWeight: "" });
    setError("");
    setIssueSaved(false);
  }

  const inputClass = `w-full min-w-0 max-w-full px-4 py-2.5 rounded-xl border border-beige-dark bg-white text-brown-dark text-sm
    placeholder-brown-light/50 focus:outline-none focus:ring-2 focus:ring-green-mid/30 focus:border-green-mid transition-all`;

  const excessWarning = reviewing ? (() => {
            if (!allocPreview) return null;
            const net = Number(allocPreview.net_kg);
            const allocs = allocPreview.allocations ?? [];
            // Derived from the allocation rows so it works with or without the
            // optional per-contract list: when a delivery overflows its first
            // contract, that contract's allocated kg equals its remaining kg.
            const primaryAlloc = allocs[0]?.price_type === "Negotiated" ? allocs[0] : null;
            const primary = primaryAlloc
              ? { contract_number: primaryAlloc.contract_number, remaining_kg: allocPreview.contracts?.[0]?.remaining_kg ?? primaryAlloc.allocated_weight_kg }
              : null;
            const remainingKg = primary ? Number(primary.remaining_kg) : 0;
            const excessKg = primary ? Math.max(0, net - remainingKg) : net;
            if (allocs.length === 0 || excessKg <= 0.001) return null;

            const spot = allocs.find(a => a.price_type === "Spot");
            const nextContracts = allocs.filter(a => a.price_type === "Negotiated" && a.contract_number !== primary?.contract_number);
            let message;
            if (!primary) {
              message = "This supplier has no eligible active contract with remaining quantity. The entire delivery will be allocated at the current Spot Price.";
            } else if (nextContracts.length > 0 && spot) {
              message = "The excess exceeds the combined remaining quantity of all eligible active contracts. It will be allocated to the next contract(s) by earliest delivery deadline, and only the remaining excess will be allocated at the current Spot Price.";
            } else if (nextContracts.length > 0) {
              message = "The excess will be allocated to the supplier's next eligible active contract, following the existing contract allocation priority (earliest delivery deadline first).";
            } else {
              message = "The supplier has no other eligible active contract. The excess will be allocated at the current Spot Price.";
            }

            return (
              <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
                <div className="flex items-center gap-2 font-bold">
                  <LuTriangleAlert className="h-5 w-5 shrink-0 text-amber-600" />
                  Excess delivery detected
                </div>
                <p className="mt-2">{message}</p>

                <div className="mt-3 space-y-1.5 rounded-lg bg-white/70 p-3">
                  {primary && (
                    <div className="flex justify-between gap-3">
                      <span>Remaining contract quantity ({primary.contract_number})</span>
                      <span className="font-semibold">{fmtKg(remainingKg)} kg</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3">
                    <span>Entered delivery weight (net)</span>
                    <span className="font-semibold">{fmtKg(net)} kg</span>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-amber-200 pt-1.5">
                    <span className="font-semibold">Estimated excess</span>
                    <span className="font-bold text-amber-700">{fmtKg(excessKg)} kg</span>
                  </div>
                </div>

                <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-amber-700">Estimated allocation</p>
                <ul className="mt-1 space-y-1">
                  {allocs.map((a, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-3">
                      <span>
                        <span className={`mr-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${a.price_type === "Spot" ? "bg-amber-200 text-amber-900" : "bg-green-pale text-green-dark"}`}>
                          {a.price_type === "Spot" ? "Spot" : "Contract"}
                        </span>
                        {a.price_type === "Spot" ? "Spot Price" : a.contract_number}
                      </span>
                      <span className="whitespace-nowrap font-semibold">{fmtKg(a.allocated_weight_kg)} kg · ₱{fmtKg(a.price_per_kg)}/kg</span>
                    </li>
                  ))}
                </ul>

                <p className="mt-3 border-t border-amber-200 pt-2 text-xs">
                  Preliminary estimate based on the net weight entered. The final accepted weight is determined after laboratory testing and any applicable moisture deduction, and the actual allocation will be based on that final weight.
                </p>
              </div>
            );
          })() : null;

  if (success) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-beige-dark/40 rounded-xl p-8 text-center">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5 bg-green-pale">
            <LuCheck className="w-8 h-8 text-green-dark" />
          </div>
          <h2 className="text-xl font-bold text-brown-dark mb-2">Contractual Delivery Recorded</h2>
          <p className="text-brown-light text-sm mb-5">The delivery is recorded and awaiting laboratory inspection.</p>
          <div className="bg-beige rounded-xl px-4 py-3 text-left mb-6 text-sm space-y-1">
            <p className="text-brown-light text-xs font-semibold uppercase tracking-wide mb-2">Summary</p>
            <p className="text-brown-mid">Supplier: <span className="font-semibold text-brown-dark">{success.supplierName}</span></p>
            <p className="text-brown-mid">Delivery date: <span className="font-semibold text-brown-dark">{success.deliveryDate}</span></p>
            <p className="text-brown-mid">Gross weight: <span className="font-semibold text-brown-dark">{fmtKg(success.grossWeight)} kg</span></p>
            <p className="text-brown-mid">Tare weight: <span className="font-semibold text-brown-dark">{fmtKg(success.tareWeight)} kg</span></p>
            <p className="text-brown-mid">Net weight: <span className="font-semibold text-green-dark">{fmtKg(success.netWeight)} kg</span></p>
          </div>

          {issueSaved ? (
            <p className="text-sm text-green-dark mb-4">Issue report sent for Business Owner review.</p>
          ) : (
            <button type="button" onClick={() => setReportingIssue(true)}
              className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-red-700 hover:text-red-800">
              <LuFlag className="w-4 h-4" /> Report Issue
            </button>
          )}
          <div className="flex gap-3">
            <button onClick={resetForm} className="flex-1 py-2.5 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige transition-all">Record Another</button>
            <button onClick={() => navigate("/dashboard/weigher/history")} className="flex-1 py-2.5 rounded-xl bg-green-dark text-white font-semibold text-sm hover:bg-green-dark/90 transition-all">View History</button>
          </div>
        </div>

        {reportingIssue && (
          <ReportCorrectionModal
            title="Report Issue — Weight Correction"
            subtitle="This delivery reference is automatically linked. The recorded weight is not changed here — the Business Owner reviews your evidence and applies the correction."
            photo1Label="Photo of Correct Weight"
            photo1Hint="Evidence showing the correct weight from the weighing scale/display."
            photo2Label="Photo of Paper Receipt"
            photo2Hint="Paper receipt/slip showing the correct recorded weight."
            onClose={() => setReportingIssue(false)}
            onSubmit={submitIssue}
          />
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl min-w-0 mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate("/dashboard/weigher")} className="text-brown-light hover:text-brown-dark transition-colors"><LuArrowLeft className="w-5 h-5" /></button>
        <div>
          <h1 className="text-xl font-bold text-brown-dark">Contractual Delivery</h1>
          <p className="text-brown-light text-sm mt-0.5">Enter the delivery details for automatic system processing</p>
        </div>
      </div>

      {error && <div className="flex items-center gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 mb-5 text-sm"><LuCircleAlert className="w-4 h-4 shrink-0" /> {error}</div>}

      <form onSubmit={handleReview} className="space-y-5">
        <div className="min-w-0 bg-white border border-beige-dark/40 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-brown-dark mb-4 flex items-center gap-2"><LuUser className="w-4 h-4 text-brown-light" /> Search Supplier</h3>
          <div className="relative" ref={searchRef}>
            <LuSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brown-light pointer-events-none" />
            <input type="text" value={supplierQuery} onChange={e => {
              setSupplierQuery(e.target.value);
              if (selectedSupplier && e.target.value !== `${selectedSupplier.first_name} ${selectedSupplier.last_name}`) setSelectedSupplier(null);
            }} onFocus={() => { if (searchResults.length > 0) setShowDropdown(true); }} placeholder="Type supplier name…" className={`${inputClass} pl-10`} />
            {searching && <div className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-green-dark border-t-transparent rounded-full animate-spin" />}
            {showDropdown && searchResults.length > 0 && <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-white border border-beige-dark rounded-xl shadow-card overflow-hidden">
              {searchResults.map(s => <button key={s.user_id} type="button" onMouseDown={() => selectSupplier(s)} className="w-full text-left px-4 py-3 text-sm hover:bg-beige transition-colors border-b border-beige-dark/30 last:border-0"><span className="font-semibold text-brown-dark">{s.first_name} {s.last_name}</span></button>)}
            </div>}
          </div>
          {selectedSupplier && <p className="mt-3 text-sm text-green-dark font-semibold">Selected: {selectedSupplier.first_name} {selectedSupplier.last_name}</p>}
        </div>

        <div className="min-w-0 bg-white border border-beige-dark/40 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-brown-dark mb-4 flex items-center gap-2"><LuTruck className="w-4 h-4 text-brown-light" /> Delivery Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0"><label className="block text-xs font-medium text-brown-dark mb-1.5"><LuCalendar className="inline w-3 h-3 mr-1" /> Delivery Date <span className="text-red-500">*</span></label><input type="date" required readOnly value={form.deliveryDate} title="Deliveries are recorded under today's date" className={`${inputClass} h-[42px] appearance-none bg-beige/60 cursor-not-allowed`} /></div>
            <div className="min-w-0"><label className="block text-xs font-medium text-brown-dark mb-1.5">Truck Plate Number</label><input type="text" value={form.truckPlate} onChange={set("truckPlate")} placeholder="ABC 1234" className={inputClass} /></div>
          </div>
        </div>

        <div className="min-w-0 bg-white border border-beige-dark/40 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-brown-dark mb-4 flex items-center gap-2"><LuScale className="w-4 h-4 text-brown-light" /> Weighing Record</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="min-w-0"><label className="block text-xs font-medium text-brown-dark mb-1.5">Gross Weight (kg) <span className="text-red-500">*</span></label><input type="number" step="0.001" min="0.001" required value={form.grossWeight} onChange={set("grossWeight")} placeholder="0.000" className={inputClass} /></div>
            <div className="min-w-0"><label className="block text-xs font-medium text-brown-dark mb-1.5">Tare Weight (kg) <span className="text-red-500">*</span></label><input type="number" step="0.001" min="0" required value={form.tareWeight} onChange={set("tareWeight")} placeholder="0.000" className={inputClass} /></div>
            <div className="min-w-0"><label className="block text-xs font-medium text-brown-dark mb-1.5">Net Weight (kg)</label><div className={`${inputClass} bg-green-pale border-green-mid/30 font-bold text-green-dark`}>{net > 0 ? net.toFixed(2) : "—"}</div></div>
          </div>
          {form.tareWeight !== "" && form.grossWeight !== "" && tare >= gross && (
            <p className="mt-3 text-xs font-medium text-red-600 flex items-center gap-1.5"><LuCircleAlert className="w-3.5 h-3.5 shrink-0" /> Tare weight must be less than gross weight.</p>
          )}
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={() => navigate("/dashboard/weigher")} className="flex-1 py-3 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige transition-all">Cancel</button>
          <button type="submit" disabled={!selectedSupplier || net <= 0} className="flex-1 py-3 rounded-xl bg-green-dark text-white font-bold text-sm hover:bg-green-dark/90 transition-all disabled:opacity-60">Review Delivery</button>
        </div>
      </form>

      {reviewing && <div className="fixed inset-0 z-30 flex items-center justify-center bg-brown-dark/40 p-4">
        <div className={`w-full max-w-md max-h-[92vh] overflow-y-auto bg-white rounded-2xl p-6 shadow-card`}>
          <h3 className="text-lg font-bold text-brown-dark mb-1">Review Delivery</h3>
          <p className="text-sm text-brown-light mb-4">Confirm these weighing details before saving.</p>
          <div className={excessWarning ? "space-y-3" : ""}>
          <div className="bg-beige rounded-xl p-4 text-sm space-y-2">
            <p className="text-brown-mid">Supplier: <span className="font-semibold text-brown-dark">{selectedSupplier?.first_name} {selectedSupplier?.last_name}</span></p>
            <p className="text-brown-mid">Delivery date: <span className="font-semibold text-brown-dark">{form.deliveryDate}</span></p>
            <p className="text-brown-mid">Gross weight: <span className="font-semibold text-brown-dark">{fmtKg(gross)} kg</span></p>
            <p className="text-brown-mid">Tare weight: <span className="font-semibold text-brown-dark">{fmtKg(tare)} kg</span></p>
            <p className="text-brown-mid">Net weight: <span className="font-semibold text-green-dark">{fmtKg(net)} kg</span></p>
          </div>
          {excessWarning}
          </div>
          <div className="flex gap-3 mt-5">
            <button type="button" onClick={() => { previewReqRef.current++; setReviewing(false); }} disabled={submitting} className="flex-1 py-2.5 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige disabled:opacity-60">Edit</button>
            <button type="button" onClick={confirmSubmit} disabled={submitting} className="flex-1 py-2.5 rounded-xl bg-green-dark text-white font-semibold text-sm hover:bg-green-dark/90 disabled:opacity-60">{submitting ? "Saving…" : "Confirm & Submit"}</button>
          </div>
        </div>
      </div>}
    </div>
  );
}
