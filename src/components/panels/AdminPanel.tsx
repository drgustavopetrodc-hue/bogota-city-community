"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatDate, panelFetch } from "@/lib/panelApi";
import type { AuditEntry, PanelRecord } from "@/lib/types";
import { FormField, SelectField } from "../ui";
import { Badge, CitizenPicker, PanelCard, ProfileCard, useProfile, useRunner, type Notify } from "./shared";

type Stats = { citizens: number; activeRecords: number; openCases: number; vehicles: number };
type Area = "juntas" | "rrhh" | "administracion" | "moderacion" | "propiedades";

const AREAS: { id: Area; label: string; description: string }[] = [
  { id: "juntas", label: "Junta Directiva", description: "Gestión general de la página y eliminación de registros." },
  { id: "rrhh", label: "Recursos Humanos", description: "Gestión del staff, cargos y advertencias." },
  { id: "administracion", label: "Administración", description: "Reinicio de personajes por CK." },
  { id: "moderacion", label: "Moderación", description: "Sanciones administrativas y suspensión del portal." },
  { id: "propiedades", label: "Propiedades RP", description: "Registra y asigna propiedades para el mercado de roleplay." },
];

export default function AdminPanel({ notify }: { notify: Notify }) {
  const [area, setArea] = useState<Area>("juntas");
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-butter-300">Panel administrativo</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-white">Administración</h1>
        </div>
        <Link href="/" className="btn-ghost inline-flex">Volver al portal</Link>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="glass p-3 lg:sticky lg:top-6">
          <nav aria-label="Secciones de administración" className="flex gap-2 overflow-x-auto lg:block lg:space-y-2">
            {AREAS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={area === item.id ? "page" : undefined}
                onClick={() => setArea(item.id)}
                className={`min-w-48 rounded-xl px-4 py-3 text-left transition lg:w-full ${
                  area === item.id ? "bg-butter-300/15 text-butter-200 ring-1 ring-butter-300/30" : "text-slate-300 hover:bg-white/5"
                }`}
              >
                <span className="block text-sm font-bold">{item.label}</span>
                <span className="mt-1 block text-xs leading-5 text-slate-400">{item.description}</span>
              </button>
            ))}
          </nav>
        </aside>

        <section className="min-w-0 space-y-5">
          {area === "juntas" && <JuntasArea notify={notify} />}
          {area === "rrhh" && <HumanResourcesArea notify={notify} />}
          {area === "administracion" && <DataManagementArea mode="ck" />}
          {area === "moderacion" && <ModerationArea notify={notify} />}
          {area === "propiedades" && <PropertiesArea notify={notify} />}
        </section>
      </div>
    </div>
  );
}

type AdminProperty = {
  id: string;
  name: string;
  address: string;
  description: string;
  createdAt: string;
  citizen: { nuip: string; nombres: string; apellidos: string };
};

function PropertiesArea({ notify }: { notify: Notify }) {
  const [properties, setProperties] = useState<AdminProperty[]>([]);
  const [form, setForm] = useState({ ownerNuip: "", name: "", address: "", description: "" });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadProperties = useCallback(async () => {
    setLoading(true);
    try {
      const data = await panelFetch<{ properties: AdminProperty[] }>("/api/panel/admin/properties");
      setProperties(data.properties);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudieron cargar las propiedades.");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      await panelFetch("/api/panel/admin/properties", { method: "POST", body: form });
      notify("success", "Propiedad RP registrada y asignada.");
      setForm({ ownerNuip: "", name: "", address: "", description: "" });
      await loadProperties();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo registrar la propiedad.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PanelCard title="Registrar propiedad de roleplay">
        <p className="mb-4 text-sm text-slate-400">
          Solo el personal administrador puede crear estas propiedades y asignarlas a un ciudadano. Después, su propietario podrá publicarlas en la Deep Web.
        </p>
        <form onSubmit={(event) => void submit(event)} className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm text-slate-300">NUIP del propietario
            <input required inputMode="numeric" maxLength={14} value={form.ownerNuip} onChange={(event) => setForm({ ...form, ownerNuip: event.target.value })} className="input mt-1" placeholder="Número de cédula" />
          </label>
          <label className="text-sm text-slate-300">Nombre de la propiedad
            <input required minLength={2} maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="input mt-1" placeholder="Casa, finca, apartamento…" />
          </label>
          <label className="text-sm text-slate-300 sm:col-span-2">Dirección o ubicación RP
            <input required minLength={3} maxLength={120} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} className="input mt-1" placeholder="Ubicación única dentro del roleplay" />
          </label>
          <label className="text-sm text-slate-300 sm:col-span-2">Descripción
            <textarea maxLength={500} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="input mt-1 min-h-20" placeholder="Detalles para identificar la propiedad." />
          </label>
          <button type="submit" disabled={busy} className="btn-primary sm:col-span-2">
            {busy ? "Registrando…" : "Registrar y asignar propiedad"}
          </button>
        </form>
      </PanelCard>

      <PanelCard title="Propiedades registradas">
        {loading ? <p className="text-sm text-slate-400">Cargando propiedades…</p> : properties.length ? (
          <ul className="divide-y divide-white/10">
            {properties.map((property) => (
              <li key={property.id} className="py-3">
                <p className="font-semibold text-white">{property.name}</p>
                <p className="mt-1 text-xs text-slate-400">{property.address}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Titular: {property.citizen.nombres} {property.citizen.apellidos} · C.C. {property.citizen.nuip} · Registrada {formatDate(property.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-400">Todavía no hay propiedades registradas.</p>}
      </PanelCard>
    </div>
  );
}

function JuntasArea({ notify }: { notify: Notify }) {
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
      () => panelFetch("/api/panel/admin", {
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

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {(stats ? [
          ["Ciudadanos", stats.citizens],
          ["Registros activos", stats.activeRecords],
          ["Casos abiertos", stats.openCases],
          ["Vehículos", stats.vehicles],
        ] : []).map(([label, value]) => (
          <div key={label} className="glass p-4">
            <p className="text-[0.65rem] font-bold uppercase tracking-widest text-slate-400">{label}</p>
            <p className="mt-2 font-display text-2xl font-semibold text-butter-300">{value}</p>
          </div>
        ))}
      </div>

      <DataManagementArea mode="all" onChanged={loadOverview} />
      <PersonRecordsManager onChanged={loadOverview} />

      <PanelCard title="Ajustar saldos y multas">
        <CitizenPicker onSelect={load} />
        {profile && (
          <div className="mt-4 space-y-4">
            <ProfileCard profile={profile} showMoney />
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
          </div>
        )}
      </PanelCard>

      <ActivityLog logs={logs} />
    </div>
  );
}

function DataManagementArea({ mode, onChanged }: { mode: "all" | "ck"; onChanged?: () => Promise<void> }) {
  const [resource, setResource] = useState("citizens");
  const [recordType, setRecordType] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [records, setRecords] = useState<Array<{ id: string; title: string; detail: string; nuip?: string; recordType?: string }>>([]);
  const [recordTypeCounts, setRecordTypeCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirmNuip, setConfirmNuip] = useState("");
  const [selected, setSelected] = useState<{ id: string; title: string; detail: string; nuip?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const resources = mode === "ck"
    ? [{ value: "citizens", label: "Cédulas para CK" }]
    : [
        { value: "citizens", label: "Cédulas · CK" },
        { value: "records", label: "Antecedentes, multas y comparendos" },
        { value: "cases", label: "Casos judiciales" },
        { value: "vehicles", label: "Vehículos" },
        { value: "licenses", label: "Licencias expedidas" },
        { value: "licenseApplications", label: "Solicitudes de licencia" },
        { value: "transactions", label: "Transacciones" },
        { value: "complaints", label: "Denuncias" },
        { value: "investigations", label: "Investigaciones" },
        { value: "hearings", label: "Audiencias" },
        { value: "postulations", label: "Postulaciones" },
        { value: "warnings", label: "Advertencias del bot" },
      ];

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSelected(null);
    try {
      const data = await panelFetch<{ records: typeof records; total: number; recordTypeCounts: Record<string, number> }>(
        `/api/panel/admin/manage?resource=${resource}&q=${encodeURIComponent(search)}${recordType ? `&recordType=${recordType}` : ""}`,
      );
      setRecords(data.records);
      setTotal(data.total ?? data.records.length);
      setRecordTypeCounts(data.recordTypeCounts ?? {});
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar los registros.");
    } finally {
      setLoading(false);
    }
  }, [resource, recordType, search]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const deleteSelected = async () => {
    if (!selected || (mode === "ck" && reason.trim().length < 5)) return;
    if (resource === "citizens" && confirmNuip.replace(/[.\s-]/g, "") !== selected.nuip) return;
    if (!window.confirm(`Esta acción es permanente.\n\n${selected.title}${reason.trim() ? `\nMotivo: ${reason.trim()}` : ""}\n\n¿Deseas continuar?`)) return;
    setBusy(true);
    try {
      await panelFetch("/api/panel/admin/manage", {
        method: "DELETE",
        body: {
          resource,
          id: selected.id,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
          ...(mode === "ck" ? { requireReason: true } : {}),
          ...(resource === "citizens" ? { nuip: selected.nuip, confirmNuip: confirmNuip.replace(/[.\s-]/g, "") } : {}),
        },
      });
      setReason("");
      setConfirmNuip("");
      setSelected(null);
      await loadRecords();
      if (onChanged) await onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo eliminar el registro.");
    } finally {
      setBusy(false);
    }
  };

  const deleteAll = async (targetResource: string, operation: "all" | "type", targetRecordType?: string) => {
    const targetCount = targetResource !== resource
      ? 0
      : targetRecordType
        ? recordTypeCounts[targetRecordType] ?? 0
        : total;
    if (targetCount <= 0) {
      setError("Esta categoría no tiene registros para eliminar.");
      return;
    }
    const description = targetRecordType ? `el tipo ${targetRecordType}` : `la categoría ${resources.find((item) => item.value === targetResource)?.label ?? targetResource}`;
    if (!window.confirm(`Se eliminarán ${targetCount} registros de ${description} en toda la página. Esta acción es permanente. ¿Continuar?`)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await panelFetch<{ deleted: number }>("/api/panel/admin/manage", {
        method: "DELETE",
        body: { resource: targetResource, mode: operation, ...(targetRecordType ? { recordType: targetRecordType } : {}) },
      });
      setSelected(null);
      setReason("");
      setConfirmNuip("");
      setError(null);
      window.alert(`Se eliminaron ${result.deleted} registros de ${description}.`);
      await loadRecords();
      if (onChanged) await onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron eliminar los registros.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PanelCard title={mode === "ck" ? "Eliminar cédula por CK" : "Gestión general de registros"}>
      {mode === "all" && <p className="mb-4 text-sm text-slate-400">Busca y elimina registros de la página. Las cédulas se eliminan mediante un reinicio de personaje (CK).</p>}
      {mode === "ck" && <p className="mb-4 text-sm text-slate-400">El CK elimina permanentemente la cédula y los datos del personaje vinculados, incluidos registros, casos, vehículos, licencias, multas y saldo compartido con el bot.</p>}
      <div className="grid gap-3 md:grid-cols-[minmax(12rem,0.8fr)_1fr_auto]">
        <SelectField label="Tipo de registro" value={resource} onChange={(value) => { setResource(value); setSearch(""); setQuery(""); setRecordType(""); }} options={resources} />
        <FormField label="Buscar" value={query} onChange={setQuery} placeholder="NUIP, nombre, título, ID…" />
        <button type="button" className="btn-ghost self-end" onClick={() => setSearch(query.trim())}>Buscar</button>
      </div>
      {resource === "records" && mode === "all" && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <SelectField
            label="Filtrar por subtipo"
            value={recordType}
            onChange={setRecordType}
            options={[
              { value: "", label: "Todos los registros" },
              { value: "MULTA", label: "Multas" },
              { value: "CAPTURA", label: "Capturas" },
              { value: "ANTECEDENTE", label: "Antecedentes" },
              { value: "COMPARENDO", label: "Comparendos" },
              { value: "SANCION", label: "Sanciones" },
            ]}
          />
          <button type="button" disabled={busy || total === 0} onClick={() => void deleteAll(resource, recordType ? "type" : "all", recordType || undefined)} className="rounded-lg bg-red-700/80 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
            Eliminar todos ({total})
          </button>
        </div>
      )}
      {mode === "all" && resource !== "citizens" && resource !== "records" && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-400/15 bg-red-400/5 p-3">
          <span className="text-xs text-slate-400">{total} registros en esta categoría</span>
          <button type="button" disabled={busy || total === 0} onClick={() => void deleteAll(resource, "all")} className="rounded-lg bg-red-700/80 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
            Eliminar todos de esta categoría
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}
      <div className="mt-4">
        {loading ? <p className="text-sm text-slate-400">Cargando registros…</p> : records.length === 0 ? (
          <p className="text-sm text-slate-400">No se encontraron registros.</p>
        ) : (
          <ul className="max-h-[28rem] divide-y divide-white/5 overflow-y-auto pr-1">
            {records.map((record) => (
              <li key={record.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">{record.title}</span>
                  <span className="block text-xs text-slate-400">{record.detail}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => { setSelected(record); setReason(""); setConfirmNuip(""); }}>
                    {resource === "citizens" ? "Iniciar CK" : "Eliminar"}
                  </button>
                  {mode === "all" && resource !== "citizens" && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-lg px-3 py-1.5 text-xs font-bold text-red-300 transition hover:bg-red-400/10 disabled:opacity-50"
                      onClick={() => void deleteAll(resource, "type", resource === "records" ? record.recordType : undefined)}
                    >
                      Eliminar todos de este tipo
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected && (
        <div className="mt-5 space-y-4 rounded-xl border border-red-400/25 bg-red-400/5 p-4">
          <div>
            <p className="text-sm font-bold text-red-200">{resource === "citizens" ? "Confirmar reinicio por CK" : "Confirmar eliminación permanente"}</p>
            <p className="mt-1 text-sm text-slate-300">{selected.title}</p>
            <p className="text-xs text-slate-400">{selected.detail}</p>
          </div>
          {resource === "citizens" && (
            <FormField
              label={`Escribe el NUIP ${selected.nuip} para confirmar`}
              value={confirmNuip}
              onChange={setConfirmNuip}
              mono
              inputMode="numeric"
            />
          )}
          {mode === "ck" && (
            <label className="block">
              <span className="label">Motivo obligatorio</span>
              <textarea required minLength={5} maxLength={300} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className="input resize-y" />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || (mode === "ck" && reason.trim().length < 5) || (resource === "citizens" && confirmNuip.replace(/[.\s-]/g, "") !== selected.nuip)} onClick={() => void deleteSelected()} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {busy ? "Procesando…" : resource === "citizens" ? "Eliminar personaje (CK)" : "Eliminar registro"}
            </button>
            <button type="button" disabled={busy} onClick={() => setSelected(null)} className="btn-ghost">Cancelar</button>
          </div>
        </div>
      )}
      {mode === "ck" && <p className="mt-4 text-xs text-slate-500">Las advertencias y sanciones de moderación asociadas a la cuenta Discord se conservan; el CK reinicia los datos del personaje.</p>}
    </PanelCard>
  );
}

type PersonRecordSummary = {
  citizen: { nuip: string; nombres: string; apellidos: string };
  counts: Record<string, number>;
  total: number;
};

function PersonRecordsManager({ onChanged }: { onChanged: () => Promise<void> }) {
  const [summary, setSummary] = useState<PersonRecordSummary | null>(null);
  const [confirmNuip, setConfirmNuip] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPerson = async (nuip: string) => {
    setSummary(null);
    setConfirmNuip("");
    setError(null);
    try {
      setSummary(await panelFetch<PersonRecordSummary>(
        `/api/panel/admin/manage?resource=person&nuip=${encodeURIComponent(nuip)}`,
      ));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el expediente.");
    }
  };

  const clearPersonRecords = async () => {
    if (!summary || confirmNuip.replace(/[.\s-]/g, "") !== summary.citizen.nuip) return;
    if (!window.confirm(`Se eliminarán los registros asociados a ${summary.citizen.nombres} ${summary.citizen.apellidos}, pero se conservarán su cédula y saldo. Esta acción es permanente. ¿Continuar?`)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await panelFetch<{ deleted: number }>("/api/panel/admin/manage", {
        method: "DELETE",
        body: {
          mode: "person",
          nuip: summary.citizen.nuip,
          confirmNuip: confirmNuip.replace(/[.\s-]/g, ""),
        },
      });
      window.alert(`Se eliminaron ${result.deleted} registros. La cédula y el saldo se conservaron.`);
      await loadPerson(summary.citizen.nuip);
      await onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron eliminar los registros.");
    } finally {
      setBusy(false);
    }
  };

  const countLabels: Record<string, string> = {
    records: "Antecedentes, multas y registros",
    cases: "Casos judiciales",
    vehicles: "Vehículos",
    licenses: "Licencias",
    licenseApplications: "Solicitudes de licencia",
    transactions: "Transacciones",
    complaints: "Denuncias",
    investigations: "Investigaciones",
    hearings: "Audiencias",
    postulations: "Postulaciones",
    botFines: "Multas del bot",
    botArrests: "Capturas del bot",
  };

  return (
    <PanelCard title="Limpiar registros de una persona">
      <p className="mb-4 text-sm text-slate-400">Elimina los registros del expediente, casos, licencias, vehículos, transacciones y multas/capturas del bot. Conserva la cédula, advertencias, sanciones y efectivo/banco.</p>
      <CitizenPicker onSelect={(nuip) => void loadPerson(nuip)} />
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}
      {summary && (
        <div className="mt-4 space-y-4 rounded-xl border border-red-400/20 bg-red-400/5 p-4">
          <div>
            <p className="font-semibold text-white">{summary.citizen.nombres} {summary.citizen.apellidos}</p>
            <p className="text-xs text-slate-400">NUIP {summary.citizen.nuip} · {summary.total} registros relacionados</p>
          </div>
          <ul className="grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
            {Object.entries(summary.counts).map(([key, count]) => (
              <li key={key} className="flex justify-between gap-3 rounded-lg bg-black/10 px-3 py-2">
                <span>{countLabels[key] ?? key}</span>
                <b>{count}</b>
              </li>
            ))}
          </ul>
          <FormField
            label={`Escribe el NUIP ${summary.citizen.nuip} para confirmar`}
            value={confirmNuip}
            onChange={setConfirmNuip}
            mono
            inputMode="numeric"
          />
          <button type="button" disabled={busy || summary.total === 0 || confirmNuip.replace(/[.\s-]/g, "") !== summary.citizen.nuip} onClick={() => void clearPersonRecords()} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
            {busy ? "Procesando…" : "Eliminar registros de esta persona"}
          </button>
        </div>
      )}
    </PanelCard>
  );
}

type HRData = {
  roles: Array<{ id: string; name: string; position: number }>;
  member?: { id: string; name: string; roleIds: string[] };
  warnings?: Array<{ id: number; reason: string; mod: string; date: number }>;
  actions?: Array<{
    id: string;
    targetId?: string;
    targetName?: string;
    action: string;
    previousRole?: string | null;
    newRole?: string | null;
    reason: string;
    actor: string;
    createdAt: string;
  }>;
};

function HumanResourcesArea({ notify }: { notify: Notify }) {
  const [targetId, setTargetId] = useState("");
  const [target, setTarget] = useState<HRData | null>(null);
  const [data, setData] = useState<HRData | null>(null);
  const [action, setAction] = useState("ASCENSO");
  const [previousRoleId, setPreviousRoleId] = useState("");
  const [newRoleId, setNewRoleId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const loadRoles = useCallback(async () => {
    try {
      setData(await panelFetch<HRData>("/api/panel/admin/hr"));
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudieron cargar los roles de Discord.");
    }
  }, [notify]);
  useEffect(() => { void loadRoles(); }, [loadRoles]);

  const lookup = async () => {
    if (!/^\d{17,20}$/.test(targetId.trim())) {
      notify("error", "Escribe un ID de Discord válido.");
      return;
    }
    try {
      const result = await panelFetch<HRData>(`/api/panel/admin/hr?target=${encodeURIComponent(targetId.trim())}`);
      setTarget(result);
      setPreviousRoleId("");
      setNewRoleId("");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se encontró al usuario.");
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!target?.member) return;
    setBusy(true);
    try {
      const result = await panelFetch<{
        notification?: { sent: boolean; reason?: string };
      }>("/api/panel/admin/hr", {
        method: "POST",
        body: { targetId: target.member.id, action, previousRoleId, newRoleId, reason },
      });
      if (action === "ADVERTENCIA") {
        notify(
          result.notification?.sent ? "success" : "error",
          result.notification?.sent
            ? "Advertencia guardada y notificada por mensaje directo."
            : `Advertencia guardada, pero no se pudo enviar el DM: ${result.notification?.reason ?? "Discord no confirmó la entrega."}`,
        );
      } else {
        notify("success", "Acción aplicada y registrada.");
      }
      setReason("");
      await lookup();
      await loadRoles();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo completar la acción.");
    } finally {
      setBusy(false);
    }
  };

  const roleOptions = (target?.roles ?? data?.roles ?? []).map((role) => ({ value: role.id, label: role.name }));
  const activeRoleOptions = roleOptions.filter((role) => target?.member?.roleIds.includes(role.value));
  const needsRoleChange = ["ASCENSO", "DESCENSO", "DESTITUCION"].includes(action);

  return (
    <div className="space-y-5">
      <PanelCard title="Buscar integrante del staff">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <FormField label="ID de usuario Discord" value={targetId} onChange={setTargetId} inputMode="numeric" mono placeholder="123456789012345678" />
          <button type="button" className="btn-primary self-end" onClick={() => void lookup()}>Consultar usuario</button>
        </div>
        {target?.member && <p className="mt-3 text-sm text-slate-300">Usuario: <b>{target.member.name}</b> · <span className="font-mono">{target.member.id}</span></p>}
      </PanelCard>

      {target?.member && (
        <>
          <PanelCard title="Acción de Recursos Humanos">
            <form onSubmit={(event) => void submit(event)} className="space-y-4">
              <SelectField
                label="Acción"
                value={action}
                onChange={(value) => { setAction(value); setPreviousRoleId(""); setNewRoleId(""); }}
                options={[
                  { value: "ASCENSO", label: "Ascenso · cambiar rol Discord" },
                  { value: "DESCENSO", label: "Descenso · cambiar rol Discord" },
                  { value: "ADVERTENCIA", label: "Advertencia · guardar en historial del bot" },
                  { value: "DESTITUCION", label: "Destitución · retirar rol Discord" },
                ]}
              />
              {needsRoleChange && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField label="Rol actual (se retirará)" value={previousRoleId} onChange={setPreviousRoleId} options={activeRoleOptions} />
                  {action !== "DESTITUCION" && (
                    <SelectField label="Nuevo rol" value={newRoleId} onChange={setNewRoleId} options={roleOptions.filter((role) => role.value !== previousRoleId)} />
                  )}
                  <p className="text-xs text-slate-500 sm:col-span-2">Solo aparecen roles que el bot puede administrar. Debe estar por encima de ellos en Discord.</p>
                </div>
              )}
              <label className="block">
                <span className="label">Motivo / observación</span>
                <textarea required minLength={3} maxLength={300} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className="input resize-y" />
              </label>
              <button type="submit" disabled={busy || reason.trim().length < 3 || (needsRoleChange && (!previousRoleId || (action !== "DESTITUCION" && !newRoleId)))} className="btn-primary w-full">
                {busy ? "Guardando…" : action === "ADVERTENCIA" ? "Registrar advertencia" : "Aplicar cambio de cargo"}
              </button>
            </form>
          </PanelCard>

          <PanelCard title="Historial de advertencias">
            {!target.warnings?.length ? <p className="text-sm text-slate-400">Sin advertencias registradas.</p> : (
              <ul className="divide-y divide-white/5">
                {target.warnings.map((warning) => (
                  <li key={warning.id} className="py-3">
                    <p className="text-sm text-white">#{warning.id} · {warning.reason}</p>
                    <p className="mt-1 text-xs text-slate-500">Por {warning.mod} · {formatDate(new Date(warning.date).toISOString())}</p>
                  </li>
                ))}
              </ul>
            )}
          </PanelCard>

          <PanelCard title="Historial de acciones">
            {!target.actions?.length ? <p className="text-sm text-slate-400">Sin acciones de RRHH registradas.</p> : (
              <ul className="divide-y divide-white/5">
                {target.actions.map((entry) => (
                  <li key={entry.id} className="py-3">
                    <p className="text-sm text-white"><Badge>{entry.action}</Badge> {entry.previousRole ?? "Sin rol"} → {entry.newRole ?? "Sin rol"}</p>
                    <p className="mt-1 text-sm text-slate-300">{entry.reason}</p>
                    <p className="mt-1 text-xs text-slate-500">{entry.actor} · {formatDate(entry.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </PanelCard>
        </>
      )}

      <PanelCard title="Acciones recientes de Recursos Humanos">
        {!data?.actions?.length ? <p className="text-sm text-slate-400">Sin acciones todavía.</p> : (
          <ul className="max-h-80 divide-y divide-white/5 overflow-y-auto">
            {data.actions.map((entry) => (
              <li key={entry.id} className="py-3">
                <p className="text-sm text-white">{entry.targetName} · <Badge>{entry.action}</Badge></p>
                <p className="mt-1 text-xs text-slate-400">{entry.reason} · {entry.actor} · {formatDate(entry.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
    </div>
  );
}

function ModerationArea({ notify }: { notify: Notify }) {
  const { profile, load, refresh } = useProfile(notify);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");

  const applySanction = async () => {
    if (!profile || reason.trim().length < 3) return;
    setBusy(true);
    try {
      const result = await panelFetch<{
        notification?: { sent: boolean; reason?: string };
      }>("/api/panel/admin/sanctions", {
        method: "POST",
        body: { nuip: profile.nuip, reason: reason.trim() },
      });
      notify(
        result.notification?.sent ? "success" : "error",
        result.notification?.sent
          ? "Sanción aplicada y notificada por mensaje directo."
          : `Sanción aplicada, pero no se pudo enviar el DM: ${result.notification?.reason ?? "Discord no confirmó la entrega."}`,
      );
      setReason("");
      await refresh();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo aplicar la sanción.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PanelCard title="Aplicar sanción">
        <p className="mb-4 text-sm text-slate-400">
          Aplica la sanción progresiva compartida con el bot y suspende el acceso al portal mientras esté activa.
        </p>
        <CitizenPicker onSelect={load} />
        {profile && (
          <div className="mt-4 space-y-4">
            <ProfileCard profile={profile} />
            <form onSubmit={(event) => { event.preventDefault(); void applySanction(); }} className="space-y-4">
              <label className="block">
                <span className="label">Motivo de la sanción</span>
                <textarea required minLength={3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} className="input min-h-24 resize-y" placeholder="Describe el motivo…" />
              </label>
              <p className="text-xs text-slate-500">Nivel progresivo: 10 min, 1 h, 6 h, 24 h y hasta 7 días.</p>
              <button type="submit" disabled={busy || reason.trim().length < 3} className="btn-primary w-full">
                {busy ? "Aplicando…" : "Aplicar sanción"}
              </button>
            </form>
          </div>
        )}
      </PanelCard>
      {profile && (
        <PanelCard title="Historial de sanciones">
          {(profile.sanciones ?? []).length === 0 ? <p className="text-sm text-slate-400">Sin sanciones.</p> : (
            <ul className="max-h-96 divide-y divide-white/5 overflow-y-auto pr-1">
              {(profile.sanciones ?? []).map((sanction) => (
                <li key={sanction.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{sanction.status}</Badge>
                    <span className="text-xs text-slate-400">Nivel {sanction.nivel} · vence {formatDate(sanction.expiresAt)}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-200">{sanction.reason}</p>
                  <p className="mt-0.5 text-xs text-slate-500">Aplicada por {sanction.mod} · {formatDate(sanction.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </PanelCard>
      )}
    </div>
  );
}

function ActivityLog({ logs }: { logs: AuditEntry[] }) {
  return (
    <PanelCard title="Registro de actividad">
      {logs.length === 0 ? <p className="text-sm text-slate-400">Sin actividad todavía.</p> : (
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
  );
}
