"use client";

import { useState } from "react";
import { money } from "@/lib/format";
import type { Citizen } from "@/lib/types";
import {
  vehicleCatalogGroups,
  VEHICLE_REGISTRATION_FEE,
} from "@/lib/vehicle-catalog";
import { Badge, PanelCard } from "../panels/shared";
import { SelectField } from "../ui";

const COLORS = [
  { value: "Negro", label: "Negro" },
  { value: "Blanco", label: "Blanco" },
  { value: "Gris", label: "Gris" },
  { value: "Rojo", label: "Rojo" },
  { value: "Azul", label: "Azul" },
  { value: "Verde", label: "Verde" },
  { value: "Amarillo", label: "Amarillo" },
  { value: "Plateado", label: "Plateado" },
];

export default function CitizenVehiclesSection({
  citizen,
  loading,
  purchaseVehicle,
  mode = "all",
}: {
  citizen: Citizen | null;
  loading: boolean;
  purchaseVehicle: (catalogId: string, color: string) => Promise<boolean>;
  mode?: "all" | "inventory" | "dealer";
}) {
  const [color, setColor] = useState("Negro");
  const [openGroup, setOpenGroup] = useState<number | null>(0);
  const vehicles = citizen?.vehiculos ?? [];

  return (
    <div className="space-y-6">
      {mode !== "dealer" && <PanelCard title="Mis vehículos">
        {!citizen ? (
          <p className="text-sm text-slate-400">Emite tu cédula para comprar y registrar vehículos.</p>
        ) : vehicles.length === 0 ? (
          <p className="text-sm text-slate-400">Todavía no tienes vehículos registrados.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {vehicles.map((vehicle) => (
              <li key={vehicle.id} className="glass-soft flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-semibold text-white">{vehicle.marca} {vehicle.modelo}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Placa <span className="font-mono font-bold text-butter-300">{vehicle.placa}</span>
                    {" · "}{vehicle.color}
                  </p>
                </div>
                <Badge>{vehicle.estado}</Badge>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>}

      {mode !== "inventory" && <PanelCard title="Comprar vehículo">
        <p className="mb-5 text-sm text-slate-400">
          El costo final incluye el valor del vehículo y $ {money.format(VEHICLE_REGISTRATION_FEE)} COP por registro y placa.
          El pago se descuenta primero del efectivo y luego del banco.
        </p>
        <div className="mb-5 max-w-xs">
          <SelectField label="Color" value={color} onChange={setColor} options={COLORS} />
        </div>

        <div className="space-y-4">
          {vehicleCatalogGroups.map((group, groupIndex) => (
            <details
              key={group.category}
              open={openGroup === groupIndex}
              className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]"
            >
              <summary
                onClick={(event) => {
                  event.preventDefault();
                  setOpenGroup((current) => current === groupIndex ? null : groupIndex);
                }}
                className="cursor-pointer px-4 py-3 font-display font-semibold text-white hover:bg-white/5"
              >
                {group.category}
                <span className="ml-2 text-xs font-normal text-slate-500">{group.vehicles.length} modelos</span>
              </summary>
              <ul className="divide-y divide-white/5 px-4">
                {group.vehicles.map((vehicle) => {
                  const total = vehicle.price + VEHICLE_REGISTRATION_FEE;
                  return (
                    <li key={vehicle.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-white">{vehicle.name}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Vehículo: $ {money.format(vehicle.price)} · Registro: $ {money.format(VEHICLE_REGISTRATION_FEE)}
                        </p>
                        <p className="mt-1 text-sm font-bold text-butter-300">
                          Total: $ {money.format(total)} COP
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!citizen || loading}
                        onClick={() => void purchaseVehicle(vehicle.id, color)}
                        className="btn-primary shrink-0"
                      >
                        {loading ? "Procesando…" : "Comprar"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
        </div>
      </PanelCard>}
    </div>
  );
}
