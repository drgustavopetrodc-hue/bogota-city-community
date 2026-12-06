"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDate, panelFetch } from "@/lib/panelApi";
import type { PanelCase, PanelRecord } from "@/lib/types";
import { FormField } from "../ui";
import { Badge, CitizenPicker, PanelCard, ProfileCard, RecordsList, useProfile, useRunner, type Notify } from "./shared";

export default function CortePanel({ notify }: { notify: Notify }) {
  const { profile, load, refresh } = useProfile(notify);
  const { busy, run } = useRunner(notify);
  const [cases, setCases] = useState<PanelCase[]>([]);
  const [newCase, setNewCase] = useState({ nuip: "", titulo: "", descripcion: "" });
  const [sanction, setSanction] = useState({ descripcion: "", monto: "" });
  const [verdicts, setVerdicts] = useState<Record<string, string>>({});

  const loadCases = useCallback(async () => {
    try {
      const data = await panelFetch<{ cases: PanelCase[] }>("/api/panel/cases");
      setCases(data.cases);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudieron cargar los casos.");
    }
  }, [notify]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  const createCase = async () => {
    const ok = await run(
      () => panelFetch("/api/panel/cases", { method: "POST", body: newCase }),
      "Caso radicado.",
    );
    if (ok) {
      setNewCase({ nuip: "", titulo: "", descripcion: "" });
      await loadCases();
    }
  };

  const updateCase = async (id: string, estado: string) => {
    const ok = await run(
      () => panelFetch("/api/panel/cases", { method: "PATCH", body: { id, estado, sentencia: verdicts[id] ?? "" } }),
      "Caso actualizado.",
    );
    if (ok) await loadCases();
  };

  const addSanction = async () => {
    if (!profile) return;
    const ok = await run(
      () =>
        panelFetch("/api/panel/records", {
          method: "POST",
          body: { nuip: profile.nuip, tipo: "SANCION", descripcion: sanction.descripcion, monto: Number(sanction.monto) },
        }),
      "Sanción impuesta.",
    );
    if (ok) {
      setSanction({ descripcion: "", monto: "" });
      await refresh();
    }
  };

  const annul = async (record: PanelRecord) => {
    const ok = await run(
      () => panelFetch("/api/panel/records", { method: "PATCH", body: { id: record.id } }),
      "Registro anulado; la multa fue descontada.",
    );
    if (ok) await refresh();
  };

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_1fr]">
        <PanelCard title="Radicar caso">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void createCase();
            }}
          >
            <FormField label="NUIP del implicado (opcional)" value={newCase.nuip} onChange={(value) => setNewCase({ ...newCase, nuip: value })} mono inputMode="numeric" />
            <FormField label="Título" value={newCase.titulo} onChange={(value) => setNewCase({ ...newCase, titulo: value })} required maxLength={120} />
            <label className="block">
              <span className="label">Descripción</span>
              <textarea
                required
                rows={4}
                maxLength={1000}
                value={newCase.descripcion}
                onChange={(event) => setNewCase({ ...newCase, descripcion: event.target.value })}
                className="input resize-y"
              />
            </label>
            <button type="submit" disabled={busy} className="btn-primary w-full">Radicar</button>
          </form>
        </PanelCard>

        <PanelCard title="Casos">
          {cases.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-400">Aún no hay casos.</p>
          ) : (
            <ul className="max-h-[32rem] space-y-3 overflow-y-auto pr-1">
              {cases.map((item) => (
                <li key={item.id} className="glass-soft p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-butter-300">{item.radicado}</span>
                    <Badge>{item.estado}</Badge>
                  </div>
                  <p className="mt-2 font-semibold text-white">{item.titulo}</p>
                  <p className="mt-1 text-sm text-slate-300">{item.descripcion}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.citizen ? `${item.citizen.nombres} ${item.citizen.apellidos} (C.C. ${item.citizen.nuip}) · ` : ""}
                    {item.emisor} · {formatDate(item.createdAt)}
                  </p>
                  {item.sentencia && (
                    <p className="mt-2 rounded-lg border border-butter-300/20 bg-butter-300/5 px-3 py-2 text-sm text-butter-100">
                      <b>Sentencia:</b> {item.sentencia}
                    </p>
                  )}
                  {item.estado === "ABIERTO" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <input
                        placeholder="Texto de la sentencia"
                        value={verdicts[item.id] ?? ""}
                        onChange={(event) => setVerdicts({ ...verdicts, [item.id]: event.target.value })}
                        className="input !mt-0 min-w-0 flex-1"
                      />
                      <button type="button" disabled={busy} onClick={() => updateCase(item.id, "SENTENCIADO")} className="btn-primary !px-3 !py-2">Sentenciar</button>
                      <button type="button" disabled={busy} onClick={() => updateCase(item.id, "ARCHIVADO")} className="btn-ghost !px-3 !py-2">Archivar</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </PanelCard>
      </div>

      <CitizenPicker onSelect={load} />
      {profile && (
        <>
          <ProfileCard profile={profile} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <PanelCard title="Imponer sanción judicial">
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void addSanction();
                }}
              >
                <FormField label="Motivo" value={sanction.descripcion} onChange={(value) => setSanction({ ...sanction, descripcion: value })} required maxLength={300} />
                <FormField label="Monto en COP" value={sanction.monto} onChange={(value) => setSanction({ ...sanction, monto: value })} mono inputMode="numeric" required />
                <button type="submit" disabled={busy} className="btn-primary w-full">Imponer sanción</button>
              </form>
            </PanelCard>
            <PanelCard title="Todos los registros (puedes anular cualquiera)">
              <RecordsList records={profile.registros} onAnnul={annul} busy={busy} />
            </PanelCard>
          </div>
        </>
      )}
    </div>
  );
}
