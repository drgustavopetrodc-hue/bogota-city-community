"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import type { PanelCase } from "@/lib/types";
import {
  JudicialButton,
  JudicialCard,
  JudicialFeedback,
  JudicialInput,
  JudicialRecord,
  JudicialSelect,
  JudicialStatus,
  JudicialTextarea,
  judicialRequest,
  useJudicialData,
  type Notice,
} from "./common";

type Complaint = {
  id: string;
  title: string;
  subjectName: string;
  category: string;
  description: string;
  status: string;
  reporterName: string;
  assignedTo: string | null;
  createdAt: string;
};
type Investigation = {
  id: string;
  title: string;
  description: string;
  status: string;
  investigator: string | null;
  complaint: { id: string; title: string; subjectName: string; status: string } | null;
};
type Hearing = {
  id: string;
  title: string;
  scheduledAt: string;
  location: string;
  notes: string;
  status: string;
  courtCase: { radicado: string; titulo: string } | null;
};
type Personnel = {
  id: string;
  discordId: string;
  displayName: string;
  rank: string;
  status: string;
  actions: { id: string; action: string; previousRank: string; newRank: string; reason: string; createdAt: string }[];
};
type Application = {
  id: string;
  applicantId: string;
  applicantName: string;
  experience: string;
  motivation: string;
  status: string;
  decisionNote: string | null;
  createdAt: string;
};

const dateLabel = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Bogota",
  }).format(new Date(iso));

export function ComplaintManager({ notify }: { notify: Notice }) {
  const { data, loading, error, reload } = useJudicialData<{ complaints: Complaint[] }>(
    "/api/judicial/complaints",
    { complaints: [] },
  );
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const update = async (item: Complaint, status: string) => {
    setBusy(item.id);
    try {
      await judicialRequest("/api/judicial/complaints", "PATCH", {
        id: item.id,
        status,
        assignedTo: assignments[item.id] ?? item.assignedTo ?? "",
      });
      notify("success", "Denuncia actualizada.");
      await reload();
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo actualizar la denuncia.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <JudicialCard title="Gestionar denuncias" description="Recepción, clasificación, asignación y seguimiento de denuncias ciudadanas.">
      <div className="space-y-3">
        <JudicialFeedback error={error} loading={loading} empty={!loading && !error && !data.complaints.length} />
        {data.complaints.map((item) => (
          <JudicialRecord key={item.id} title={item.title} detail={`${item.description}\nDenunciado: ${item.subjectName} · ${item.category} · Reporta: ${item.reporterName} · ${dateLabel(item.createdAt)}`}>
            <JudicialStatus>{item.status}</JudicialStatus>
            <div className="mt-4 grid w-full gap-3 md:grid-cols-[1fr_180px_auto]">
              <JudicialInput
                label="Fiscal asignado"
                placeholder="Nombre o usuario interno"
                value={assignments[item.id] ?? item.assignedTo ?? ""}
                onChange={(event) => setAssignments((current) => ({ ...current, [item.id]: event.target.value }))}
              />
              <JudicialSelect
                label="Estado"
                value={item.status}
                onChange={(event) => void update(item, event.target.value)}
                options={[
                  { value: "RECIBIDA", label: "Recibida" },
                  { value: "EN_REVISION", label: "En revisión" },
                  { value: "INVESTIGACION", label: "En investigación" },
                  { value: "ARCHIVADA", label: "Archivada" },
                ]}
              />
              <div className="flex items-end">
                <JudicialButton disabled={busy === item.id} onClick={() => void update(item, item.status)}>
                  Guardar
                </JudicialButton>
              </div>
            </div>
          </JudicialRecord>
        ))}
      </div>
    </JudicialCard>
  );
}

export function InvestigationManager({ notify }: { notify: Notice }) {
  const resource = useJudicialData<{ investigations: Investigation[] }>("/api/judicial/investigations", { investigations: [] });
  const complaints = useJudicialData<{ complaints: Complaint[] }>("/api/judicial/complaints", { complaints: [] });
  const [form, setForm] = useState({ title: "", description: "", complaintId: "", investigator: "" });
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      await judicialRequest("/api/judicial/investigations", "POST", form);
      setForm({ title: "", description: "", complaintId: "", investigator: "" });
      notify("success", "Investigación creada.");
      await resource.reload();
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo crear la investigación.");
    } finally {
      setBusy(false);
    }
  };
  const update = async (item: Investigation, status: string) => {
    try {
      await judicialRequest("/api/judicial/investigations", "PATCH", {
        id: item.id, status, investigator: item.investigator ?? "",
      });
      await resource.reload();
      notify("success", "Investigación actualizada.");
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo actualizar la investigación.");
    }
  };

  return (
    <div className="space-y-5">
      <JudicialCard title="Abrir investigación" description="Vincula una investigación a una denuncia o inicia una actuación de oficio.">
        <form onSubmit={(event) => void submit(event)} className="grid gap-4 md:grid-cols-2">
          <JudicialInput label="Título" required minLength={3} maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          <JudicialInput label="Investigador responsable (opcional)" maxLength={100} value={form.investigator} onChange={(event) => setForm({ ...form, investigator: event.target.value })} />
          <div className="md:col-span-2">
            <JudicialSelect label="Denuncia relacionada (opcional)" value={form.complaintId} onChange={(event) => setForm({ ...form, complaintId: event.target.value })} options={[{ value: "", label: "Investigación de oficio" }, ...complaints.data.complaints.map((item) => ({ value: item.id, label: `${item.title} — ${item.subjectName}` }))]} />
          </div>
          <div className="md:col-span-2">
            <JudicialTextarea label="Descripción y alcance" required minLength={10} maxLength={2000} rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </div>
          <JudicialButton type="submit" disabled={busy}>Crear investigación</JudicialButton>
        </form>
      </JudicialCard>
      <JudicialCard title="Investigaciones">
        <JudicialFeedback error={resource.error} loading={resource.loading} empty={!resource.loading && !resource.error && !resource.data.investigations.length} />
        <div className="space-y-3">
          {resource.data.investigations.map((item) => (
            <JudicialRecord key={item.id} title={item.title} detail={`${item.description}${item.complaint ? `\nDenuncia: ${item.complaint.title} · ${item.complaint.subjectName}` : ""}`}>
              <JudicialStatus>{item.status}</JudicialStatus>
              <div className="mt-3 flex w-full flex-wrap gap-2">
                <span className="mr-auto text-sm text-slate-500">Responsable: {item.investigator || "Sin asignar"}</span>
                {["ABIERTA", "EN_CURSO", "CERRADA"].map((status) => (
                  status !== item.status && <JudicialButton key={status} variant="secondary" onClick={() => void update(item, status)}>{status.replaceAll("_", " ")}</JudicialButton>
                ))}
              </div>
            </JudicialRecord>
          ))}
        </div>
      </JudicialCard>
    </div>
  );
}

export function CaseManager({ notify, sentencesOnly = false }: { notify: Notice; sentencesOnly?: boolean }) {
  const resource = useJudicialData<{ cases: PanelCase[] }>("/api/panel/cases", { cases: [] });
  const [form, setForm] = useState({ nuip: "", titulo: "", descripcion: "" });
  const [verdicts, setVerdicts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const cases = sentencesOnly
    ? resource.data.cases.filter((item) => item.estado === "ABIERTO" || item.estado === "SENTENCIADO")
    : resource.data.cases;

  const createCase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await judicialRequest<{ radicado: string }>("/api/panel/cases", "POST", form);
      setForm({ nuip: "", titulo: "", descripcion: "" });
      notify("success", `Caso radicado: ${result.radicado}`);
      await resource.reload();
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo radicar el caso.");
    } finally {
      setBusy(false);
    }
  };
  const setCaseStatus = async (item: PanelCase, status: string) => {
    const sentencia = verdicts[item.id] ?? item.sentencia ?? "";
    try {
      await judicialRequest("/api/panel/cases", "PATCH", { id: item.id, estado: status, sentencia });
      await resource.reload();
      notify("success", status === "SENTENCIADO" ? "Sentencia registrada." : "Caso actualizado.");
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo actualizar el caso.");
    }
  };

  return (
    <div className="space-y-5">
      {!sentencesOnly && (
        <JudicialCard title="Radicar caso" description="Registra un expediente y, si corresponde, vincúlalo a un ciudadano.">
          <form onSubmit={(event) => void createCase(event)} className="grid gap-4 md:grid-cols-2">
            <JudicialInput label="NUIP del implicado (opcional)" inputMode="numeric" value={form.nuip} onChange={(event) => setForm({ ...form, nuip: event.target.value })} />
            <JudicialInput label="Título del caso" required minLength={3} maxLength={120} value={form.titulo} onChange={(event) => setForm({ ...form, titulo: event.target.value })} />
            <div className="md:col-span-2">
              <JudicialTextarea label="Descripción" required minLength={3} maxLength={1000} rows={4} value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} />
            </div>
            <JudicialButton type="submit" disabled={busy}>Radicar caso</JudicialButton>
          </form>
        </JudicialCard>
      )}
      <JudicialCard title={sentencesOnly ? "Gestionar sentencias" : "Casos judiciales"}>
        <JudicialFeedback error={resource.error} loading={resource.loading} empty={!resource.loading && !resource.error && !cases.length} />
        <div className="space-y-3">
          {cases.map((item) => (
            <JudicialRecord key={item.id} title={`${item.radicado} · ${item.titulo}`} detail={`${item.descripcion}\n${item.citizen ? `${item.citizen.nombres} ${item.citizen.apellidos} · NUIP ${item.citizen.nuip}` : "Sin ciudadano vinculado"} · ${item.emisor} · ${dateLabel(item.createdAt)}`}>
              <JudicialStatus>{item.estado}</JudicialStatus>
              <div className="mt-3 w-full space-y-3">
                {item.sentencia && <p className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700"><b>Sentencia:</b> {item.sentencia}</p>}
                {item.estado === "ABIERTO" && (
                  <div className="flex flex-wrap gap-2">
                    <JudicialInput label="Sentencia" required minLength={3} maxLength={1000} value={verdicts[item.id] ?? ""} onChange={(event) => setVerdicts({ ...verdicts, [item.id]: event.target.value })} />
                    <JudicialButton onClick={() => void setCaseStatus(item, "SENTENCIADO")}>Registrar sentencia</JudicialButton>
                    {!sentencesOnly && <JudicialButton variant="secondary" onClick={() => void setCaseStatus(item, "ARCHIVADO")}>Archivar</JudicialButton>}
                  </div>
                )}
              </div>
            </JudicialRecord>
          ))}
        </div>
      </JudicialCard>
    </div>
  );
}

export function HearingManager({ notify }: { notify: Notice }) {
  const resource = useJudicialData<{ hearings: Hearing[] }>("/api/judicial/hearings", { hearings: [] });
  const cases = useJudicialData<{ cases: PanelCase[] }>("/api/panel/cases", { cases: [] });
  const [form, setForm] = useState({ title: "", caseId: "", scheduledAt: "", location: "", notes: "" });
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      await judicialRequest("/api/judicial/hearings", "POST", form);
      setForm({ title: "", caseId: "", scheduledAt: "", location: "", notes: "" });
      notify("success", "Audiencia programada.");
      await resource.reload();
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo programar la audiencia.");
    } finally {
      setBusy(false);
    }
  };
  const update = async (id: string, status: string) => {
    try {
      await judicialRequest("/api/judicial/hearings", "PATCH", { id, status });
      await resource.reload();
      notify("success", "Audiencia actualizada.");
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo actualizar la audiencia.");
    }
  };

  return (
    <div className="space-y-5">
      <JudicialCard title="Programar audiencia">
        <form onSubmit={(event) => void submit(event)} className="grid gap-4 md:grid-cols-2">
          <JudicialInput label="Título" required minLength={3} maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          <JudicialInput label="Fecha y hora (Bogotá)" type="datetime-local" required value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} />
          <JudicialInput label="Sala o ubicación" required maxLength={160} value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} />
          <JudicialSelect label="Caso relacionado (opcional)" value={form.caseId} onChange={(event) => setForm({ ...form, caseId: event.target.value })} options={[{ value: "", label: "Sin caso relacionado" }, ...cases.data.cases.map((item) => ({ value: item.id, label: `${item.radicado} · ${item.titulo}` }))]} />
          <div className="md:col-span-2">
            <JudicialTextarea label="Notas para los participantes" rows={3} maxLength={1000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </div>
          <JudicialButton type="submit" disabled={busy}>Guardar audiencia</JudicialButton>
        </form>
      </JudicialCard>
      <JudicialCard title="Agenda de audiencias">
        <JudicialFeedback error={resource.error} loading={resource.loading} empty={!resource.loading && !resource.error && !resource.data.hearings.length} />
        <div className="space-y-3">
          {resource.data.hearings.map((item) => (
            <JudicialRecord key={item.id} title={item.title} detail={`${dateLabel(item.scheduledAt)} · ${item.location}${item.courtCase ? ` · ${item.courtCase.radicado} ${item.courtCase.titulo}` : ""}${item.notes ? `\n${item.notes}` : ""}`}>
              <JudicialStatus>{item.status}</JudicialStatus>
              {item.status === "PROGRAMADA" && <div className="mt-3 flex w-full gap-2"><JudicialButton onClick={() => void update(item.id, "REALIZADA")}>Marcar realizada</JudicialButton><JudicialButton variant="secondary" onClick={() => void update(item.id, "CANCELADA")}>Cancelar</JudicialButton></div>}
            </JudicialRecord>
          ))}
        </div>
      </JudicialCard>
    </div>
  );
}

export function LeadershipManager({ branch, notify }: { branch: "FISCALIA" | "JUDICATURA"; notify: Notice }) {
  const path = `/api/judicial/personnel?branch=${branch}`;
  const people = useJudicialData<{ personnel: Personnel[] }>(path, { personnel: [] });
  const applicationData = useJudicialData<{ open: boolean; applications: Application[] }>(
    `/api/judicial/postulations?branch=${branch}`,
    { open: false, applications: [] },
  );
  const [form, setForm] = useState({ discordId: "", displayName: "", action: "ASCENSO", newRank: "", reason: "" });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const managePerson = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      await judicialRequest("/api/judicial/personnel", "POST", { ...form, branch });
      setForm({ discordId: "", displayName: "", action: "ASCENSO", newRank: "", reason: "" });
      notify("success", "Acción de personal registrada.");
      await people.reload();
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo registrar la acción.");
    } finally {
      setBusy(false);
    }
  };
  const togglePostulations = async () => {
    try {
      const result = await judicialRequest<{ open: boolean }>("/api/judicial/postulations", "PATCH", { branch, open: !applicationData.data.open });
      applicationData.setData((current) => ({ ...current, open: result.open }));
      notify("success", result.open ? "Postulaciones abiertas." : "Postulaciones cerradas.");
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo actualizar la convocatoria.");
    }
  };
  const decideApplication = async (application: Application, status: string) => {
    const decisionNote = notes[application.id]?.trim() ?? "";
    if (status === "RECHAZADA" && decisionNote.length < 3) {
      notify("error", "Escribe el motivo del rechazo.");
      return;
    }
    try {
      await judicialRequest("/api/judicial/postulations", "PATCH", { branch, id: application.id, status, decisionNote });
      notify("success", "Postulación revisada.");
      await applicationData.reload();
    } catch (reason) {
      notify("error", reason instanceof Error ? reason.message : "No se pudo revisar la postulación.");
    }
  };

  return (
    <div className="space-y-5">
      <JudicialCard title="Gestión de personal" description="Registro institucional interno. No modifica roles de Discord.">
        <form onSubmit={(event) => void managePerson(event)} className="grid gap-4 md:grid-cols-2">
          <JudicialInput label="ID de Discord" inputMode="numeric" required pattern="[0-9]{17,20}" value={form.discordId} onChange={(event) => setForm({ ...form, discordId: event.target.value })} />
          <JudicialInput label="Nombre del funcionario" required minLength={2} maxLength={100} value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
          <JudicialSelect label="Acción" value={form.action} onChange={(event) => setForm({ ...form, action: event.target.value })} options={[{ value: "VINCULACION", label: "Vinculación / ingreso" }, { value: "ASCENSO", label: "Ascenso" }, { value: "DESCENSO", label: "Descenso" }, { value: "DESTITUCION", label: "Destitución" }]} />
          <JudicialInput label="Nuevo cargo o rango" required={form.action !== "DESTITUCION"} disabled={form.action === "DESTITUCION"} value={form.newRank} onChange={(event) => setForm({ ...form, newRank: event.target.value })} maxLength={80} />
          <div className="md:col-span-2">
            <JudicialTextarea label="Motivo" required minLength={5} maxLength={500} rows={3} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
          </div>
          <JudicialButton type="submit" disabled={busy}>Registrar acción</JudicialButton>
        </form>
        <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
          <JudicialFeedback error={people.error} loading={people.loading} empty={!people.loading && !people.error && !people.data.personnel.length} />
          {people.data.personnel.map((person) => (
            <JudicialRecord key={person.id} title={`${person.displayName} · ${person.rank}`} detail={`Discord: ${person.discordId} · ${person.status}`}>
              <div className="mt-2 w-full space-y-1">
                {person.actions.map((action) => <p key={action.id} className="text-xs text-slate-500">{action.action}: {action.previousRank} → {action.newRank} · {action.reason} · {dateLabel(action.createdAt)}</p>)}
              </div>
            </JudicialRecord>
          ))}
        </div>
      </JudicialCard>

      <JudicialCard title="Gestión de postulaciones" description="Abre o cierra la convocatoria y revisa solicitudes enviadas desde Ciudadanía.">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
          <span className="font-semibold text-slate-800">Convocatoria: {applicationData.data.open ? "Abierta" : "Cerrada"}</span>
          <JudicialButton onClick={() => void togglePostulations()}>{applicationData.data.open ? "Cerrar postulaciones" : "Abrir postulaciones"}</JudicialButton>
        </div>
        <JudicialFeedback error={applicationData.error} loading={applicationData.loading} empty={!applicationData.loading && !applicationData.error && !applicationData.data.applications.length} />
        <div className="space-y-3">
          {applicationData.data.applications.map((application) => (
            <JudicialRecord key={application.id} title={application.applicantName} detail={`Discord: ${application.applicantId}\nExperiencia: ${application.experience}\nMotivación: ${application.motivation}\nEnviada: ${dateLabel(application.createdAt)}${application.decisionNote ? `\nNota: ${application.decisionNote}` : ""}`}>
              <JudicialStatus>{application.status}</JudicialStatus>
              {application.status === "PENDIENTE" && (
                <div className="mt-3 grid w-full gap-3 md:grid-cols-[1fr_auto_auto]">
                  <JudicialInput label="Nota de revisión" value={notes[application.id] ?? ""} onChange={(event) => setNotes({ ...notes, [application.id]: event.target.value })} />
                  <JudicialButton onClick={() => void decideApplication(application, "ACEPTADA")}>Aceptar</JudicialButton>
                  <JudicialButton variant="danger" onClick={() => void decideApplication(application, "RECHAZADA")}>Rechazar</JudicialButton>
                </div>
              )}
            </JudicialRecord>
          ))}
        </div>
      </JudicialCard>
    </div>
  );
}
