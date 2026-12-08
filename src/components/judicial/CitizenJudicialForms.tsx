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
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const submitComplaint = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      await judicialRequest("/api/judicial/complaints", "POST", complaint);
      setComplaint({ title: "", subjectName: "", category: "DELITO", description: "" });
      setNotice("Denuncia enviada a la Fiscalía General.");
      await complaints.reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar la denuncia.");
    } finally {
      setSending(false);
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
          <JudicialButton type="submit" disabled={sending}>Enviar denuncia</JudicialButton>
        </form>
      </JudicialCard>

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
    </div>
  );
}
