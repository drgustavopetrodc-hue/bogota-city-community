"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { useMemo, useState } from "react";
import type { PanelAccess, PanelId, Tab } from "@/lib/types";
import { GoogleIcon } from "../icons";
import DeepWebSection from "./DeepWebSection";
import ElectionsSection from "./ElectionsSection";
import CitizenJudicialForms from "@/components/judicial/CitizenJudicialForms";
import JudicialWorkspace from "@/components/judicial/JudicialWorkspace";
import InstitutionWorkspace from "@/components/InstitutionWorkspace";

type InstitutionPage = "ponal" | "movilidad" | "judicial" | "admin";

type SearchResult = {
  id: string;
  title: string;
  address: string;
  description: string;
  tab?: Tab;
  institution?: InstitutionPage;
  panel?: PanelId;
  service?: "denuncia" | "deep-web" | "elections";
};

const PUBLIC_RESULTS: SearchResult[] = [
  {
    id: "server-elections",
    title: "Elecciones del servidor · Bogotá RP",
    address: "bogota-rp.local/elecciones",
    description: "Consulta las elecciones activas y emite tu voto de forma segura con tu cuenta de Discord.",
    service: "elections",
  },
  {
    id: "deep-web-market",
    title: "Deep Web · Mercado RP",
    address: "deepweb.rp.local/mercado",
    description: "Mercado ficticio de vehículos y propiedades entre personajes. Acceso con riesgo de roleplay.",
    service: "deep-web",
  },
  {
    id: "ponal-public",
    title: "Policía Nacional · consulta de antecedentes",
    address: "policianacional.gov.co",
    description: "Consulta tus antecedentes y registros del personaje ciudadano.",
    tab: "ponal",
  },
  {
    id: "fiscalia-public",
    title: "Fiscalía General · presentar una denuncia",
    address: "www.fiscalia.gov.co",
    description: "Presenta y consulta tus denuncias ciudadanas en Bogota City.",
    service: "denuncia",
  },
  {
    id: "movilidad-public",
    title: "Secretaría Distrital de Movilidad",
    address: "www.movilidadbogota.gov.co",
    description: "Solicita tu licencia de conducción y revisa su estado.",
    tab: "movilidad",
  },
];

const PRIVATE_RESULTS: SearchResult[] = [
  {
    id: "ponal-private",
    title: "Policía Nacional · panel privado",
    address: "policianacional.gov.co/panel",
    description: "Herramientas de consulta y administración policial.",
    institution: "ponal",
    panel: "ponal",
  },
  {
    id: "fiscalia-private",
    title: "Fiscalía General · gestión institucional",
    address: "www.fiscalia.gov.co/gestion",
    description: "Gestión de denuncias e investigaciones institucionales.",
    institution: "judicial",
    panel: "fiscalia",
  },
  {
    id: "movilidad-private",
    title: "Secretaría de Movilidad · panel privado",
    address: "www.movilidadbogota.gov.co/panel",
    description: "Administración de licencias, vehículos y comparendos.",
    institution: "movilidad",
    panel: "movilidad",
  },
  {
    id: "administracion-private",
    title: "Bogota City · administración",
    address: "portal interno · Bogota City",
    description: "Gestión administrativa de ciudadanos y actividad del portal.",
    institution: "admin",
    panel: "admin",
  },
];

function GoogleWordmark() {
  return (
    <span aria-label="Google" className="select-none text-5xl font-medium tracking-tight sm:text-6xl">
      <span className="text-[#4285f4]">G</span>
      <span className="text-[#ea4335]">o</span>
      <span className="text-[#fbbc05]">o</span>
      <span className="text-[#4285f4]">g</span>
      <span className="text-[#34a853]">l</span>
      <span className="text-[#ea4335]">e</span>
    </span>
  );
}

export default function PanelsSection({
  access,
  session,
  onTab,
}: {
  access: PanelAccess | null;
  session: Session | null;
  onTab: (tab: Tab) => void;
}) {
  const [query, setQuery] = useState("");
  const [showComplaint, setShowComplaint] = useState(false);
  const [showDeepWeb, setShowDeepWeb] = useState(false);
  const [showElections, setShowElections] = useState(false);
  const [institutionPage, setInstitutionPage] = useState<InstitutionPage | null>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase("es-CO");
  const results = useMemo(() => {
    const privateResults = PRIVATE_RESULTS.filter(
      (result) => result.panel && access?.[result.panel],
    );
    return [...PUBLIC_RESULTS, ...privateResults].filter((result) =>
      `${result.title} ${result.description} ${result.address}`
        .toLocaleLowerCase("es-CO")
        .includes(normalizedQuery),
    );
  }, [access, normalizedQuery]);

  if (showDeepWeb) {
    return <DeepWebSection session={session} onBack={() => setShowDeepWeb(false)} />;
  }

  if (showElections) {
    return (
      <ElectionsSection
        session={session}
        isAdmin={Boolean(access?.admin)}
        onBack={() => setShowElections(false)}
      />
    );
  }

  if (institutionPage) {
    const result = PRIVATE_RESULTS.find((item) => item.institution === institutionPage);
    if (!access || !result?.panel || !access[result.panel]) {
      return (
        <div className="rounded-2xl bg-white p-6 text-slate-800 shadow-xl">
          <button
            type="button"
            onClick={() => setInstitutionPage(null)}
            className="mb-5 text-sm font-medium text-blue-700 hover:underline"
          >
            ← Volver a Google
          </button>
          <p className="text-sm text-slate-600">No se pudo confirmar tu acceso a este panel institucional.</p>
        </div>
      );
    }

    return (
      <div className="min-h-full text-slate-100">
        {institutionPage === "judicial" ? (
          <JudicialWorkspace access={access} embedded onBack={() => setInstitutionPage(null)} />
        ) : (
          <InstitutionWorkspace
            panel={institutionPage}
            access={access}
            embedded
            onBack={() => setInstitutionPage(null)}
            onNavigate={setInstitutionPage}
          />
        )}
      </div>
    );
  }

  if (showComplaint) {
    return (
      <div className="min-h-full rounded-2xl bg-white p-5 text-slate-800 shadow-xl sm:p-8">
        <button
          type="button"
          onClick={() => setShowComplaint(false)}
          className="mb-6 text-sm font-medium text-blue-700 hover:underline"
        >
          ← Volver a Google
        </button>
        <div className="mb-5 flex items-center gap-3">
          <GoogleIcon className="h-8 w-8" />
          <div>
            <p className="text-xs text-slate-500">www.fiscalia.gov.co › servicios › denuncias</p>
            <h1 className="text-xl font-medium text-slate-900">Fiscalía General · servicio ciudadano</h1>
          </div>
        </div>
        {session ? (
          <CitizenJudicialForms />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
            <p className="text-sm text-slate-600">Conecta Discord para presentar y consultar tus denuncias.</p>
            <button type="button" onClick={() => signIn("discord")} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
              Conectar Discord
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-full overflow-hidden rounded-2xl bg-white text-[#202124] shadow-xl">
      <header className="flex items-center justify-between border-b border-[#dadce0] px-5 py-3 text-sm text-[#5f6368] sm:px-7">
        <span className="font-medium">Buscar</span>
        <div className="flex items-center gap-4">
          <span className="hidden sm:inline">Bogota City Community</span>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#f1f3f4] text-[#5f6368]">
            <GoogleIcon className="h-5 w-5" />
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-5 pb-10 sm:px-8">
        <div className="flex flex-col items-center pt-9 sm:pt-12">
          <GoogleWordmark />
          <label className="mt-7 flex h-12 w-full max-w-[620px] items-center gap-3 rounded-full border border-[#dfe1e5] px-4 shadow-sm transition hover:shadow-md focus-within:shadow-md">
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 fill-[#9aa0a6]" aria-hidden="true">
              <path d="M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.71.71l.27.28v.78L20 21.49 21.49 20l-5.99-6Zm-5 0A4.5 4.5 0 1 1 10.5 5a4.5 4.5 0 0 1 0 9Z" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar servicios, elecciones o Deep Web"
              aria-label="Buscar servicios, elecciones o Deep Web"
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-[#202124] outline-none placeholder:text-[#80868b]"
            />
            <GoogleIcon className="h-5 w-5 shrink-0" />
          </label>
          <p className="mt-4 text-center text-xs text-[#70757a]">
            Busca servicios ciudadanos y paneles internos de roleplay
          </p>
        </div>

        <div className="mx-auto mt-10 max-w-3xl">
          <div className="mb-4 flex items-center justify-between border-b border-[#dadce0] pb-3">
            <p className="text-sm text-[#70757a]">
              {normalizedQuery ? `Resultados para “${query.trim()}”` : "Páginas institucionales"}
            </p>
            <span className="text-xs text-[#70757a]">{results.length} resultados</span>
          </div>
          {results.length ? (
            <ol className="space-y-6">
              {results.map((result) => {
                const contents = (
                  <>
                    <p className="truncate text-xs text-[#3c4043]">{result.address} <span className="text-[#70757a]">› Bogota City</span></p>
                    <h2 className="mt-1 text-xl font-normal text-[#1a0dab] group-hover:underline">{result.title}</h2>
                    <p className="mt-1 text-sm leading-6 text-[#4d5156]">{result.description}</p>
                    {result.panel && <p className="mt-1 text-xs text-[#70757a]">Acceso de personal · protegido por roles de Discord</p>}
                  </>
                );
                return (
                  <li key={result.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (result.institution) setInstitutionPage(result.institution);
                        else if (result.service === "denuncia") setShowComplaint(true);
                        else if (result.service === "deep-web") setShowDeepWeb(true);
                        else if (result.service === "elections") setShowElections(true);
                        else if (result.tab) onTab(result.tab);
                      }}
                      className="group block max-w-2xl text-left"
                    >
                      {contents}
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="py-12 text-center text-sm text-[#70757a]">No se encontraron páginas para esa búsqueda.</p>
          )}
        </div>
        <p className="mx-auto mt-10 max-w-3xl border-t border-[#dadce0] pt-4 text-xs leading-5 text-[#70757a]">
          Simulación de Google para Bogota City Community. Estos servicios pertenecen al roleplay y no son sitios oficiales del Gobierno colombiano.
        </p>
      </div>
    </div>
  );
}
