import { useId, useMemo, useRef, useState } from "react";
import { LuChevronDown } from "react-icons/lu";
import { PH_BANKS } from "../utils/phBanks";

const norm = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Searchable Philippine bank picker. Type to filter the list, pick with the
 * mouse or arrow keys + Enter. A bank that is not listed can be used as typed
 * ("Use ..." option), so older free-text values and small banks still work.
 */
export default function BankSelect({ value, onChange, disabled, required, className = "" }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const justChose = useRef(false);

  const q = norm(query);
  const matches = useMemo(() => (q ? PH_BANKS.filter(b => norm(b).includes(q)) : PH_BANKS), [q]);
  const typed = query.trim();
  const canUseTyped = typed.length > 0 && !PH_BANKS.some(b => norm(b) === q);
  const options = canUseTyped ? [...matches, { custom: typed }] : matches;

  function choose(opt) {
    justChose.current = true; // the blur below must not re-apply the typed text
    onChange(typeof opt === "string" ? opt : opt.custom);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  }

  function handleKeyDown(e) {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { setOpen(true); e.preventDefault(); return; }
    if (!open) return;
    if (e.key === "ArrowDown") { setActive(i => Math.min(i + 1, options.length - 1)); e.preventDefault(); }
    else if (e.key === "ArrowUp") { setActive(i => Math.max(i - 1, 0)); e.preventDefault(); }
    else if (e.key === "Enter") { if (options[active]) choose(options[active]); e.preventDefault(); }
    else if (e.key === "Escape") { setOpen(false); setQuery(""); e.stopPropagation(); }
  }

  function handleBlur() {
    if (justChose.current) { justChose.current = false; return; }
    // An exact match for a listed bank is accepted; anything else needs an explicit choice.
    const exact = q && PH_BANKS.find(b => norm(b) === q);
    if (exact) onChange(exact);
    setOpen(false);
    setQuery("");
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        required={required}
        disabled={disabled}
        maxLength={120}
        value={open ? query : value}
        placeholder={open && value ? value : "Search or select a bank"}
        onFocus={() => { setOpen(true); setQuery(""); setActive(0); }}
        onChange={e => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className={`${className} pr-10`}
      />
      <LuChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brown-light" />
      {open && (
        <ul id={listId} role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-beige-dark bg-white py-1 text-sm shadow-lg">
          {options.length === 0 && <li className="px-3.5 py-2 text-brown-light">No matching bank</li>}
          {options.map((opt, i) => {
            const label = typeof opt === "string" ? opt : `Use "${opt.custom}" (not listed)`;
            return (
              <li key={label} role="option" aria-selected={typeof opt === "string" && opt === value}
                onMouseDown={e => { e.preventDefault(); choose(opt); }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3.5 py-2 ${i === active ? "bg-green-pale text-green-dark" : "text-brown-dark"} ${typeof opt !== "string" ? "font-semibold" : ""}`}>
                {label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
