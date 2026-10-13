import { Loader2, X } from "lucide-react";

const btnBase =
  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap";

const btnVariants = {
  primary:
    "bg-brand-500 text-ink-950 hover:bg-brand-400 shadow-[0_0_0_1px_rgba(87,216,160,.35)]",
  outline:
    "bg-transparent text-slate-200 border border-ink-600 hover:border-ink-500 hover:bg-ink-800",
  ghost: "bg-transparent text-slate-300 hover:bg-ink-800 hover:text-white",
  danger: "bg-danger-400/15 text-danger-400 border border-danger-400/30 hover:bg-danger-400/25",
  subtle: "bg-ink-800 text-slate-300 hover:bg-ink-700",
};

export function Button({ variant = "outline", loading, children, className = "", ...props }) {
  return (
    <button className={`${btnBase} ${btnVariants[variant]} ${className}`} disabled={loading || props.disabled} {...props}>
      {loading && <Loader2 size={13} className="animate-spin" />}
      {children}
    </button>
  );
}

export function IconButton({ label, active, children, className = "", ...props }) {
  return (
    <button
      title={label}
      aria-label={label}
      className={`inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 transition-colors hover:bg-ink-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/50 disabled:opacity-40 ${
        active ? "bg-brand-500/15 text-brand-400" : ""
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({ tone = "slate", children, title }) {
  const tones = {
    slate: "bg-ink-700/70 text-slate-300",
    green: "bg-brand-500/15 text-brand-400",
    yellow: "bg-warn-400/15 text-warn-400",
    red: "bg-danger-400/15 text-danger-400",
    blue: "bg-info-400/15 text-info-400",
    purple: "bg-purple-500/15 text-purple-300",
  };
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Spinner({ size = 15 }) {
  return <Loader2 size={size} className="animate-spin text-brand-400" />;
}

export function Modal({ open, onClose, title, children, width = "max-w-3xl" }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`mt-10 w-full ${width} rounded-xl border border-ink-600 bg-ink-900 shadow-2xl`}>
        <div className="flex items-center justify-between border-b border-ink-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-white">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline justify-between text-[11px] font-medium text-slate-400">
        <span>{label}</span>
        {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function TextInput({ className = "", ...props }) {
  return (
    <input
      className={`w-full rounded-md border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-brand-500/60 focus:ring-1 focus:ring-brand-500/40 ${className}`}
      {...props}
    />
  );
}

export function Select({ className = "", ...props }) {
  return (
    <select
      className={`rounded-md border border-ink-600 bg-ink-850 px-2 py-1.5 text-xs text-slate-100 outline-none transition-colors focus:border-brand-500/60 ${className}`}
      {...props}
    />
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-4.5 w-8 shrink-0 rounded-full transition-colors ${checked ? "bg-brand-500" : "bg-ink-600"}`}
      style={{ height: 18, width: 34 }}
    >
      <span
        className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-transform ${checked ? "translate-x-[17px]" : "translate-x-0.5"}`}
        style={{ height: 14, width: 14 }}
      />
      {label && <span className="sr-only">{label}</span>}
    </button>
  );
}