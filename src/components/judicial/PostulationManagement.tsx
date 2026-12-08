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
  type Notice,
} from "./common";

type Branch = "FISCALIA" | "JUDICATURA";
type QuestionOption = { label: string; points: number };
type Question = {
  id: string;
  prompt: string;
  type: "ABIERTA" | "CERRADA";
  options: QuestionOption[];
  rubric: string | null;
  maxPoints: number;
  active: boolean;
  order: number;
};
type Answer = {
  questionId: string;
  prompt: string;
  type: string;
  answer: string;
  score: number;
  maxPoints: number;
  correct?: boolean;
  feedback?: string;
};
type Application = {
  id: string;
  applicantId: string;
  applicantName: string;
  experience: string;
  motivation: string;
  answers: Answer[];
  score: number;
  maxScore: number;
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

export default function PostulationManagement({
  branch,
  notify,
}: {
  branch: Branch;
  notify: Notice;
}) {
  const data = useJudicialData<{ open: boolean; questions: Question[]; applications: Application[] }>(
    `/api/judicial/postulations?branch=${branch}&manage=1`,
    { open: false, questions: [], applications: [] },
  );
  const [form, setForm] = useState({
    id: "",
    prompt: "",
    type: "CERRADA" as "ABIERTA" | "CERRADA",
    optionsText: "Respuesta correcta | 1\nOtra respuesta | 0",
    rubric: "",
    maxPoints: "1",
    order: "0",
    active: true,
  });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const reset = () => setForm({
    id: "",
    prompt: "",
    type: "CERRADA",
    optionsText: "Respuesta correcta | 1\nOtra respuesta | 0",
    rubric: "",
    maxPoints: "1",
    order: "0",
    active: true,
  });

  const saveQuestion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const options = form.type === "CERRADA"
        ? form.optionsText.split(/\r?\n/).map((line) => {
            const separator = line.lastIndexOf("|");
            return {
              label: separator < 0 ? "" : line.slice(0, separator).trim(),
              points: separator < 0 ? NaN : Number(line.slice(separator + 1).trim()),
            };
          })
        : [];
      await judicialRequest("/api/judicial/postulations/questions", "POST", {
        branch,
        id: form.id || undefined,
        prompt: form.prompt,
        type: form.type,
        options,
        rubric: form.rubric,
        maxPoints: Number(form.maxPoints),
        order: Number(form.order),
        active: form.active,
      });
      notify("success", form.id ? "Pregunta actualizada." : "Pregunta creada.");
      reset();
      await data.reload();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo guardar la pregunta.");
    } finally {
      setBusy(false);
    }
  };

  const editQuestion = (question: Question) => setForm({
    id: question.id,
    prompt: question.prompt,
    type: question.type,
    optionsText: question.options.map((option) => `${option.label} | ${option.points}`).join("\n"),
    rubric: question.rubric ?? "",
    maxPoints: String(question.maxPoints),
    order: String(question.order),
    active: question.active,
  });

  const deleteQuestion = async (question: Question) => {
    if (!window.confirm(`¿Eliminar la pregunta "${question.prompt}"?`)) return;
    try {
      await judicialRequest("/api/judicial/postulations/questions", "DELETE", { branch, id: question.id });
      notify("success", "Pregunta eliminada.");
      await data.reload();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo eliminar la pregunta.");
    }
  };

  const toggleOpen = async () => {
    try {
      const result = await judicialRequest<{ open: boolean }>("/api/judicial/postulations", "PATCH", {
        branch,
        open: !data.data.open,
      });
      data.setData((current) => ({ ...current, open: result.open }));
      notify("success", result.open ? "Postulaciones abiertas." : "Postulaciones cerradas.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo cambiar el estado de la convocatoria.");
    }
  };

  const decide = async (application: Application, status: "ACEPTADA" | "RECHAZADA") => {
    const decisionNote = notes[application.id]?.trim() ?? "";
    if (status === "RECHAZADA" && decisionNote.length < 3) {
      notify("error", "Escribe el motivo del rechazo.");
      return;
    }
    try {
      await judicialRequest("/api/judicial/postulations", "PATCH", {
        branch,
        id: application.id,
        status,
        decisionNote,
      });
      notify("success", status === "ACEPTADA" ? "Postulación aprobada y rol institucional asignado." : "Postulación rechazada.");
      await data.reload();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo revisar la postulación.");
      await data.reload();
    }
  };

  return (
    <div className="space-y-5">
      <JudicialCard title="Convocatoria institucional" description="Al abrir o cerrar se publica un aviso en Discord con el enlace al formulario.">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
          <div>
            <p className="font-semibold text-slate-800">Estado: {data.data.open ? "Abierta" : "Cerrada"}</p>
            <p className="mt-1 text-xs text-slate-500">Las preguntas solo se pueden cambiar con la convocatoria cerrada.</p>
          </div>
          <JudicialButton onClick={() => void toggleOpen()} disabled={data.loading || (!data.data.open && !data.data.questions.some((question) => question.active))}>
            {data.data.open ? "Cerrar postulaciones" : "Abrir postulaciones"}
          </JudicialButton>
        </div>
      </JudicialCard>

      <JudicialCard title={form.id ? "Editar pregunta" : "Crear pregunta"} description="Las preguntas cerradas usan opciones con puntaje; las abiertas son evaluadas por IA usando la pauta que escribas.">
        <form onSubmit={(event) => void saveQuestion(event)} className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <JudicialInput label="Enunciado" required minLength={5} maxLength={300} value={form.prompt} onChange={(event) => setForm({ ...form, prompt: event.target.value })} />
          </div>
          <JudicialSelect
            label="Tipo de pregunta"
            value={form.type}
            onChange={(event) => setForm({ ...form, type: event.target.value as "ABIERTA" | "CERRADA" })}
            options={[{ value: "CERRADA", label: "Cerrada · selección única" }, { value: "ABIERTA", label: "Abierta · evaluada por IA" }]}
          />
          <JudicialInput label="Orden" type="number" min={0} max={1000} value={form.order} onChange={(event) => setForm({ ...form, order: event.target.value })} />
          {form.type === "CERRADA" ? (
            <div className="md:col-span-2">
              <JudicialTextarea
                label="Opciones (una por línea: texto | puntos)"
                required
                rows={5}
                value={form.optionsText}
                onChange={(event) => setForm({ ...form, optionsText: event.target.value })}
              />
              <p className="mt-1 text-xs text-slate-500">Ejemplo: “Sí | 1” y “No | 0”. Se permiten puntajes parciales.</p>
            </div>
          ) : (
            <>
              <JudicialInput label="Puntaje máximo" type="number" min={1} max={100} required value={form.maxPoints} onChange={(event) => setForm({ ...form, maxPoints: event.target.value })} />
              <label className="flex items-center gap-2 self-end pb-3 text-sm text-slate-700">
                <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
                Pregunta activa
              </label>
              <div className="md:col-span-2">
                <JudicialTextarea label="Pauta de evaluación para la IA" required minLength={10} maxLength={1500} rows={4} value={form.rubric} onChange={(event) => setForm({ ...form, rubric: event.target.value })} />
                <p className="mt-1 text-xs text-slate-500">Describe qué debe incluir una respuesta correcta. La IA sugiere puntaje; los altos mandos deciden.</p>
              </div>
            </>
          )}
          {form.type === "CERRADA" && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
              Pregunta activa
            </label>
          )}
          <div className="flex gap-2 md:col-span-2">
            <JudicialButton type="submit" disabled={busy || data.data.open}>{busy ? "Guardando…" : form.id ? "Guardar cambios" : "Crear pregunta"}</JudicialButton>
            {form.id && <JudicialButton type="button" variant="secondary" onClick={reset}>Cancelar edición</JudicialButton>}
          </div>
        </form>

        <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
          <JudicialFeedback error={data.error} loading={data.loading} empty={!data.loading && !data.error && !data.data.questions.length} />
          {data.data.questions.map((question) => (
            <JudicialRecord
              key={question.id}
              title={`${question.active ? "Activa" : "Inactiva"} · ${question.type === "ABIERTA" ? "Abierta" : "Cerrada"} · ${question.prompt}`}
              detail={question.type === "ABIERTA"
                ? `Máximo ${question.maxPoints} puntos · Pauta IA: ${question.rubric ?? "Sin pauta"}`
                : question.options.map((option) => `${option.label} (${option.points} pt)`).join("\n")}
            >
              <div className="mt-2 flex w-full flex-wrap gap-2">
                <JudicialButton variant="secondary" onClick={() => editQuestion(question)}>Editar</JudicialButton>
                <JudicialButton variant="danger" onClick={() => void deleteQuestion(question)}>Eliminar</JudicialButton>
              </div>
            </JudicialRecord>
          ))}
        </div>
      </JudicialCard>

      <JudicialCard title="Revisar postulaciones">
        <JudicialFeedback error={data.error} loading={data.loading} empty={!data.loading && !data.error && !data.data.applications.length} />
        <div className="space-y-4">
          {data.data.applications.map((application) => (
            <article key={application.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900">{application.applicantName}</h3>
                  <p className="mt-1 text-xs text-slate-500">Discord: {application.applicantId} · Enviada {dateLabel(application.createdAt)}</p>
                  <p className="mt-2 text-sm font-bold text-blue-800">Puntaje sugerido: {application.score}/{application.maxScore}</p>
                </div>
                <JudicialStatus>{application.status}</JudicialStatus>
              </div>
              <div className="mt-4 space-y-3">
                {application.answers.length ? application.answers.map((answer) => (
                  <div key={answer.questionId} className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-sm font-semibold text-slate-800">{answer.prompt}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{answer.answer}</p>
                    <p className="mt-2 text-xs font-semibold text-slate-600">
                      Puntaje: {answer.score}/{answer.maxPoints}{answer.type === "ABIERTA" ? ` · IA: ${answer.correct ? "correcta" : "incorrecta o parcial"}` : ""}
                    </p>
                    {answer.feedback && <p className="mt-1 text-xs text-slate-500">Evaluación IA: {answer.feedback}</p>}
                  </div>
                )) : (
                  <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600">
                    <p><b>Experiencia:</b> {application.experience}</p>
                    <p className="mt-2"><b>Motivación:</b> {application.motivation}</p>
                  </div>
                )}
              </div>
              {application.decisionNote && <p className="mt-3 text-sm text-slate-600">Nota: {application.decisionNote}</p>}
              {application.status === "PENDIENTE" && (
                <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto]">
                  <JudicialInput label="Nota de revisión (obligatoria al rechazar)" value={notes[application.id] ?? ""} onChange={(event) => setNotes({ ...notes, [application.id]: event.target.value })} />
                  <JudicialButton onClick={() => void decide(application, "ACEPTADA")}>Aprobar y asignar rol</JudicialButton>
                  <JudicialButton variant="danger" onClick={() => void decide(application, "RECHAZADA")}>Rechazar</JudicialButton>
                </div>
              )}
            </article>
          ))}
        </div>
      </JudicialCard>
    </div>
  );
}
