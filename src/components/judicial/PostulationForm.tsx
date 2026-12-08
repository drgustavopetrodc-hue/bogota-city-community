"use client";

import Image from "next/image";
import { signIn } from "next-auth/react";
import { useState } from "react";
import {
  JudicialButton,
  JudicialFeedback,
  JudicialTextarea,
  judicialRequest,
  useJudicialData,
} from "./common";

type Branch = "FISCALIA" | "JUDICATURA";
type Question = {
  id: string;
  prompt: string;
  type: "ABIERTA" | "CERRADA";
  options: string[];
  maxPoints: number;
};
type ApplicationEntry = {
  id: string;
  status: string;
  decisionNote: string | null;
  createdAt: string;
};

const labels: Record<Branch, string> = {
  FISCALIA: "Fiscalía General",
  JUDICATURA: "Judicatura",
};
const logos: Record<Branch, string> = {
  FISCALIA: "/judicial/fiscalia.png",
  JUDICATURA: "/judicial/judicatura.png",
};
const dateLabel = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" }).format(new Date(iso));

export default function PostulationForm({
  branch,
  authenticated,
}: {
  branch: Branch;
  authenticated: boolean;
}) {
  const resource = useJudicialData<{
    open: boolean;
    questions: Question[];
    applications: ApplicationEntry[];
  }>(`/api/judicial/postulations?branch=${branch}&mine=1`, {
    open: false,
    questions: [],
    applications: [],
  });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const pending = resource.data.applications.some((application) => application.status === "PENDIENTE");
  const completedQuestions = resource.data.questions.filter((question) => answers[question.id]?.trim()).length;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await judicialRequest("/api/judicial/postulations", "POST", { branch, answers });
      setAnswers({});
      setMessage("Postulación enviada. Los altos mandos revisarán tus respuestas.");
      await resource.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo enviar la postulación.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <Image src={logos[branch]} alt={`Logo de ${labels[branch]}`} width={72} height={72} className="h-16 w-16 object-contain" />
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Postulaciones institucionales</p>
            <h1 className="mt-1 text-2xl font-extrabold">{labels[branch]}</h1>
            <p className="mt-1 text-sm text-slate-500">Responde el formulario para postularte.</p>
          </div>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <JudicialFeedback error={resource.error} loading={resource.loading} />
          {!resource.loading && !resource.error && !resource.data.open && (
            <p className="rounded-lg bg-slate-100 p-4 text-sm text-slate-600">La convocatoria está cerrada por el momento.</p>
          )}
          {resource.data.open && !authenticated && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">Inicia sesión con Discord para completar y enviar tu postulación.</p>
              <JudicialButton type="button" onClick={() => signIn("discord", { callbackUrl: window.location.href })}>
                Iniciar sesión con Discord
              </JudicialButton>
            </div>
          )}
          {resource.data.open && authenticated && pending && (
            <p className="rounded-lg bg-blue-50 p-4 text-sm text-blue-800">Ya tienes una postulación pendiente para esta institución.</p>
          )}
          {resource.data.open && authenticated && !pending && resource.data.questions.length === 0 && (
            <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">La convocatoria no tiene preguntas configuradas todavía.</p>
          )}
          {resource.data.open && authenticated && !pending && resource.data.questions.length > 0 && (
            <form onSubmit={(event) => void submit(event)} className="space-y-6">
              {resource.data.questions.some((question) => question.type === "ABIERTA") && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  Las respuestas abiertas se enviarán a la IA configurada (Groq) para sugerir una evaluación; los altos mandos toman la decisión final. No incluyas datos personales sensibles.
                </p>
              )}
              <p className="text-xs font-semibold text-slate-500" aria-live="polite">
                Respondidas: {completedQuestions}/{resource.data.questions.length}
              </p>
              {resource.data.questions.map((question, index) => (
                <fieldset key={question.id} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <legend className="px-1 text-sm font-bold text-slate-800">
                    {index + 1}. {question.prompt}
                  </legend>
                  {question.type === "CERRADA" ? (
                    <div className="space-y-2">
                      {question.options.map((option) => (
                        <label key={option} className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
                          <input
                            type="radio"
                            name={question.id}
                            value={option}
                            checked={answers[question.id] === option}
                            onChange={() => setAnswers((current) => ({ ...current, [question.id]: option }))}
                            className="mt-1"
                          />
                          <span>{option}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <JudicialTextarea
                      label={`Respuesta · hasta ${question.maxPoints} puntos`}
                      required
                      minLength={5}
                      maxLength={2000}
                      rows={4}
                      value={answers[question.id] ?? ""}
                      onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                    />
                  )}
                </fieldset>
              ))}
              {message && <p role="status" className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">{message}</p>}
              <JudicialButton type="submit" disabled={submitting || completedQuestions !== resource.data.questions.length}>
                {submitting ? "Evaluando y enviando…" : "Enviar postulación"}
              </JudicialButton>
            </form>
          )}
        </section>

        {resource.data.applications.filter((application) => application.status !== "PENDIENTE").map((application) => (
          <section key={application.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            Postulación del {dateLabel(application.createdAt)}: <b>{application.status}</b>
            {application.decisionNote ? ` — ${application.decisionNote}` : ""}
          </section>
        ))}
      </div>
    </main>
  );
}
