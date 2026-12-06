import type { ReactNode } from "react";
import type { Message } from "@/lib/types";
import { CheckIcon } from "./icons";

export function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
        {title}
      </h1>
      {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">{description}</p>}
    </div>
  );
}

export function FormField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  required = false,
  mono = false,
  inputMode,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  mono?: boolean;
  inputMode?: "numeric" | "decimal" | "text";
  maxLength?: number;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input
        type={type}
        required={required}
        value={value}
        inputMode={inputMode}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={`input ${mono ? "font-mono" : ""}`}
      />
    </label>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="input">
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-ink-900">
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Pantalla/estado vacío con una acción opcional */
export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="glass flex flex-col items-center px-6 py-14 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl border border-butter-300/30 bg-butter-300/10 text-2xl text-butter-300">
        {icon}
      </span>
      <h2 className="mt-5 font-display text-xl font-semibold text-white">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Toast({ message }: { message: Message | null }) {
  if (!message) return null;
  const ok = message.type === "success";
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-24 right-4 z-50 flex max-w-sm animate-toast items-start gap-3 rounded-2xl border bg-ink-900/95 px-4 py-3 text-sm shadow-2xl backdrop-blur-xl sm:bottom-6 sm:right-6 ${
        ok ? "border-emerald-400/40 text-emerald-200" : "border-red-400/40 text-red-200"
      }`}
    >
      <span
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs ${
          ok ? "bg-emerald-400/20 text-emerald-300" : "bg-red-400/20 text-red-300"
        }`}
      >
        {ok ? <CheckIcon /> : "!"}
      </span>
      <span>{message.text}</span>
    </div>
  );
}
