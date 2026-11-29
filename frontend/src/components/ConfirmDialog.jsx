import { createPortal } from "react-dom";
import { LuTriangleAlert } from "react-icons/lu";

// Presentational confirmation dialog. Callers own all state and side effects.
export default function ConfirmDialog({
  open, title, children, confirmLabel = "Confirm", cancelLabel = "Cancel",
  tone = "default", busy = false, prominentIcon = false, onConfirm, onCancel,
}) {
  if (!open) return null;
  const danger = tone === "danger";
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onCancel?.()} />
      <div role="alertdialog" aria-modal="true" aria-label={title}
        className="relative max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        {prominentIcon ? (
          <div className="mb-4 flex flex-col items-center text-center">
            <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100">
              <LuTriangleAlert className="h-9 w-9 text-amber-600" />
            </div>
            <h3 className="text-base font-bold text-brown-dark">{title}</h3>
          </div>
        ) : (
          <div className="mb-2 flex items-center gap-2">
            <LuTriangleAlert className={`h-5 w-5 shrink-0 ${danger ? "text-red-600" : "text-amber-600"}`} />
            <h3 className="text-base font-bold text-brown-dark">{title}</h3>
          </div>
        )}
        <div className="mb-5 space-y-2 text-sm text-brown-mid">{children}</div>
        <div className="flex gap-3">
          <button type="button" disabled={busy} onClick={onCancel}
            className="flex-1 rounded-xl border border-beige-dark py-2.5 text-sm font-semibold text-brown-mid hover:bg-beige disabled:opacity-60">
            {cancelLabel}
          </button>
          <button type="button" disabled={busy} onClick={onConfirm}
            className={`flex-1 rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-60 ${danger ? "bg-red-500 hover:bg-red-600" : "bg-green-dark hover:bg-green-dark/90"}`}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
