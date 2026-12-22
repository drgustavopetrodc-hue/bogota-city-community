"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { useCallback, useEffect, useState } from "react";

type ElectionSummary = {
  id: string;
  title: string;
  description: string;
  status: "OPEN" | "CLOSED";
  secretVote: boolean;
  _count: { candidates: number; voterLogs: number };
};

type Candidate = {
  id: string;
  name: string;
  partyOrRole: string | null;
  proposal: string | null;
  avatarUrl: string | null;
  votesCount?: number;
};

type ElectionDetail = {
  id: string;
  title: string;
  description: string;
  status: "OPEN" | "CLOSED";
  secretVote: boolean;
  totalVotes: number;
  hasVoted: boolean;
  canSeeResults: boolean;
  candidates: Candidate[];
};

type CandidateDraft = {
  name: string;
  partyOrRole: string;
  proposal: string;
  avatarUrl: string;
};

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la solicitud.");
  return data;
}

function BallotIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 8h14v12H5zM8 4h8v4H8zM8 12h8M8 16h5" />
    </svg>
  );
}

export default function ElectionsSection({
  session,
  isAdmin,
  onBack,
}: {
  session: Session | null;
  isAdmin: boolean;
  onBack: () => void;
}) {
  const [elections, setElections] = useState<ElectionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ElectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [secretVote, setSecretVote] = useState(true);
  const [candidates, setCandidates] = useState<CandidateDraft[]>([
    { name: "", partyOrRole: "", proposal: "", avatarUrl: "" },
    { name: "", partyOrRole: "", proposal: "", avatarUrl: "" },
  ]);

  const loadElections = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setElections(await readJson<ElectionSummary[]>(await fetch("/api/elections", { cache: "no-store" })));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar las elecciones.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setLoading(true);
    setError("");
    try {
      setDetail(await readJson<ElectionDetail>(await fetch(`/api/elections/${encodeURIComponent(id)}`, { cache: "no-store" })));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo abrir esta elección.");
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadElections();
  }, [loadElections]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const createElection = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await readJson(await fetch("/api/elections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, secretVote, candidates }),
      }));
      setTitle("");
      setDescription("");
      setCandidates([
        { name: "", partyOrRole: "", proposal: "", avatarUrl: "" },
        { name: "", partyOrRole: "", proposal: "", avatarUrl: "" },
      ]);
      setNotice("Elección creada y publicada.");
      await loadElections();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo crear la elección.");
    } finally {
      setBusy(false);
    }
  };

  const castVote = async (candidate: Candidate) => {
    if (!session) {
      signIn("discord");
      return;
    }
    if (!detail || !window.confirm(`¿Confirmas tu voto por "${candidate.name}"? Esta acción no se puede deshacer.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await readJson(await fetch(`/api/elections/${encodeURIComponent(detail.id)}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: candidate.id }),
      }));
      setNotice("Tu voto quedó registrado.");
      await loadDetail(detail.id);
      await loadElections();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo registrar tu voto.");
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async (election: ElectionSummary) => {
    const status = election.status === "OPEN" ? "CLOSED" : "OPEN";
    if (!window.confirm(`${status === "CLOSED" ? "¿Cerrar" : "¿Reabrir"} las urnas de "${election.title}"?`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await readJson(await fetch(`/api/elections/${encodeURIComponent(election.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      }));
      setNotice(status === "CLOSED" ? "Urnas cerradas." : "Elección reabierta.");
      if (selectedId === election.id) await loadDetail(election.id);
      await loadElections();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo actualizar la elección.");
    } finally {
      setBusy(false);
    }
  };

  const updateCandidate = (index: number, field: keyof CandidateDraft, value: string) => {
    setCandidates((current) => current.map((candidate, candidateIndex) =>
      candidateIndex === index ? { ...candidate, [field]: value } : candidate,
    ));
  };

  return (
    <section className="space-y-5 rounded-2xl bg-[#10141f] p-4 text-slate-100 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-300/20 pb-4">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-500/15 text-indigo-200"><BallotIcon className="h-6 w-6" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200">Bogotá RP · participación ciudadana</p>
            <h1 className="font-display text-xl font-semibold text-white">Elecciones del servidor</h1>
          </div>
        </div>
        <button type="button" onClick={onBack} className="btn-ghost !py-2">← Volver a Google</button>
      </header>

      <p className="rounded-xl border border-indigo-300/20 bg-indigo-300/5 p-3 text-sm text-indigo-100">
        Página independiente para consultar elecciones y emitir un solo voto por cuenta de Discord. Los resultados se muestran cuando cierran las urnas; el personal administrador también puede consultarlos.
      </p>

      {error && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">{notice}</p>}

      {selectedId && (
        <button
          type="button"
          onClick={() => { setSelectedId(null); setDetail(null); setError(""); setNotice(""); }}
          className="text-sm text-indigo-200 hover:underline"
        >
          ← Volver a todas las elecciones
        </button>
      )}

      {loading && <p className="py-8 text-center text-sm text-slate-400">Cargando elecciones…</p>}

      {!loading && selectedId && detail && (
        <div className="space-y-5">
          <div className="rounded-xl border border-white/10 bg-white/[.03] p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${detail.status === "OPEN" ? "bg-emerald-500/15 text-emerald-200" : "bg-slate-700 text-slate-300"}`}>
                {detail.status === "OPEN" ? "Urnas abiertas" : "Urnas cerradas"}
              </span>
              <span className="text-xs text-slate-400">{detail.totalVotes} votos · {detail.secretVote ? "voto secreto" : "voto identificable"}</span>
            </div>
            <h2 className="mt-3 font-display text-2xl font-semibold text-white">{detail.title}</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{detail.description}</p>
            {detail.hasVoted && <p className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-100">Ya emitiste tu voto en esta elección.</p>}
            {!session && detail.status === "OPEN" && <button type="button" onClick={() => signIn("discord")} className="btn-primary mt-4">Conectar Discord para votar</button>}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {detail.candidates.map((candidate) => {
              const votes = candidate.votesCount ?? 0;
              const percentage = detail.totalVotes ? Math.round((votes / detail.totalVotes) * 100) : 0;
              return (
                <article key={candidate.id} className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-white/[.03] p-4">
                  <div className="flex items-start gap-3">
                    {candidate.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={candidate.avatarUrl} alt="" className="h-12 w-12 rounded-full border border-white/10 object-cover" />
                    ) : (
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-indigo-500/20 font-semibold text-indigo-100">{candidate.name.slice(0, 2).toLocaleUpperCase("es-CO")}</span>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-semibold text-white">{candidate.name}</h3>
                      {candidate.partyOrRole && <p className="text-xs text-indigo-200">{candidate.partyOrRole}</p>}
                    </div>
                  </div>
                  {candidate.proposal && <p className="whitespace-pre-wrap text-sm text-slate-300">{candidate.proposal}</p>}
                  {detail.canSeeResults && (
                    <div>
                      <p className="mb-1 flex justify-between text-xs text-slate-300"><span>{votes} votos</span><span>{percentage}%</span></p>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-indigo-400" style={{ width: `${percentage}%` }} /></div>
                    </div>
                  )}
                  {detail.status === "OPEN" && !detail.hasVoted && (
                    <button type="button" disabled={busy} onClick={() => void castVote(candidate)} className="btn-primary w-full">
                      {busy ? "Registrando…" : session ? "Votar por esta candidatura" : "Inicia sesión para votar"}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {!loading && !selectedId && (
        <div className="space-y-6">
          {isAdmin && (
            <details className="rounded-xl border border-amber-300/20 bg-amber-300/[.03] p-4">
              <summary className="cursor-pointer font-semibold text-amber-100">Administración de elecciones</summary>
              <form onSubmit={(event) => void createElection(event)} className="mt-4 space-y-4">
                <label className="block text-sm text-slate-300">Título
                  <input required minLength={3} maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} className="input mt-1" placeholder="Ej. Elección de alcalde" />
                </label>
                <label className="block text-sm text-slate-300">Descripción y reglas
                  <textarea required minLength={5} maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} className="input mt-1 min-h-24" />
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={secretVote} onChange={(event) => setSecretVote(event.target.checked)} />
                  Voto secreto (no se guarda qué candidato eligió cada votante)
                </label>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">Candidaturas</h3>
                    <button type="button" disabled={candidates.length >= 30} onClick={() => setCandidates((current) => [...current, { name: "", partyOrRole: "", proposal: "", avatarUrl: "" }])} className="text-sm text-indigo-200 hover:underline">+ Agregar candidato</button>
                  </div>
                  {candidates.map((candidate, index) => (
                    <div key={index} className="grid gap-2 rounded-lg border border-white/10 bg-black/10 p-3 sm:grid-cols-2">
                      <input required minLength={2} maxLength={80} aria-label={`Nombre del candidato ${index + 1}`} placeholder="Nombre" value={candidate.name} onChange={(event) => updateCandidate(index, "name", event.target.value)} className="input" />
                      <input maxLength={80} aria-label={`Partido o cargo del candidato ${index + 1}`} placeholder="Partido / rol (opcional)" value={candidate.partyOrRole} onChange={(event) => updateCandidate(index, "partyOrRole", event.target.value)} className="input" />
                      <input maxLength={500} aria-label={`Propuesta del candidato ${index + 1}`} placeholder="Propuesta (opcional)" value={candidate.proposal} onChange={(event) => updateCandidate(index, "proposal", event.target.value)} className="input" />
                      <div className="flex gap-2">
                        <input maxLength={500} aria-label={`URL de imagen del candidato ${index + 1}`} placeholder="URL HTTPS de imagen (opcional)" value={candidate.avatarUrl} onChange={(event) => updateCandidate(index, "avatarUrl", event.target.value)} className="input min-w-0 flex-1" />
                        {candidates.length > 2 && <button type="button" aria-label={`Quitar candidato ${index + 1}`} onClick={() => setCandidates((current) => current.filter((_, candidateIndex) => candidateIndex !== index))} className="rounded-lg px-3 text-red-200 hover:bg-red-400/10">Quitar</button>}
                      </div>
                    </div>
                  ))}
                </div>
                <button type="submit" disabled={busy} className="btn-primary">{busy ? "Publicando…" : "Crear elección"}</button>
              </form>

              <div className="mt-5 space-y-2 border-t border-white/10 pt-4">
                <h3 className="text-sm font-semibold text-white">Cambiar estado</h3>
                {elections.map((election) => (
                  <div key={election.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-black/10 p-3">
                    <div><p className="text-sm font-medium text-white">{election.title}</p><p className="text-xs text-slate-400">{election._count.candidates} candidatos · {election._count.voterLogs} votos · {election.status === "OPEN" ? "Abierta" : "Cerrada"}</p></div>
                    <button type="button" disabled={busy} onClick={() => void toggleStatus(election)} className="btn-ghost !py-2 !text-xs">{election.status === "OPEN" ? "Cerrar urnas" : "Reabrir"}</button>
                  </div>
                ))}
              </div>
            </details>
          )}

          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-white">Elecciones disponibles</h2>
            <button type="button" onClick={() => void loadElections()} className="text-xs text-indigo-200 hover:underline">Actualizar</button>
          </div>
          {elections.length ? (
            <ul className="space-y-3">
              {elections.map((election) => (
                <li key={election.id}>
                  <button type="button" onClick={() => { setNotice(""); setSelectedId(election.id); }} className="w-full rounded-xl border border-white/10 bg-white/[.03] p-4 text-left transition hover:border-indigo-300/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs ${election.status === "OPEN" ? "bg-emerald-500/15 text-emerald-200" : "bg-slate-700 text-slate-300"}`}>{election.status === "OPEN" ? "Abierta" : "Cerrada"}</span>
                      {election.secretVote && <span className="text-xs text-slate-400">Voto secreto</span>}
                    </div>
                    <h3 className="mt-3 font-semibold text-white">{election.title}</h3>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-400">{election.description}</p>
                    <p className="mt-3 text-xs text-slate-500">{election._count.candidates} candidatos · {election._count.voterLogs} votos · Ver tarjetón →</p>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-white/10 bg-white/[.03] p-8 text-center text-sm text-slate-400">Aún no hay elecciones registradas.</p>
          )}
        </div>
      )}
    </section>
  );
}
