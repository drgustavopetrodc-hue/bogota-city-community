"use client";

import Link from "next/link";
import type { Citizen, PanelAccess } from "@/lib/types";
import LicenseApplicationSection from "./LicenseApplicationSection";
import VehiclePermitSection from "./VehiclePermitSection";
import { SectionHeading } from "../ui";

export default function MobilitySection({
  citizen,
  suspended,
  loading,
  notify,
  access,
  purchaseVehiclePermit,
}: {
  citizen: Citizen | null;
  suspended: boolean;
  loading: boolean;
  notify: (type: "success" | "error", text: string) => void;
  access: PanelAccess | null;
  purchaseVehiclePermit: (vehicleId: string, type: "SOAT" | "TECNOMECANICA") => Promise<boolean>;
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
      <SectionHeading
        eyebrow="Permisos vehiculares"
        title="SOAT y tecnomecánica"
        description="Compra o renueva los permisos de tus vehículos desde la Secretaría de Movilidad."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <VehiclePermitSection
          citizen={citizen}
          loading={loading}
          type="SOAT"
          purchasePermit={purchaseVehiclePermit}
        />
        <VehiclePermitSection
          citizen={citizen}
          loading={loading}
          type="TECNOMECANICA"
          purchasePermit={purchaseVehiclePermit}
        />
      </div>
      {access?.movilidad && (
        <Link href="/instituciones/movilidad" className="btn-ghost inline-flex">
          Abrir panel privado de Movilidad →
        </Link>
      )}
    </div>
  );
}
