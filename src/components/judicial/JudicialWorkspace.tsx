"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import type { Message, PanelAccess } from "@/lib/types";
import {
  CaseManager,
  ComplaintManager,
  HearingManager,
  InvestigationManager,
  LeadershipManager,
} from "./sections";

type SectionId =
  | "complaints"
  | "investigations"
  | "fiscalia-leadership"
  | "cases"
  | "hearings"
  | "sentences"
  | "judicatura-leadership";
type NavigationItem = { id: SectionId; label: string; permission: keyof PanelAccess };

const GROUPS: { title: string; items: NavigationItem[] }[] = [
  {
    title: "Fiscalía General",
    items: [
      { id: "complaints", label: "Gestionar denuncias", permission: "fiscalia" },
      { id: "investigations", label: "Gestionar investigaciones", permission: "fiscalia" },
      { id: "fiscalia-leadership", label: "Altos mandos · Fiscalía", permission: "fiscaliaMando" },
    ],
  },
  {
    title: "Judicatura",
    items: [
      { id: "cases", label: "Gestionar casos", permission: "judicatura" },
      { id: "hearings", label: "Programar audiencias", permission: "judicatura" },
      { id: "sentences", label: "Gestionar sentencias", permission: "judicatura" },
      { id: "judicatura-leadership", label: "Altos mandos · Judicatura", permission: "judicaturaMando" },
    ],
  },
];

const TITLES: Record<SectionId, string> = {
  complaints: "Gestionar denuncias",
  investigations: "Gestionar investigaciones",
  "fiscalia-leadership": "Altos mandos de Fiscalía",
  cases: "Gestionar casos",
  hearings: "Programar audiencias",
  sentences: "Gestionar sentencias",
  "judicatura-leadership": "Altos mandos de Judicatura",
};

function firstAvailable(groups: typeof GROUPS, access: PanelAccess): SectionId {
  return groups.flatMap((group) => group.items).find((item) => access[item.permission])?.id ?? "cases";
}

export default function JudicialWorkspace({
  access,
  embedded = false,
  onBack,
}: {
  access: PanelAccess;
  embedded?: boolean;
  onBack?: () => void;
}) {
  const [active, setActive] = useState<SectionId>(() => firstAvailable(GROUPS, access));
  const [message, setMessage] = useState<Message | null>(null);
  const notify = useCallback((type: Message["type"], text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 4500);
  }, []);
  const permittedGroups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => access[item.permission]),
  })).filter((group) => group.items.length > 0);

  const current = permittedGroups.flatMap((group) => group.items).find((item) => item.id === active);
  const currentId = current?.id ?? firstAvailable(GROUPS, access);

  return (
    <main className={`judicial-page ${embedded ? "judicial-page-embedded min-h-full bg-transparent" : "min-h-screen bg-slate-50"} text-slate-900`}>
      <div className="mx-auto max-w-[1600px] lg:flex">
        <aside className="border-b border-slate-200 bg-white px-4 py-5 lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:px-5 lg:py-7">
          <div className="mb-6 flex items-start justify-between gap-3 lg:block">
            <div>
              <p className="text-[0.65rem] font-bold uppercase tracking-[0.2em] text-blue-700">Bogotá City · Instituciones</p>
              <h1 className="mt-2 text-xl font-extrabold tracking-tight text-slate-950">Rama Judicial</h1>
              <p className="mt-1 text-xs text-slate-500">Fiscalía General · Judicatura</p>
            </div>
            {embedded ? (
              <button
                type="button"
                onClick={onBack}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 lg:mt-5"
              >
                Google
              </button>
            ) : (
              <Link href="/" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 lg:mt-5">
                Portal
              </Link>
            )}
          </div>
          <nav aria-label="Subsecciones judiciales" className="space-y-6">
            {permittedGroups.map((group) => (
              <div key={group.title}>
                <h2 className="mb-2 px-2 text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  {group.title}
                </h2>
                <ul className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1 lg:overflow-visible">
                  {group.items.map((item) => (
                    <li key={item.id} className="shrink-0">
                      <button
                        type="button"
                        aria-current={currentId === item.id ? "page" : undefined}
                        onClick={() => setActive(item.id)}
                        className={`w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition ${
                          currentId === item.id
                            ? "bg-blue-50 text-blue-800 ring-1 ring-blue-100"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"
                        }`}
                      >
                        {item.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <p className="mt-8 hidden rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-500 lg:block">
            Los permisos de cada sección dependen de tu rol institucional en Discord.
          </p>
        </aside>

        <section className="min-w-0 flex-1 px-4 py-6 sm:px-7 lg:px-10 lg:py-9">
          <header className="mb-7 border-b border-slate-200 pb-5">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Panel institucional</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">{TITLES[currentId]}</h2>
            <p className="mt-2 text-sm text-slate-500">
              Área privada de gestión y consulta de la Rama Judicial.
            </p>
          </header>

          {currentId === "complaints" && <ComplaintManager notify={notify} />}
          {currentId === "investigations" && <InvestigationManager notify={notify} />}
          {currentId === "fiscalia-leadership" && <LeadershipManager branch="FISCALIA" notify={notify} />}
          {currentId === "cases" && <CaseManager notify={notify} />}
          {currentId === "hearings" && <HearingManager notify={notify} />}
          {currentId === "sentences" && <CaseManager notify={notify} sentencesOnly />}
          {currentId === "judicatura-leadership" && <LeadershipManager branch="JUDICATURA" notify={notify} />}
        </section>
      </div>
      {message && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border bg-white px-4 py-3 text-sm shadow-lg ${
            message.type === "success" ? "border-emerald-200 text-emerald-800" : "border-red-200 text-red-800"
          }`}
        >
          {message.text}
        </div>
      )}
    </main>
  );
}
