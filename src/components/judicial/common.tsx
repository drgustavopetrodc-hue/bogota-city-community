"use client";

import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";
import { useCallback, useEffect, useState } from "react";

export type Notice = (type: "success" | "error", text: string) => void;

export async function judicialRequest<T>(
  url: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: { error?: string } & Record<string, unknown> = { error: undefined };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    if (response.ok) return {} as T;
  }
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la operación.");
  return data as T;
}

export function useJudicialData<T>(url: string, initial: T) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await judicialRequest<T>(url));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar los datos.");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, setData, loading, error, reload };
}

export function JudicialCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <header className="mb-5 border-b border-slate-100 pb-4">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </header>
      {children}
    </section>
  );
}

export function JudicialInput({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>
      <input
        {...props}
        className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 ${props.className ?? ""}`}
      />
    </label>
  );
}

export function JudicialTextarea({
  label,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>
      <textarea
        {...props}
        className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 ${props.className ?? ""}`}
      />
    </label>
  );
}

export function JudicialSelect({
  label,
  options,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>
      <select
        {...props}
        className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 ${props.className ?? ""}`}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

export function JudicialButton({
  children,
  variant = "primary",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
}) {
  const variantClass = {
    primary: "bg-blue-700 text-white hover:bg-blue-800",
    secondary: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
    danger: "bg-red-600 text-white hover:bg-red-700",
  }[variant];
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${variantClass} ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}

export function JudicialStatus({ children }: { children: string }) {
  const color =
    ["RECIBIDA", "PENDIENTE", "ABIERTA", "PROGRAMADA"].includes(children)
      ? "bg-blue-50 text-blue-700"
      : ["EN_REVISION", "EN_CURSO"].includes(children)
        ? "bg-amber-50 text-amber-700"
        : ["ARCHIVADA", "CERRADA", "REALIZADA", "ACEPTADA"].includes(children)
          ? "bg-emerald-50 text-emerald-700"
          : "bg-slate-100 text-slate-700";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${color}`}>{children.replaceAll("_", " ")}</span>;
}

export function JudicialFeedback({
  error,
  loading,
  empty,
}: {
  error: string | null;
  loading: boolean;
  empty?: boolean;
}) {
  if (error) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (loading) return <p className="text-sm text-slate-500">Cargando información…</p>;
  if (empty) return <p className="text-sm text-slate-500">No hay registros para mostrar.</p>;
  return null;
}

export function JudicialRecord({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-slate-900">{title}</h3>
          {detail && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{detail}</p>}
        </div>
        {children}
      </div>
    </article>
  );
}
