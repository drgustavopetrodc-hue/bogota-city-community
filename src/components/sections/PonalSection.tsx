"use client";

import Link from "next/link";
import type { Citizen, PanelAccess, SanctionEntry } from "@/lib/types";
import AntecedentsSection from "./AntecedentsSection";
import { SectionHeading } from "../ui";

export default function PonalSection({
  citizen,
  sanctions,
  loading,
  payFine,
  access,
}: {
  citizen: Citizen | null;
  sanctions: SanctionEntry[];
  loading: boolean;
  payFine: (recordId: string) => Promise<boolean>;
  access: PanelAccess | null;
}) {
  const suspended = sanctions.some((sanction) => sanction.status === "ACTIVA");

  return (
    <div className="stagger space-y-6">
      <SectionHeading
        eyebrow="Policía Nacional · servicio ciudadano"
        title="Consulta de antecedentes"
        description="Consulta tus registros, sanciones y procesos asociados al personaje activo."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <article className="glass border-emerald-300/20 p-4">
          <p className="text-sm font-semibold text-emerald-200">Consulta pública</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            Disponible para ciudadanos autenticados. Cada persona solo puede consultar su propio expediente.
          </p>
        </article>
        <article className="glass border-blue-300/20 p-4">
          <p className="text-sm font-semibold text-blue-200">Panel privado PONAL</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            Herramientas policiales y búsquedas administrativas protegidas por roles de Discord.
          </p>
          {access?.ponal ? (
            <Link href="/instituciones/ponal" className="mt-3 inline-flex text-xs font-bold text-blue-200 hover:text-white">
              Abrir panel privado →
            </Link>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Requiere autorización del personal policial.</p>
          )}
        </article>
      </div>
      <AntecedentsSection
        citizen={citizen}
        sanctions={sanctions}
        suspended={suspended}
        loading={loading}
        payFine={payFine}
      />
    </div>
  );
}
