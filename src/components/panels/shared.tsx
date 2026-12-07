"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { copFormat, formatDate, panelFetch } from "@/lib/panelApi";
import type { PanelCitizenSummary, PanelProfile, PanelRecord } from "@/lib/types";

export type Notify = (type: "success" | "error", text: string) => void;

/** Carga el expediente de un ciudadano por NUIP. */
export function useProfile(notify: Notify) {
  const [profile, setProfile] = useState<PanelProfile | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (nuip: string) => {
      setLoading(true);
      try {
        const data = await panelFetch<{ citizen: PanelProfile }>(
          `/api/panel/citizen?nuip=${encodeURIComponent(nuip)}`,
        );
        setProfile(data.citizen);
      } catch (error) {
        notify("error", error instanceof Error ? error.message : "No se pudo cargar el ciudadano.");
      } finally {
        setLoading(false);
      }
    },
    [notify],
  );

  const refresh = useCallback(async () => {
    if (profile) await load(profile.nuip);
  }, [profile, load]);

  return { profile, loading, load, refresh, clear: () => setProfile(null) };
}

/** Ejecuta una acción mostrando aviso de éxito o error. Devuelve true si salió bien. */
export function useRunner(notify: Notify) {
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, okMessage: string) => {
    setBusy(true);
    try {
      await action();
      notify("success", okMessage);
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo completar la accion.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** Buscador de ciudadanos por NUIP, nombre o usuario de Roblox. */
export function CitizenPicker({ onSelect }: { onSelect: (nuip: string) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PanelCitizenSummary[]>([]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      panelFetch<{ results: PanelCitizenSummary[] }>(
        `/api/panel/citizen?q=${encodeURIComponent(query.trim())}`,
      )
        .then((data) => active && setResults(data.results))
        .catch(() => active && setResults([]));
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="glass p-5">
      <label className="block">
        <span className="label">Buscar ciudadano</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="NUIP, nombre o usuario de Roblox"
          className="input"
        />
      </label>
      {results.length > 0 && (
        <ul className="mt-3 divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
          {results.map((citizen) => (
            <li key={citizen.nuip}>
              <button
                type="button"
                onClick={() => {
                  onSelect(citizen.nuip);
                  setQuery("");
                  setResults([]);
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/5"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">
                    {citizen.nombres} {citizen.apellidos}
                  </span>
                  <span className="block truncate text-xs text-slate-400">@{citizen.robloxUsername}</span>
                </span>
                <span className="font-mono text-xs text-butter-300">{citizen.nuip}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProfileCard({ profile, showMoney = false }: { profile: PanelProfile; showMoney?: boolean }) {
  return (
    <div className="glass flex flex-wrap items-center gap-4 p-5">
      <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl border border-butter-300/30 bg-butter-300/10 font-display text-xl text-butter-200">
        {profile.robloxAvatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.robloxAvatarUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          profile.nombres.charAt(0)
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-lg font-semibold text-white">
          {profile.nombres} {profile.apellidos}
        </p>
        <p className="font-mono text-xs text-slate-400">
          C.C. {profile.nuip} · @{profile.robloxUsername}
        </p>
      </div>
      <div className="flex flex-wrap gap-3 text-right">
        <Stat label="Multas" value={`$ ${copFormat.format(profile.multas)}`} danger={profile.multas > 0} />
        {showMoney && profile.efectivo !== undefined && (
          <Stat label="Efectivo" value={`$ ${copFormat.format(profile.efectivo)}`} />
        )}
        {showMoney && profile.banco !== undefined && (
          <Stat label="Banco" value={`$ ${copFormat.format(profile.banco)}`} />
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="glass-soft px-3.5 py-2">
      <p className="text-[0.62rem] font-bold uppercase tracking-widest text-slate-400">{label}</p>
      <p className={`font-mono text-sm font-bold ${danger ? "text-red-300" : "text-white"}`}>{value}</p>
    </div>
  );
}

const BADGE: Record<string, string> = {
  ACTIVO: "bg-emerald-400/15 text-emerald-300",
  ACTIVA: "bg-emerald-400/15 text-emerald-300",
  PAGADO: "bg-sky-400/15 text-sky-300",
  VIGENTE: "bg-emerald-400/15 text-emerald-300",
  ABIERTO: "bg-sky-400/15 text-sky-300",
  SENTENCIADO: "bg-butter-300/15 text-butter-200",
  PENDIENTE: "bg-amber-400/15 text-amber-300",
  APROBADA: "bg-emerald-400/15 text-emerald-300",
  RECHAZADA: "bg-red-400/15 text-red-300",
  ANULADO: "bg-slate-400/15 text-slate-400",
  VENCIDA: "bg-slate-400/15 text-slate-400",
  REVOCADA: "bg-slate-400/15 text-slate-400",
  ARCHIVADO: "bg-slate-400/15 text-slate-400",
  BAJA: "bg-slate-400/15 text-slate-400",
  SUSPENDIDA: "bg-orange-400/15 text-orange-300",
  INMOVILIZADO: "bg-orange-400/15 text-orange-300",
  CANCELADA: "bg-red-400/15 text-red-300",
  CAPTURA: "bg-red-400/15 text-red-300",
};

export function Badge({ children }: { children: string }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-wider ${
        BADGE[children] ?? "bg-white/10 text-slate-300"
      }`}
    >
      {children}
    </span>
  );
}

export function RecordsList({
  records,
  onAnnul,
  onPay,
  busy = false,
}: {
  records: PanelRecord[];
  onAnnul?: (record: PanelRecord) => void;
  onPay?: (record: PanelRecord) => void;
  busy?: boolean;
}) {
  if (records.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-400">
        Sin registros.
      </p>
    );
  }
  return (
    <ul className="max-h-96 divide-y divide-white/5 overflow-y-auto pr-1">
      {records.map((record) => (
        <li key={record.id} className="flex items-start gap-3 py-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{record.tipo}</Badge>
              <Badge>{record.estado}</Badge>
              {record.monto > 0 && (
                <span className="font-mono text-xs font-bold text-red-300">
                  $ {copFormat.format(record.monto)}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-slate-200">{record.descripcion}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {record.emisor} · {formatDate(record.createdAt)}
            </p>
          </div>
          {(onPay && ["MULTA", "COMPARENDO", "SANCION"].includes(record.tipo) &&
            record.estado === "ACTIVO" && record.monto > 0) ||
          (onAnnul && record.estado === "ACTIVO") ? (
            <div className="flex shrink-0 flex-col gap-1">
              {onPay && ["MULTA", "COMPARENDO", "SANCION"].includes(record.tipo) &&
                record.estado === "ACTIVO" && record.monto > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPay(record)}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-400/10 disabled:opacity-60"
                  >
                    {busy ? "Procesando…" : "Pagar"}
                  </button>
                )}
              {onAnnul && record.estado === "ACTIVO" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAnnul(record)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-red-300 transition hover:bg-red-400/10 disabled:opacity-60"
                >
                  Anular
                </button>
              )}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function PanelCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="glass p-5 sm:p-6">
      <h2 className="mb-4 font-display text-lg font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}
