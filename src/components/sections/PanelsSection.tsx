"use client";

import Link from "next/link";
import { useState } from "react";
import type { PanelAccess, PanelId } from "@/lib/types";
import { GoogleIcon, ShieldIcon } from "../icons";
import { PanelCard } from "../panels/shared";
import { EmptyState, SectionHeading } from "../ui";

const PANELS: {
  id: PanelId | "judicial";
  label: string;
  description: string;
  href: string;
  address: string;
}[] = [
  {
    id: "ponal",
    label: "Policía Nacional",
    description: "Multas, capturas y antecedentes policiales.",
    href: "/instituciones/ponal",
    address: "policianacional.gov.co",
  },
  {
    id: "judicial",
    label: "Fiscalía General",
    description: "Gestión judicial y fiscal de la comunidad.",
    href: "/instituciones/rama-judicial",
    address: "www.fiscalia.gov.co",
  },
  {
    id: "movilidad",
    label: "Secretaría de Movilidad",
    description: "Solicitudes de licencia, vehículos y comparendos.",
    href: "/instituciones/movilidad",
    address: "www.movilidadbogota.gov.co",
  },
  {
    id: "admin",
    label: "Administración interna",
    description: "Gestión de ciudadanos, saldos y actividad del portal.",
    href: "/instituciones/administracion",
    address: "portal interno · Bogota City",
  },
];

export default function PanelsSection({ access }: { access: PanelAccess | null }) {
  const [query, setQuery] = useState("");
  const available = PANELS.filter((panel) =>
    panel.id === "judicial"
      ? access?.fiscalia || access?.judicatura
      : access?.[panel.id],
  );
  const normalizedQuery = query.trim().toLocaleLowerCase("es-CO");
  const results = available.filter((panel) =>
    `${panel.label} ${panel.description} ${panel.address}`
      .toLocaleLowerCase("es-CO")
      .includes(normalizedQuery),
  );

  if (available.length === 0) {
    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Google · aplicaciones" title="Páginas institucionales" />
        <EmptyState
          icon={<ShieldIcon />}
          title="Sin acceso"
          text="Tu cuenta de Discord no tiene un rol con acceso a los paneles institucionales."
        />
      </div>
    );
  }

  return (
    <div className="stagger space-y-6">
      <header className="glass space-y-4 p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-white">
            <GoogleIcon className="h-7 w-7" />
          </span>
          <div>
            <p className="eyebrow">Aplicación del escritorio</p>
            <h1 className="font-display text-2xl font-semibold text-white">Google</h1>
          </div>
        </div>
        <label className="windows-google-search">
          <GoogleIcon className="h-5 w-5 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar paneles institucionales"
            aria-label="Buscar paneles institucionales"
          />
          <span className="hidden text-xs text-slate-400 sm:inline">Buscar</span>
        </label>
        <p className="text-xs leading-5 text-slate-400">
          Acceso a los paneles privados de roleplay. Se abrirán dentro de este portal y requieren el rol correspondiente en Discord.
        </p>
      </header>

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-white">
            {normalizedQuery ? "Resultados" : "Paneles disponibles"}
          </h2>
          <span className="text-xs text-slate-400">{results.length} páginas</span>
        </div>
        {results.length === 0 ? (
          <p className="glass rounded-xl px-4 py-8 text-center text-sm text-slate-400">
            No se encontraron paneles con esa búsqueda.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {results.map((panel) => (
              <Link key={panel.id} href={panel.href} className="group transition hover:-translate-y-0.5">
                <PanelCard title={panel.label}>
                  <div className="mb-3 flex items-center gap-2">
                    <span className="grid h-6 w-6 place-items-center rounded-md bg-emerald-400/10 text-emerald-300" aria-hidden="true">
                      <span className="text-xs">🔒</span>
                    </span>
                    <span className="truncate font-mono text-xs text-blue-200">{panel.address}</span>
                  </div>
                  <p className="text-sm text-slate-400">{panel.description}</p>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className="rounded-full border border-blue-300/15 bg-blue-400/10 px-2.5 py-1 text-[10px] font-semibold text-blue-200">
                      Panel privado · RP
                    </span>
                    <span className="text-xs font-semibold text-blue-300 group-hover:text-blue-200">
                      Abrir en el portal →
                    </span>
                  </div>
                </PanelCard>
              </Link>
            ))}
          </div>
        )}
      </section>

      <p className="rounded-xl border border-blue-300/10 bg-blue-400/[.04] px-4 py-3 text-xs leading-5 text-slate-400">
        Los dominios se muestran como nombres de acceso para esta simulación de roleplay. Los paneles y sus datos están alojados dentro de Bogota City Community; no son sitios oficiales del Gobierno.
      </p>
    </div>
  );
}
