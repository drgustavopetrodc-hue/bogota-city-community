"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDate, panelFetch } from "@/lib/panelApi";
import type { AuditEntry } from "@/lib/types";
import { FormField } from "../ui";
import { CitizenPicker, PanelCard, ProfileCard, useProfile, useRunner, type Notify } from "./shared";

type Stats = { citizens: number; activeRecords: number; openCases: number; vehicles: number };

export default function AdminPanel({ notify }: { notify: Notify }) {
  const { profile, load, refresh } = useProfile(notify);
  const { busy, run } = useRunner(notify);
  const [stats, setStats] = useState<Stats | null>(null);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [values, setValues] = useState({ efectivo: "", banco: "", multas: "" });

  const loadOverview = useCallback(async () => {
    try {
      const data = await panelFetch<{ stats: Stats; logs: AuditEntry[] }>("/api/panel/admin");
      setStats(data.stats);
      setLogs(data.logs);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo cargar el panel.");
    }
  }, [notify]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (profile) {
      setValues({
        efectivo: String(profile.efectivo ?? 0),
        banco: String(profile.banco ?? 0),
        multas: String(profile.multas),
      });
    }
  }, [profile]);

  const save = async () => {
    if (!profile) return;
    const ok = await run(
      () =>
        panelFetch("/api/panel/admin", {
          method: "POST",
          body: {
            nuip: profile.nuip,
            efectivo: Number(values.efectivo),
            banco: Number(values.banco),
            multas: Number(values.multas),
          },
        }),
      "Saldos actualizados.",
    );
    if (ok) {
      await refresh();
      await loadOverview();
    }
  };

  const tiles = stats
    ? [
        ["Ciudadanos", stats.citizens],
        ["Registros activos", stats.activeRecords],
        ["Casos abiertos", stats.openCases],
        ["Vehículos", stats.vehicles],
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map(([label, value]) => (
          <div key={label} className="glass p-5">
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-slate-400">{label}</p>
            <p className="mt-2 font-display text-3xl font-semibold text-butter-300">{value}</p>
          </div>
        ))}
      </div>

      <CitizenPicker onSelect={load} />
      {profile && (
        <>
          <ProfileCard profile={profile} showMoney />
          <PanelCard title="Ajustar saldos y multas">
            <form
              className="grid gap-4 sm:grid-cols-3"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <FormField label="Efectivo" value={values.efectivo} onChange={(value) => setValues({ ...values, efectivo: value })} mono inputMode="numeric" required />
              <FormField label="Banco" value={values.banco} onChange={(value) => setValues({ ...values, banco: value })} mono inputMode="numeric" required />
              <FormField label="Multas" value={values.multas} onChange={(value) => setValues({ ...values, multas: value })} mono inputMode="numeric" required />
              <button type="submit" disabled={busy} className="btn-primary sm:col-span-3">Guardar cambios</button>
            </form>
          </PanelCard>
        </>
      )}

      <PanelCard title="Registro de actividad">
        {logs.length === 0 ? (
          <p className="text-sm text-slate-400">Sin actividad todavía.</p>
        ) : (
          <ul className="max-h-96 divide-y divide-white/5 overflow-y-auto pr-1">
            {logs.map((log) => (
              <li key={log.id} className="py-3">
                <p className="text-sm text-slate-200">
                  <span className="mr-2 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.65rem] text-butter-300">{log.accion}</span>
                  {log.detalle}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{log.actor} · {formatDate(log.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
      <p className="text-xs text-slate-500">
        Los accesos a cada panel se controlan con los roles del servidor de Discord.
      </p>
    </div>
  );
}
