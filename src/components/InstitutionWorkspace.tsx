"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import AdminPanel from "@/components/panels/AdminPanel";
import CortePanel from "@/components/panels/CortePanel";
import MovilidadPanel from "@/components/panels/MovilidadPanel";
import PonalPanel from "@/components/panels/PonalPanel";
import { PanelCard } from "@/components/panels/shared";
import { Toast } from "@/components/ui";
import type { Message, PanelAccess } from "@/lib/types";
import { SectionHeading } from "./ui";

type LegacyInstitution = "ponal" | "movilidad" | "corte" | "admin";

const INSTITUTIONS: { id: "ponal" | "movilidad" | "judicial"; title: string; description: string; href: string }[] = [
  { id: "ponal", title: "Policía Nacional", description: "Multas, capturas, antecedentes e historial policial.", href: "/instituciones/ponal" },
  { id: "movilidad", title: "Secretaría de Movilidad", description: "Solicitudes de licencia, vehículos y comparendos.", href: "/instituciones/movilidad" },
  { id: "judicial", title: "Rama Judicial", description: "Fiscalía General y Judicatura.", href: "/instituciones/rama-judicial" },
];

const PAGE: Record<Exclude<LegacyInstitution, "admin">, { title: string; description: string }> = {
  ponal: { title: "Policía Nacional", description: "Gestión de registros, multas, capturas y antecedentes." },
  movilidad: { title: "Secretaría de Movilidad", description: "Gestión de licencias, solicitudes, vehículos y comparendos." },
  corte: { title: "Rama Judicial", description: "Gestión de casos judiciales, sentencias y sanciones." },
};

function InstitutionPanel({
  panel,
  notify,
}: {
  panel: Exclude<LegacyInstitution, "admin">;
  notify: (type: Message["type"], text: string) => void;
}) {
  if (panel === "ponal") return <PonalPanel notify={notify} />;
  if (panel === "movilidad") return <MovilidadPanel notify={notify} />;
  return <CortePanel notify={notify} />;
}

export default function InstitutionWorkspace({
  panel,
  access,
}: {
  panel: LegacyInstitution;
  access: PanelAccess;
}) {
  const [message, setMessage] = useState<Message | null>(null);
  const notify = useCallback((type: Message["type"], text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 4500);
  }, []);

  if (panel === "admin") {
    return (
      <main className="mx-auto min-h-screen max-w-6xl space-y-6 px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <div className="space-y-6">
          <Link href="/" className="btn-ghost inline-flex">Volver al portal</Link>
          <SectionHeading eyebrow="Institución" title="Administración" description="Gestión de ciudadanos, saldos, sanciones y actividad." />
          <AdminPanel notify={notify} />
          <Toast message={message} />
        </div>
      </main>
    );
  }

  const current = PAGE[panel];
  const otherInstitutions = INSTITUTIONS.filter((institution) =>
    institution.id !== panel &&
    (institution.id === "judicial" ? access.fiscalia || access.judicatura : access[institution.id]),
  );

  return (
    <main className="mx-auto min-h-screen max-w-6xl space-y-6 px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="btn-ghost inline-flex">Volver al portal</Link>
          <nav aria-label="Páginas institucionales" className="flex flex-wrap gap-2">
            {otherInstitutions.map((institution) => (
              <Link key={institution.id} href={institution.href} className="btn-ghost !px-3 !py-2 text-xs">
                {institution.title}
              </Link>
            ))}
            {access.admin && (
              <Link href="/instituciones/administracion" className="btn-ghost !px-3 !py-2 text-xs">
                Administración
              </Link>
            )}
          </nav>
        </div>
        <SectionHeading eyebrow="Institución" title={current.title} description={current.description} />
        <PanelCard title="Acceso institucional">
          <p className="text-sm text-slate-400">
            Esta página es privada y está vinculada a tu sesión de Discord y al rol institucional asignado.
          </p>
        </PanelCard>
        <InstitutionPanel panel={panel} notify={notify} />
        <Toast message={message} />
      </div>
    </main>
  );
}
