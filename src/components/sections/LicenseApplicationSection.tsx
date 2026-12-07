"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Badge, PanelCard } from "@/components/panels/shared";
import { formatDate } from "@/lib/panelApi";
import type { LicenseApplicationEntry } from "@/lib/types";

type Question = { id: string; question: string; options: string[] };
type ApplicationData = {
  questions: Question[];
  application: LicenseApplicationEntry | null;
  license: { id: string; categoria: string; estado: string; createdAt: string } | null;
  passingScore: number;
};

async function requestData<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la solicitud.");
  return data;
}

export default function LicenseApplicationSection({
  citizenExists,
  suspended,
  notify,
}: {
  citizenExists: boolean;
  suspended: boolean;
  notify: (type: "success" | "error", text: string) => void;
}) {
  const [data, setData] = useState<ApplicationData | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!citizenExists) return;
    setLoading(true);
    setLoadError(null);
    try {
      setData(await requestData<ApplicationData>("/api/citizen/license-application"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo cargar el examen.";
      setLoadError(message);
      notify("error", message);
    } finally {
      setLoading(false);
    }
  }, [citizenExists, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!data) return;
    if (answeredCount !== data.questions.length) {
      setResult(`Responde todas las preguntas antes de enviar. Llevas ${answeredCount} de ${data.questions.length}.`);
      return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      const response = await requestData<{
        score: number;
        passingScore: number;
        passed: boolean;
        application?: LicenseApplicationEntry;
      }>("/api/citizen/license-application", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (response.passed && response.application) {
        setData((current) => current ? { ...current, application: response.application! } : current);
        setResult(`Aprobaste con ${response.score}/10. Tu solicitud quedó pendiente de revisión por Movilidad.`);
      } else {
        setResult(`No se envió la solicitud: obtuviste ${response.score}/10 y necesitas al menos ${response.passingScore} correctas. Puedes intentarlo de nuevo.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo enviar la solicitud.";
      setResult(message);
      notify("error", message);
    } finally {
      setSubmitting(false);
    }
  };

  const application = data?.application;
  const pending = application?.status === "PENDIENTE";
  const approved = application?.status === "APROBADA" && Boolean(data?.license);
  const answeredCount = data?.questions.filter((question) => Number.isInteger(answers[question.id])).length ?? 0;

  if (!citizenExists) {
    return (
      <PanelCard title="Licencia de conducción B1">
        <p className="text-sm text-slate-300">Primero debes emitir tu cédula para presentar el examen y solicitar la licencia.</p>
      </PanelCard>
    );
  }

  return (
    <div className="space-y-6">
      {application && (
        <PanelCard title="Estado de tu solicitud">
          <div className="flex flex-wrap items-center gap-3">
            <Badge>{application.status}</Badge>
            <span className="text-sm text-slate-300">
              Categoría {application.categoria} · resultado {application.score}/10
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">Enviada {formatDate(application.createdAt)}</p>
          {application.reviewedBy && application.reviewedAt && (
            <p className="mt-1 text-xs text-slate-500">
              Revisada por {application.reviewedBy} · {formatDate(application.reviewedAt)}
            </p>
          )}
          {application.rejectionReason && (
            <p className="mt-3 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm text-red-200">
              Motivo del rechazo: {application.rejectionReason}
            </p>
          )}
          {approved && <p className="mt-3 text-sm text-emerald-300">Tu licencia B1 fue expedida y ya aparece en tu cédula.</p>}
          {pending && <p className="mt-3 text-sm text-slate-300">Movilidad revisará tu solicitud. No envíes otra mientras esté pendiente.</p>}
        </PanelCard>
      )}

      {data?.license && (
        <PanelCard title="Licencia B1">
          <div className="flex flex-wrap items-center gap-3">
            <Badge>{data.license.estado}</Badge>
            <span className="text-sm text-slate-300">Expedida {formatDate(data.license.createdAt)}</span>
          </div>
        </PanelCard>
      )}

      {suspended && (
        <PanelCard title="Trámite suspendido">
          <p className="text-sm text-red-200">No puedes presentar ni enviar solicitudes mientras tengas una sanción vigente. Puedes consultar el estado de una solicitud anterior.</p>
        </PanelCard>
      )}

      {!pending && !approved && !data?.license && !suspended && (
        <PanelCard title="Examen básico de conducción · Categoría B1">
          <p className="mb-5 text-sm text-slate-400">
            Responde las 10 preguntas sobre seguridad vial en Colombia. Necesitas 8 respuestas correctas para enviar la solicitud a la Secretaría de Movilidad.
          </p>
          <p className="mb-5 text-xs text-slate-500">
            Este examen es una simulación para el servidor de roleplay; no reemplaza cursos ni evaluaciones oficiales.
          </p>
          {loading ? (
            <p className="text-sm text-slate-400">Cargando preguntas…</p>
          ) : loadError ? (
            <div className="space-y-3">
              <p className="text-sm text-red-200">{loadError}</p>
              <button type="button" onClick={() => void load()} className="btn-ghost">
                Volver a cargar
              </button>
            </div>
          ) : !data ? (
            <p className="text-sm text-slate-400">No se pudieron cargar las preguntas.</p>
          ) : (
            <form className="space-y-5" onSubmit={(event) => void submit(event)}>
              <p className="text-xs font-semibold text-slate-400" aria-live="polite">
                Respondidas: {answeredCount}/{data.questions.length}
              </p>
              {data.questions.map((question, index) => (
                <fieldset key={question.id} className="glass-soft space-y-3 p-4">
                  <legend className="px-1 text-sm font-semibold text-white">
                    {index + 1}. {question.question}
                  </legend>
                  {question.options.map((option, optionIndex) => (
                    <label key={option} className="flex cursor-pointer items-start gap-2 text-sm text-slate-300">
                      <input
                        type="radio"
                        name={question.id}
                        value={optionIndex}
                        checked={answers[question.id] === optionIndex}
                        onChange={() => setAnswers((current) => ({ ...current, [question.id]: optionIndex }))}
                        className="mt-1 accent-amber-400"
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </fieldset>
              ))}
              {result && (
                <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200" role="status">
                  {result}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full"
              >
                {submitting ? "Calificando…" : "Calificar examen y enviar solicitud"}
              </button>
            </form>
          )}
        </PanelCard>
      )}
    </div>
  );
}
