"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDate, panelFetch } from "@/lib/panelApi";
import type { LicenseApplicationEntry, PanelRecord } from "@/lib/types";
import { FormField, SelectField } from "../ui";
import { Badge, CitizenPicker, PanelCard, ProfileCard, RecordsList, useProfile, useRunner, type Notify } from "./shared";

const CATEGORIAS = ["A1", "A2", "B1", "B2", "B3", "C1", "C2", "C3"].map((value) => ({ value, label: value }));
type ApplicationQueueItem = LicenseApplicationEntry & {
  citizen: { nuip: string; nombres: string; apellidos: string; robloxUsername: string };
};

export default function MovilidadPanel({ notify }: { notify: Notify }) {
  const { profile, load, refresh } = useProfile(notify);
  const { busy, run } = useRunner(notify);
  const [categoria, setCategoria] = useState("B1");
  const [vehicle, setVehicle] = useState({ placa: "", marca: "", modelo: "", color: "" });
  const [comparendo, setComparendo] = useState({ descripcion: "", monto: "" });
  const [applications, setApplications] = useState<ApplicationQueueItem[]>([]);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});

  const loadApplications = useCallback(async () => {
    try {
      const data = await panelFetch<{ applications: ApplicationQueueItem[] }>("/api/panel/movilidad");
      setApplications(data.applications);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudieron cargar las solicitudes.");
    }
  }, [notify]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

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

  const reviewApplication = async (id: string, status: "APROBADA" | "RECHAZADA") => {
    const rejectionReason = rejectionReasons[id]?.trim() ?? "";
    if (status === "RECHAZADA" && rejectionReason.length < 3) {
      notify("error", "Escribe un motivo de al menos 3 caracteres para rechazar la solicitud.");
      return;
    }
    const ok = await run(
      () =>
        panelFetch("/api/panel/movilidad", {
          method: "PATCH",
          body: { kind: "application", id, status, rejectionReason },
        }),
      status === "APROBADA" ? "Solicitud aprobada y licencia expedida." : "Solicitud rechazada.",
    );
    if (ok) {
      setRejectionReasons((current) => ({ ...current, [id]: "" }));
      await loadApplications();
      await refresh();
    }
  };

  return (
    <div className="space-y-6">
      <PanelCard title="Solicitudes de licencia B1">
        {applications.length === 0 ? (
          <p className="text-sm text-slate-400">No hay solicitudes pendientes de revisión.</p>
        ) : (
          <ul className="space-y-4">
            {applications.map((application) => (
              <li key={application.id} className="glass-soft space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">
                      {application.citizen.nombres} {application.citizen.apellidos}
                    </p>
                    <p className="text-xs text-slate-400">
                      NUIP {application.citizen.nuip} · @{application.citizen.robloxUsername}
                    </p>
                  </div>
                  <Badge>{application.status}</Badge>
                </div>
                <p className="text-sm text-slate-300">
                  Categoría {application.categoria} · examen {application.score}/10 · enviada {formatDate(application.createdAt)}
                </p>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                  <input
                    value={rejectionReasons[application.id] ?? ""}
                    onChange={(event) =>
                      setRejectionReasons((current) => ({ ...current, [application.id]: event.target.value }))
                    }
                    maxLength={300}
                    placeholder="Motivo obligatorio si se rechaza"
                    aria-label={`Motivo de rechazo para ${application.citizen.nombres} ${application.citizen.apellidos}`}
                    className="input"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reviewApplication(application.id, "APROBADA")}
                    className="btn-primary !py-2.5"
                  >
                    Aprobar y expedir
                  </button>
                  <button
                    type="button"
                    disabled={busy || (rejectionReasons[application.id]?.trim().length ?? 0) < 3}
                    onClick={() => void reviewApplication(application.id, "RECHAZADA")}
                    className="rounded-xl border border-red-400/20 px-4 py-2.5 text-xs font-bold text-red-300 transition hover:bg-red-400/10 disabled:opacity-50"
                  >
                    Rechazar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>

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
