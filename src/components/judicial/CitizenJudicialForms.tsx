"use client";

import { useState } from "react";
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
} from "./common";

type ComplaintEntry = {
  id: string;
  title: string;
  subjectName: string;
  category: string;
  description: string;
  status: string;
  createdAt: string;
};
type ApplicationEntry = {
  id: string;
  applicantName: string;
  status: string;
  decisionNote: string | null;
  createdAt: string;
};

const dateLabel = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" }).format(new Date(iso));

export default function CitizenJudicialForms() {
  const complaints = useJudicialData<{ complaints: ComplaintEntry[] }>(
    "/api/judicial/complaints?mine=1",
    { complaints: [] },
  );
  const [complaint, setComplaint] = useState({
    title: "",
    subjectName: "",
    category: "DELITO",
    description: "",
  });
  const [sendingComplaint, setSendingComplaint] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const submitComplaint = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSendingComplaint(true);
    setNotice(null);
    try {
      await judicialRequest("/api/judicial/complaints", "POST", complaint);
      setComplaint({ title: "", subjectName: "", category: "DELITO", description: "" });
      setNotice("Denuncia enviada a la Fiscalía General.");
      await complaints.reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar la denuncia.");
    } finally {
      setSendingComplaint(false);
    }
  };

  return (
    <div className="space-y-6">
      <JudicialCard title="Presentar una denuncia" description="Este formulario llega de forma privada a la Fiscalía General. Evita incluir información que no sea pertinente.">
        <form onSubmit={(event) => void submitComplaint(event)} className="grid gap-4 md:grid-cols-2">
          <JudicialInput label="Título" required minLength={5} maxLength={120} value={complaint.title} onChange={(event) => setComplaint({ ...complaint, title: event.target.value })} />
          <JudicialInput label="Persona denunciada" required minLength={2} maxLength={120} value={complaint.subjectName} onChange={(event) => setComplaint({ ...complaint, subjectName: event.target.value })} />
          <JudicialSelect label="Categoría" value={complaint.category} onChange={(event) => setComplaint({ ...complaint, category: event.target.value })} options={[{ value: "DELITO", label: "Delito" }, { value: "CORRUPCION", label: "Corrupción" }, { value: "CONVIVENCIA", label: "Convivencia" }, { value: "OTRO", label: "Otro" }]} />
          <div className="md:col-span-2">
            <JudicialTextarea label="Relato de los hechos" required minLength={20} maxLength={2000} rows={5} value={complaint.description} onChange={(event) => setComplaint({ ...complaint, description: event.target.value })} />
          </div>
          {notice && <p role="status" className="md:col-span-2 text-sm text-blue-700">{notice}</p>}
          <JudicialButton type="submit" disabled={sendingComplaint}>Enviar denuncia</JudicialButton>
        </form>
      </JudicialCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <JudicialCard title="Mis denuncias">
          <JudicialFeedback error={complaints.error} loading={complaints.loading} empty={!complaints.loading && !complaints.error && !complaints.data.complaints.length} />
          <div className="space-y-3">
            {complaints.data.complaints.map((item) => (
              <JudicialRecord key={item.id} title={item.title} detail={`${item.category} · Denunciado: ${item.subjectName} · ${dateLabel(item.createdAt)}\n${item.description}`}>
                <JudicialStatus>{item.status}</JudicialStatus>
              </JudicialRecord>
            ))}
          </div>
        </JudicialCard>

        <div className="space-y-5">
          <PostulationCard branch="FISCALIA" label="Fiscalía General" />
          <PostulationCard branch="JUDICATURA" label="Judicatura" />
        </div>
      </div>
    </div>
  );
}

function PostulationCard({ branch, label }: { branch: "FISCALIA" | "JUDICATURA"; label: string }) {
  const resource = useJudicialData<{ open: boolean; applications: ApplicationEntry[] }>(
    `/api/judicial/postulations?branch=${branch}&mine=1`,
    { open: false, applications: [] },
  );
  const [form, setForm] = useState({ experience: "", motivation: "" });
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const pending = resource.data.applications.some((application) => application.status === "PENDIENTE");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await judicialRequest("/api/judicial/postulations", "POST", { ...form, branch });
      setForm({ experience: "", motivation: "" });
      setMessage("Postulación enviada.");
      await resource.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo enviar la postulación.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <JudicialCard title={`Postularse · ${label}`}>
      <JudicialFeedback error={resource.error} loading={resource.loading} />
      {resource.data.open ? (
        pending ? (
          <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">Ya tienes una postulación pendiente en esta institución.</p>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <JudicialTextarea label="Experiencia relacionada" required minLength={10} maxLength={2000} rows={3} value={form.experience} onChange={(event) => setForm({ ...form, experience: event.target.value })} />
            <JudicialTextarea label="¿Por qué quieres postularte?" required minLength={20} maxLength={2000} rows={3} value={form.motivation} onChange={(event) => setForm({ ...form, motivation: event.target.value })} />
            {message && <p role="status" className="text-sm text-blue-700">{message}</p>}
            <JudicialButton type="submit" disabled={submitting}>Enviar postulación</JudicialButton>
          </form>
        )
      ) : (
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Las postulaciones están cerradas por el momento.</p>
      )}
      {resource.data.applications.filter((application) => application.status !== "PENDIENTE").map((application) => (
        <p key={application.id} className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          Postulación del {dateLabel(application.createdAt)}: {application.status}
          {application.decisionNote ? ` — ${application.decisionNote}` : ""}
        </p>
      ))}
    </JudicialCard>
  );
}
