import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LuTruck, LuArrowLeft, LuUser,
  LuCalendar, LuScale, LuCircleAlert, LuCheck, LuPackage, LuFlag,
} from "react-icons/lu";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import ReportCorrectionModal from "../../components/ReportCorrectionModal";
import { manilaToday } from "../../utils/manilaDate";

function fmtKg(n) { return Number(n ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

export default function WalkinDeliveryForm() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    supplierName: "",
    deliveryDate: manilaToday(),
    weight: "",
    numSacks: "",
    condition: "Dry",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [reportingIssue, setReportingIssue] = useState(false);
  const [issueSaved, setIssueSaved] = useState(false);

  function set(field) {
    return e => setForm(f => ({ ...f, [field]: e.target.value }));
  }

  // ── Weight computation ─────────────────────────────────────────────────────
  // Entered weight IS the Gross Weight
  const grossWeight    = parseFloat(form.weight) || 0;
  const numSacks       = parseInt(form.numSacks, 10) || 0;
  const sacksDeduction = numSacks / 2;                                          // sacks ÷ 2 = bag weight
  const netWeight      = Math.max(grossWeight - sacksDeduction, 0);             // net after removing bags
  const wetDeduction   = form.condition === "Wet" ? grossWeight * 0.10 : 0;    // 10% of GROSS weight
  const finalWeight    = Math.max(netWeight - wetDeduction, 0);                 // final payable weight

  function handleReview(e) {
    e.preventDefault();
    setError("");

    if (!form.supplierName.trim()) { setError("Enter the supplier name."); return; }
    if (grossWeight <= 0)          { setError("Enter a valid weight."); return; }
    if (numSacks <= 0)             { setError("Enter the number of sacks."); return; }

    setReviewing(true);
  }

  async function saveDelivery() {
    setError("");

    setSubmitting(true);

    const { data: currentSpot, error: spotError } = await supabase
      .from("spot_price")
      .select("price_per_kg")
      .limit(1)
      .single();
    if (spotError || !currentSpot) {
      setError("Current spot price is unavailable. Try again.");
      setSubmitting(false);
      return;
    }
    const currentSpotPrice = Number(currentSpot.price_per_kg);

    // 1. Create walk-in supplier
    const { data: walkinSupplier, error: wsErr } = await supabase
      .from("walkin_suppliers")
      .insert({
        first_name: form.supplierName.trim().split(/\s+/)[0],
        last_name: form.supplierName.trim().split(/\s+/).slice(1).join(" ") || "-",
        recorded_by: user.id,
      })
      .select("walkin_supplier_id")
      .single();

    if (wsErr) {
      setError("Failed to save supplier details.");
      setSubmitting(false);
      return;
    }

    const computedAmount = Math.round(finalWeight * currentSpotPrice * 100) / 100;
    // Always today's Philippine date; the server enforces this as well.
    const deliveryDate = manilaToday();

    // 2. Create delivery — lock in spot price at submission time
    const { data: delivery, error: dErr } = await supabase
      .from("deliveries")
      .insert({
        delivery_source:      "Walkin",
        walkin_supplier_id:   walkinSupplier.walkin_supplier_id,
        delivery_date:        deliveryDate,
        weigher_id:           user.id,
        delivery_status:      "Accepted",
        walkin_spot_price_kg: currentSpotPrice,
        walkin_amount_paid:   computedAmount,
      })
      .select("delivery_id, batch_number")
      .single();

    if (dErr) {
      setError("Failed to create delivery record.");
      setSubmitting(false);
      return;
    }

    // 3. Create weighing record — gross = entered weight, tare = sacks deduction, net = final payable
    const { error: wrErr } = await supabase.from("weighing_records").insert({
      delivery_id:     delivery.delivery_id,
      weigher_id:      user.id,
      gross_weight_kg: grossWeight,
      tare_weight_kg:  sacksDeduction,
      net_weight_kg:   finalWeight,
      copra_condition: form.condition,
      num_sacks:       numSacks,
    });

    if (wrErr) {
      setError(`Delivery saved but weighing record failed: ${wrErr.message}`);
      setSubmitting(false);
      return;
    }

    // 4. Create inventory batch (Walk-in Holding)
    const { error: ibErr } = await supabase.from("inventory_batches").insert({
      delivery_id:   delivery.delivery_id,
      source_type:   "Walkin",
      batch_status:  "Walk-in Holding",
      weight_kg:     finalWeight,
      recorded_date: deliveryDate,
    });

    if (ibErr) {
      setError(`Delivery recorded but inventory batch failed: ${ibErr.message}. Please contact support.`);
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setReviewing(false);
    setSuccess({
      supplierName:    form.supplierName.trim(),
      grossWeight,
      numSacks,
      sacksDeduction,
      netWeight,
      condition:       form.condition,
      wetDeduction,
      finalWeight,
      deliveryId:      delivery.delivery_id,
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

  if (success) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="bg-white border border-beige-dark/40 rounded-xl p-8 text-center">
          <div className="w-16 h-16 bg-green-pale rounded-2xl flex items-center justify-center mx-auto mb-5">
            <LuCheck className="w-8 h-8 text-green-dark" />
          </div>
          <h2 className="text-xl font-bold text-brown-dark mb-2">Walk-in Delivery Recorded</h2>
          <p className="text-brown-light text-sm mb-5">
            <span className="font-semibold text-brown-dark">{success.supplierName}</span>:{" "}
            <span className="font-semibold text-green-dark">{fmtKg(success.finalWeight)} kg</span> final weight.
            Delivery accepted and added to inventory. No lab inspection required for Walk-in.
          </p>
          <div className="bg-beige rounded-xl px-4 py-3 text-left mb-6 text-sm space-y-1">
            <p className="text-brown-light text-xs font-semibold uppercase tracking-wide mb-2">Summary</p>
            <p className="text-brown-mid">Gross weight: <span className="font-semibold text-brown-dark">{fmtKg(success.grossWeight)} kg</span></p>
            <p className="text-brown-mid">No. of sacks: <span className="font-semibold text-brown-dark">{success.numSacks}</span></p>
            <p className="text-brown-mid">Sacks deduction: <span className="font-semibold text-red-600">−{fmtKg(success.sacksDeduction)} kg</span></p>
            <p className="text-brown-mid">Net weight: <span className="font-semibold text-brown-dark">{fmtKg(success.netWeight)} kg</span></p>
            <p className="text-brown-mid">Condition: <span className="font-semibold text-brown-dark">{success.condition}</span></p>
            {success.condition === "Wet" && (
              <p className="text-brown-mid">Wet deduction: <span className="font-semibold text-red-600">−{fmtKg(success.wetDeduction)} kg</span></p>
            )}
            <div className="border-t border-beige-dark mt-2 pt-2">
              <p className="text-brown-mid font-semibold">Final weight: <span className="font-bold text-green-dark">{fmtKg(success.finalWeight)} kg</span></p>
            </div>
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
            <button onClick={() => {
              setSuccess(null);
              setReviewing(false);
              setReportingIssue(false);
              setIssueSaved(false);
              setForm({ supplierName: "", deliveryDate: manilaToday(), weight: "", numSacks: "", condition: "Dry" });
            }}
              className="flex-1 py-2.5 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige transition-all">
              Record Another
            </button>
            <button onClick={() => navigate("/dashboard/weigher/history")}
              className="flex-1 py-2.5 rounded-xl bg-green-dark text-white font-semibold text-sm hover:bg-green-dark/90 transition-all">
              View History
            </button>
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

  const inputClass = `w-full min-w-0 max-w-full px-4 py-2.5 rounded-xl border border-beige-dark bg-white text-brown-dark text-sm
    placeholder-brown-light/50 focus:outline-none focus:ring-2 focus:ring-green-mid/30 focus:border-green-mid transition-all`;

  return (
    <div className="max-w-2xl min-w-0 mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate("/dashboard/weigher")} className="text-brown-light hover:text-brown-dark transition-colors">
          <LuArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-brown-dark">Walk-in Delivery</h1>
          <p className="text-brown-light text-sm mt-0.5">Record a cash delivery with no contract</p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 mb-5 text-sm">
          <LuCircleAlert className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      <form onSubmit={handleReview} className="space-y-5">
        {/* Supplier details */}
        <div className="min-w-0 bg-white border border-beige-dark/40 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-brown-dark mb-4 flex items-center gap-2">
            <LuUser className="w-4 h-4 text-brown-light" /> Supplier Information
          </h3>
          <div>
            <label className="block text-xs font-medium text-brown-dark mb-1.5">Supplier Name <span className="text-red-500">*</span></label>
            <input type="text" required value={form.supplierName} onChange={set("supplierName")} placeholder="Juan dela Cruz" className={inputClass} />
          </div>
        </div>

        {/* Delivery details */}
        <div className="min-w-0 bg-white border border-beige-dark/40 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-brown-dark mb-4 flex items-center gap-2">
            <LuTruck className="w-4 h-4 text-brown-light" /> Delivery Details
          </h3>
          <div>
            <label className="block text-xs font-medium text-brown-dark mb-1.5">
              <LuCalendar className="inline w-3 h-3 mr-1" /> Delivery Date <span className="text-red-500">*</span>
            </label>
            <input type="date" required readOnly value={form.deliveryDate} title="Deliveries are recorded under today's date" className={`${inputClass} h-[42px] appearance-none bg-beige/60 cursor-not-allowed`} />
          </div>
        </div>

        {/* Weighing */}
        <div className="min-w-0 bg-white border border-beige-dark/40 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-brown-dark mb-4 flex items-center gap-2">
            <LuScale className="w-4 h-4 text-brown-light" /> Weighing Record
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Row 1: weight + sacks */}
            <div className="min-w-0">
              <label className="block text-xs font-medium text-brown-dark mb-1.5">Gross Weight (kg) <span className="text-red-500">*</span></label>
              <input type="number" step="0.001" min="0.001" required value={form.weight} onChange={set("weight")} placeholder="0.000" className={inputClass} />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-brown-dark mb-1.5">
                <LuPackage className="inline w-3 h-3 mr-1" /> No. of Sacks <span className="text-red-500">*</span>
              </label>
              <input type="number" step="1" min="1" required value={form.numSacks} onChange={set("numSacks")} placeholder="0" className={inputClass} />
            </div>

            {/* Row 2: condition + computed breakdown */}
            <div className="min-w-0">
              <span className="block text-xs font-medium text-brown-dark mb-1.5">Condition <span className="text-red-500">*</span></span>
              <div className="flex items-center gap-4 h-10">
                {['Dry', 'Wet'].map(condition => (
                  <label key={condition} className="flex items-center gap-2 text-sm text-brown-mid cursor-pointer">
                    <input type="radio" name="condition" value={condition} checked={form.condition === condition} onChange={set("condition")} className="accent-green-dark" />
                    {condition}
                  </label>
                ))}
              </div>
            </div>

            {/* Computed breakdown (read-only) */}
            <div className="min-w-0 space-y-2">
              <div>
                <label className="block text-xs font-medium text-brown-dark mb-1.5">Net Weight (kg)</label>
                <div className={`${inputClass} bg-beige border-beige-dark text-brown-dark font-semibold`}>
                  {netWeight > 0 ? netWeight.toFixed(2) : "—"}
                </div>
              </div>
            </div>

            {/* Final weight — full width */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-brown-dark mb-1.5">Final Weight (kg)</label>
              <div className={`${inputClass} bg-green-pale border-green-mid/30 font-bold text-green-dark`}>
                {finalWeight > 0 ? finalWeight.toFixed(2) : "—"}
              </div>
            </div>

          </div>
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={() => navigate("/dashboard/weigher")}
            className="flex-1 py-3 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige transition-all">
            Cancel
          </button>
          <button type="submit" disabled={submitting}
            className="flex-1 py-3 rounded-xl bg-green-dark text-white font-bold text-sm
              hover:bg-green-dark/90 transition-all disabled:opacity-60">
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Saving…
              </span>
            ) : "Save Walk-in Delivery"}
          </button>
        </div>
      </form>

      {reviewing && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-brown-dark/40 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-card">
            <h3 className="text-lg font-bold text-brown-dark mb-1">Review Walk-in Delivery</h3>
            <p className="text-sm text-brown-light mb-4">Confirm these details before saving.</p>
            <div className="bg-beige rounded-xl p-4 text-sm space-y-2">
              <p className="text-brown-mid">Supplier: <span className="font-semibold text-brown-dark">{form.supplierName.trim()}</span></p>
              <p className="text-brown-mid">Delivery date: <span className="font-semibold text-brown-dark">{form.deliveryDate}</span></p>
              <p className="text-brown-mid">Gross weight: <span className="font-semibold text-brown-dark">{fmtKg(grossWeight)} kg</span></p>
              <p className="text-brown-mid">Sacks: <span className="font-semibold text-brown-dark">{numSacks}</span></p>
              <p className="text-brown-mid">Condition: <span className="font-semibold text-brown-dark">{form.condition}</span></p>
              <p className="text-brown-mid">Sacks deduction: <span className="font-semibold text-brown-dark">{fmtKg(sacksDeduction)} kg</span></p>
              <p className="text-brown-mid">Net weight: <span className="font-semibold text-brown-dark">{fmtKg(netWeight)} kg</span></p>
              {form.condition === "Wet" && <p className="text-brown-mid">Wet deduction: <span className="font-semibold text-brown-dark">{fmtKg(wetDeduction)} kg</span></p>}
              <p className="border-t border-beige-dark pt-2 text-brown-mid">Final weight: <span className="font-bold text-green-dark">{fmtKg(finalWeight)} kg</span></p>
            </div>
            <div className="flex gap-3 mt-5">
              <button type="button" onClick={() => setReviewing(false)} disabled={submitting}
                className="flex-1 py-2.5 rounded-xl border border-beige-dark text-brown-mid font-semibold text-sm hover:bg-beige disabled:opacity-60">
                Edit
              </button>
              <button type="button" onClick={saveDelivery} disabled={submitting}
                className="flex-1 py-2.5 rounded-xl bg-green-dark text-white font-semibold text-sm hover:bg-green-dark/90 disabled:opacity-60">
                {submitting ? "Saving…" : "Confirm & Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}