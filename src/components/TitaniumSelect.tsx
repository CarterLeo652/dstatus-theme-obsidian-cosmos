import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

interface TitaniumSelectProps<T extends string = string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  prefix?: string;
}

/**
 * Custom Machined Black-Titanium Dropdown Menu:
 * - Exact 32px height & 0.0px vertical alignment with search input and pill buttons
 * - Zero ugly native OS <select> popup or unstyled browser chevron
 * - Animated rotating chevron, active golden-amber checkmark, click-outside & Esc dismissal
 */
export function TitaniumSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  prefix,
}: TitaniumSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), 170);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const activeOpt = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={wrapRef} className={`ti-select-wrap ${open ? "is-open" : ""}`}>
      <button
        type="button"
        className="ti-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="ti-select-label">
          {prefix && <span className="ti-select-prefix">{prefix}</span>}
          <span>{activeOpt?.label ?? ""}</span>
        </span>
        <ChevronDown size={13} className="ti-select-chev" />
      </button>

      {mounted && (
        <div
          className={`ti-select-menu ${open ? "is-open" : "is-closing"}`}
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                className={`ti-select-item ${selected ? "is-selected" : ""}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {selected && <Check size={12} className="ti-select-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
