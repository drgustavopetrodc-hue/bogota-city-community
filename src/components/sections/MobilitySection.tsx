"use client";

import Link from "next/link";
import type { Citizen, PanelAccess } from "@/lib/types";
import LicenseApplicationSection from "./LicenseApplicationSection";
import { SectionHeading } from "../ui";

export default function MobilitySection({
  citizen,
  suspended,
  notify,
  access,
}: {
  citizen: Citizen | null;
  suspended: boolean;
  notify: (type: "success" | "error", text: string) => void;
  access: PanelAccess | null;
}) {
  return (
    <div className="stagger space-y-6">
      <SectionHeading
        eyebrow="Secretaría Distrital de Movilidad"
        title="Licencias de conducción"
        description="Presenta el examen y consulta el estado de tu solicitud de licencia."
      />
      <LicenseApplicationSection
        citizenExists={Boolean(citizen)}
        suspended={suspended}
        notify={notify}
      />
      {access?.movilidad && (
        <Link href="/instituciones/movilidad" className="btn-ghost inline-flex">
          Abrir panel privado de Movilidad →
        </Link>
      )}
    </div>
  );
}
