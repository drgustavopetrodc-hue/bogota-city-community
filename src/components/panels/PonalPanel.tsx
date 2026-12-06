"use client";

import { useState } from "react";
import { panelFetch } from "@/lib/panelApi";
import type { PanelRecord } from "@/lib/types";
import { FormField, SelectField } from "../ui";
import { CitizenPicker, PanelCard, ProfileCard, RecordsList, useProfile, useRunner, type Notify } from "./shared";

const TIPOS = [
  { value: "MULTA", label: "Multa" },
  { value: "CAPTURA", label: "Captura" },
  { value: "ANTECEDENTE", label: "Antecedente" },
];

export default function PonalPanel({ notify }: { notify: Notify }) {
  const { profile, load, refresh } = useProfile(notify);
  const { busy, run } = useRunner(notify);
  const [tipo, setTipo] = useState("MULTA");
  const [descripcion, setDescripcion] = useState("");
  const [monto, setMonto] = useState("");

  const submit = async () => {
    if (!profile) return;
    const ok = await run(
      () =>
        panelFetch("/api/panel/records", {
          method: "POST",
          body: { nuip: profile.nuip, tipo, descripcion, monto: Number(monto) || 0 },
        }),
      "Registro guardado.",
    );
    if (ok) {
      setDescripcion("");
      setMonto("");
      await refresh();
    }
  };

  const annul = async (record: PanelRecord) => {
    const ok = await run(
      () => panelFetch("/api/panel/records", { method: "PATCH", body: { id: record.id } }),
      "Registro anulado.",
    );
    if (ok) await refresh();
  };

  return (
    <div className="space-y-6">
      <CitizenPicker onSelect={load} />
      {profile && (
        <>
          <ProfileCard profile={profile} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <PanelCard title="Nuevo registro policial">
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <SelectField label="Tipo" value={tipo} onChange={setTipo} options={TIPOS} />
                <FormField label="Descripción" value={descripcion} onChange={setDescripcion} required maxLength={300} />
                {tipo === "MULTA" && (
                  <FormField label="Monto en COP" value={monto} onChange={setMonto} mono inputMode="numeric" required />
                )}
                <button type="submit" disabled={busy} className="btn-primary w-full">
                  {busy ? "Guardando…" : "Registrar"}
                </button>
              </form>
            </PanelCard>
            <PanelCard title="Historial policial">
              <RecordsList
                records={profile.registros.filter((record) => record.entidad === "PONAL")}
                onAnnul={annul}
                busy={busy}
              />
            </PanelCard>
          </div>
        </>
      )}
    </div>
  );
}
