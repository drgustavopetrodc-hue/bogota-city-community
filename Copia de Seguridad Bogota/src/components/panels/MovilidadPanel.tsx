"use client";

import { useState } from "react";
import { panelFetch } from "@/lib/panelApi";
import type { PanelRecord } from "@/lib/types";
import { FormField, SelectField } from "../ui";
import { Badge, CitizenPicker, PanelCard, ProfileCard, RecordsList, useProfile, useRunner, type Notify } from "./shared";

const CATEGORIAS = ["A1", "A2", "B1", "B2", "B3", "C1", "C2", "C3"].map((value) => ({ value, label: value }));

export default function MovilidadPanel({ notify }: { notify: Notify }) {
  const { profile, load, refresh } = useProfile(notify);
  const { busy, run } = useRunner(notify);
  const [categoria, setCategoria] = useState("B1");
  const [vehicle, setVehicle] = useState({ placa: "", marca: "", modelo: "", color: "" });
  const [comparendo, setComparendo] = useState({ descripcion: "", monto: "" });

  const call = async (action: () => Promise<unknown>, message: string) => {
    const ok = await run(action, message);
    if (ok) await refresh();
    return ok;
  };

  const addLicense = () =>
    call(
      () => panelFetch("/api/panel/movilidad", { method: "POST", body: { kind: "license", nuip: profile?.nuip, categoria } }),
      "Licencia expedida.",
    );

  const setState = (kind: "license" | "vehicle", id: string, estado: string) =>
    call(
      () => panelFetch("/api/panel/movilidad", { method: "PATCH", body: { kind, id, estado } }),
      "Estado actualizado.",
    );

  const addVehicle = async () => {
    const ok = await call(
      () => panelFetch("/api/panel/movilidad", { method: "POST", body: { kind: "vehicle", nuip: profile?.nuip, ...vehicle } }),
      "Vehículo registrado.",
    );
    if (ok) setVehicle({ placa: "", marca: "", modelo: "", color: "" });
  };

  const addComparendo = async () => {
    const ok = await call(
      () =>
        panelFetch("/api/panel/records", {
          method: "POST",
          body: { nuip: profile?.nuip, tipo: "COMPARENDO", descripcion: comparendo.descripcion, monto: Number(comparendo.monto) },
        }),
      "Comparendo registrado.",
    );
    if (ok) setComparendo({ descripcion: "", monto: "" });
  };

  const annul = (record: PanelRecord) =>
    call(() => panelFetch("/api/panel/records", { method: "PATCH", body: { id: record.id } }), "Comparendo anulado.");

  return (
    <div className="space-y-6">
      <CitizenPicker onSelect={load} />
      {profile && (
        <>
          <ProfileCard profile={profile} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <PanelCard title="Licencias de conducción">
              <ul className="mb-4 divide-y divide-white/5">
                {profile.licencias.length === 0 && <li className="py-3 text-sm text-slate-400">Sin licencias.</li>}
                {profile.licencias.map((license) => (
                  <li key={license.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-base font-bold text-butter-300">{license.categoria}</span>
                      <Badge>{license.estado}</Badge>
                    </span>
                    <span className="flex gap-1">
                      {license.estado !== "VIGENTE" && license.estado !== "CANCELADA" && (
                        <button type="button" disabled={busy} onClick={() => setState("license", license.id, "VIGENTE")} className="rounded-lg px-2 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-400/10">Reactivar</button>
                      )}
                      {license.estado === "VIGENTE" && (
                        <button type="button" disabled={busy} onClick={() => setState("license", license.id, "SUSPENDIDA")} className="rounded-lg px-2 py-1 text-xs font-bold text-orange-300 hover:bg-orange-400/10">Suspender</button>
                      )}
                      {license.estado !== "CANCELADA" && (
                        <button type="button" disabled={busy} onClick={() => setState("license", license.id, "CANCELADA")} className="rounded-lg px-2 py-1 text-xs font-bold text-red-300 hover:bg-red-400/10">Cancelar</button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <SelectField label="Categoría" value={categoria} onChange={setCategoria} options={CATEGORIAS} />
                </div>
                <button type="button" disabled={busy} onClick={addLicense} className="btn-primary !py-2.5">Expedir</button>
              </div>
            </PanelCard>

            <PanelCard title="Vehículos">
              <ul className="mb-4 divide-y divide-white/5">
                {profile.vehiculos.length === 0 && <li className="py-3 text-sm text-slate-400">Sin vehículos.</li>}
                {profile.vehiculos.map((car) => (
                  <li key={car.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block font-mono text-sm font-bold text-white">{car.placa}</span>
                      <span className="block truncate text-xs text-slate-400">{car.marca} {car.modelo} · {car.color}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge>{car.estado}</Badge>
                      <select
                        aria-label={`Estado de ${car.placa}`}
                        value={car.estado}
                        disabled={busy}
                        onChange={(event) => setState("vehicle", car.id, event.target.value)}
                        className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-xs text-white"
                      >
                        <option value="ACTIVO">Activo</option>
                        <option value="INMOVILIZADO">Inmovilizado</option>
                        <option value="BAJA">Baja</option>
                      </select>
                    </span>
                  </li>
                ))}
              </ul>
              <form
                className="grid gap-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void addVehicle();
                }}
              >
                <FormField label="Placa" value={vehicle.placa} onChange={(value) => setVehicle({ ...vehicle, placa: value })} mono required maxLength={8} />
                <FormField label="Marca" value={vehicle.marca} onChange={(value) => setVehicle({ ...vehicle, marca: value })} required />
                <FormField label="Modelo" value={vehicle.modelo} onChange={(value) => setVehicle({ ...vehicle, modelo: value })} required />
                <FormField label="Color" value={vehicle.color} onChange={(value) => setVehicle({ ...vehicle, color: value })} required />
                <button type="submit" disabled={busy} className="btn-primary sm:col-span-2">Registrar vehículo</button>
              </form>
            </PanelCard>

            <PanelCard title="Nuevo comparendo">
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void addComparendo();
                }}
              >
                <FormField label="Infracción" value={comparendo.descripcion} onChange={(value) => setComparendo({ ...comparendo, descripcion: value })} required maxLength={300} />
                <FormField label="Monto en COP" value={comparendo.monto} onChange={(value) => setComparendo({ ...comparendo, monto: value })} mono inputMode="numeric" required />
                <button type="submit" disabled={busy} className="btn-primary w-full">Registrar comparendo</button>
              </form>
            </PanelCard>

            <PanelCard title="Comparendos">
              <RecordsList records={profile.registros.filter((record) => record.entidad === "MOVILIDAD")} onAnnul={annul} busy={busy} />
            </PanelCard>
          </div>
        </>
      )}
    </div>
  );
}
