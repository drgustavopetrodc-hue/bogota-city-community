"use client";

import { useState } from "react";
import { money } from "@/lib/format";
import { formatDate } from "@/lib/panelApi";
import { VEHICLE_PERMIT_VALIDITY_DAYS, VEHICLE_PERMIT_PRICE } from "@/lib/vehicle-catalog";
import type { Citizen } from "@/lib/types";
import { Badge, PanelCard } from "../panels/shared";

export default function VehiclePermitSection({
  citizen,
  loading,
  type,
  purchasePermit,
}: {
  citizen: Citizen | null;
  loading: boolean;
  type: "SOAT" | "TECNOMECANICA";
  purchasePermit: (vehicleId: string, type: "SOAT" | "TECNOMECANICA") => Promise<boolean>;
}) {
  const vehicles = citizen?.vehiculos ?? [];
  const [selectedVehicleId, setSelectedVehicleId] = useState("");
  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === selectedVehicleId) ?? vehicles[0];
  const label = type === "SOAT" ? "SOAT" : "Tecnomecánica";
  const permit = selectedVehicle?.permisos?.find((item) => item.tipo === type);
  const valid = permit ? new Date(permit.validUntil).getTime() > Date.now() : false;

  return (
    <PanelCard title="SOAT y tecnomecánica">
      {!citizen ? (
        <p className="text-sm text-slate-400">Emite tu cédula para comprar permisos vehiculares.</p>
      ) : vehicles.length === 0 ? (
        <p className="text-sm text-slate-400">Primero compra un vehículo en la subsección “Mis vehículos”.</p>
      ) : (
        <>
          <label className="mb-5 block max-w-xl">
            <span className="label">Vehículo</span>
            <select
              value={selectedVehicle?.id ?? ""}
              onChange={(event) => setSelectedVehicleId(event.target.value)}
              className="input"
            >
              {vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.marca} {vehicle.modelo} · {vehicle.placa}
                </option>
              ))}
            </select>
          </label>

          {selectedVehicle && (
            <section className="glass-soft max-w-xl space-y-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-white">{label}</h3>
                <Badge>{valid ? "VIGENTE" : permit ? "VENCIDO" : "NO COMPRADO"}</Badge>
              </div>
              {permit && (
                <p className="text-xs text-slate-400">
                  {valid ? "Vence" : "Venció"}: {formatDate(permit.validUntil)}
                </p>
              )}
              <p className="text-sm font-bold text-butter-300">
                $ {money.format(VEHICLE_PERMIT_PRICE)} COP · vigencia de {VEHICLE_PERMIT_VALIDITY_DAYS} días
              </p>
              <button
                type="button"
                disabled={loading}
                onClick={() => void purchasePermit(selectedVehicle.id, type)}
                className="btn-primary w-full"
              >
                {loading ? "Procesando…" : valid ? `Renovar ${label}` : `Comprar ${label}`}
              </button>
            </section>
          )}
        </>
      )}
    </PanelCard>
  );
}
