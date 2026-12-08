"use client";

import Link from "next/link";
import type { PanelAccess, PanelId } from "@/lib/types";
import { PanelCard } from "../panels/shared";
import { EmptyState, SectionHeading } from "../ui";
import { ShieldIcon } from "../icons";

const PANELS: { id: PanelId | "judicial"; label: string; description: string; href: string }[] = [
  { id: "ponal", label: "Policía Nacional", description: "Multas, capturas y antecedentes policiales.", href: "/instituciones/ponal" },
  { id: "movilidad", label: "Secretaría de Movilidad", description: "Solicitudes de licencia, vehículos y comparendos.", href: "/instituciones/movilidad" },
  { id: "judicial", label: "Rama Judicial", description: "Fiscalía General y Judicatura.", href: "/instituciones/rama-judicial" },
  { id: "admin", label: "Administración", description: "Gestión de ciudadanos, saldos y registro de actividad.", href: "/instituciones/administracion" },
];

export default function PanelsSection({ access }: { access: PanelAccess | null }) {
  const available = PANELS.filter((panel) =>
    panel.id === "judicial" ? access?.fiscalia || access?.judicatura : access?.[panel.id],
  );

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

  return (
    <div className="stagger space-y-6">
      <SectionHeading eyebrow="Instituciones" title="Páginas institucionales" description="Cada área tiene su propia página privada. Solo verás las que permite tu rol de Discord." />
      <div className="grid gap-4 md:grid-cols-2">
        {available.map((panel) => (
          <Link key={panel.id} href={panel.href} className="transition hover:-translate-y-0.5">
            <PanelCard title={panel.label}>
              <p className="text-sm text-slate-400">{panel.description}</p>
              <span className="mt-4 inline-flex text-xs font-bold uppercase tracking-wider text-butter-300">
                Abrir página →
              </span>
            </PanelCard>
          </Link>
        ))}
      </div>
    </div>
  );
}
