"use client";

import { useEffect, useState } from "react";
import type { PanelAccess, PanelId } from "@/lib/types";
import AdminPanel from "../panels/AdminPanel";
import CortePanel from "../panels/CortePanel";
import MovilidadPanel from "../panels/MovilidadPanel";
import PonalPanel from "../panels/PonalPanel";
import type { Notify } from "../panels/shared";
import { EmptyState, SectionHeading } from "../ui";
import { ShieldIcon } from "../icons";

const PANELS: { id: PanelId; label: string; description: string }[] = [
  { id: "ponal", label: "Ponal", description: "Policía Nacional: multas, capturas y antecedentes." },
  { id: "movilidad", label: "Movilidad", description: "Secretaría de Movilidad: licencias, vehículos y comparendos." },
  { id: "corte", label: "Corte Suprema", description: "Casos, sentencias y sanciones judiciales." },
  { id: "admin", label: "Administración", description: "Gestión de ciudadanos, saldos y registro de actividad." },
];

export default function PanelsSection({ access, notify }: { access: PanelAccess | null; notify: Notify }) {
  const available = PANELS.filter((panel) => access?.[panel.id]);
  const [active, setActive] = useState<PanelId | null>(null);

  useEffect(() => {
    if (!active && available.length > 0) setActive(available[0].id);
  }, [active, available]);

  if (available.length === 0) {
    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Instituciones" title="Paneles" />
        <EmptyState
          icon={<ShieldIcon />}
          title="Sin acceso"
          text="Tu cuenta de Discord no tiene un rol con acceso a los paneles institucionales."
        />
      </div>
    );
  }

  const current = available.find((panel) => panel.id === active) ?? available[0];

  return (
    <div className="stagger space-y-6">
      <SectionHeading eyebrow="Instituciones" title={current.label} description={current.description} />

      {available.length > 1 && (
        <div role="tablist" aria-label="Paneles" className="flex flex-wrap gap-1 rounded-xl bg-black/25 p-1 sm:inline-flex">
          {available.map((panel) => (
            <button
              key={panel.id}
              type="button"
              role="tab"
              aria-selected={current.id === panel.id}
              onClick={() => setActive(panel.id)}
              className={`rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                current.id === panel.id ? "bg-butter-300 text-ink-950" : "text-slate-300 hover:bg-white/10"
              }`}
            >
              {panel.label}
            </button>
          ))}
        </div>
      )}

      {/* key = al cambiar de panel se reinicia su estado */}
      <div key={current.id}>
        {current.id === "ponal" && <PonalPanel notify={notify} />}
        {current.id === "movilidad" && <MovilidadPanel notify={notify} />}
        {current.id === "corte" && <CortePanel notify={notify} />}
        {current.id === "admin" && <AdminPanel notify={notify} />}
      </div>
    </div>
  );
}
