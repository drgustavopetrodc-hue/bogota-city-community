"use client";

import type { Citizen } from "@/lib/types";
import { Badge, PanelCard } from "../panels/shared";
import { formatDate } from "@/lib/panelApi";

export default function CitizenInventorySection({ citizen }: { citizen: Citizen | null }) {
  const items = citizen?.inventario ?? [];
  const licenses = citizen?.licencias ?? [];
  const vehicles = citizen?.vehiculos ?? [];

  if (!citizen) {
    return (
      <PanelCard title="Mi inventario">
        <p className="text-sm text-slate-400">Emite tu cédula para consultar el inventario de tu personaje activo.</p>
      </PanelCard>
    );
  }

  return (
    <PanelCard title="Mi inventario">
      <p className="mb-4 text-sm text-slate-400">
        Objetos, licencias y permisos del personaje activo.
      </p>
      {items.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-slate-400">
          No tienes objetos en tu inventario.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <li key={item.id} className="glass-soft flex items-start gap-3 p-4">
              <span className="text-2xl" aria-hidden="true">{item.emoji || "📦"}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white">{item.nombre}</p>
                {item.descripcion && <p className="mt-1 text-xs text-slate-400">{item.descripcion}</p>}
                <p className="mt-2 text-xs font-bold text-butter-300">Cantidad: {item.cantidad}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <section className="glass-soft mt-5 space-y-3 p-4">
        <h2 className="font-display text-lg font-semibold text-white">Vehículos registrados</h2>
        {!vehicles.length ? (
          <p className="text-sm text-slate-400">Todavía no tienes vehículos registrados.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {vehicles.map((vehicle) => (
              <li key={vehicle.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-black/10 p-3">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-white">{vehicle.marca} {vehicle.modelo}</span>
                  <span className="mt-1 block text-xs text-slate-400">
                    Placa <span className="font-mono font-bold text-butter-300">{vehicle.placa}</span> · {vehicle.color}
                  </span>
                </span>
                <Badge>{vehicle.estado}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass-soft mt-5 space-y-4 p-4">
        <h2 className="font-display text-lg font-semibold text-white">Licencias y permisos</h2>
        {licenses.length === 0 && !vehicles.some((vehicle) => vehicle.permisos?.length) ? (
          <p className="text-sm text-slate-400">No hay licencias o permisos registrados.</p>
        ) : (
          <div className="space-y-4">
            {licenses.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-200">Licencias de conducción</h3>
                <ul className="divide-y divide-white/5">
                  {licenses.map((license) => (
                    <li key={license.id} className="flex items-center justify-between gap-3 py-3">
                      <span>
                        <span className="block font-mono text-base font-bold text-butter-300">
                          {license.categoria}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          Emitida {formatDate(license.createdAt)}
                        </span>
                      </span>
                      <Badge>{license.estado}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {vehicles.map((vehicle) => {
              const permits = vehicle.permisos ?? [];
              if (!permits.length) return null;
              return (
                <div key={vehicle.id}>
                  <h3 className="mb-2 text-sm font-semibold text-slate-200">
                    Permisos · {vehicle.marca} {vehicle.modelo} · {vehicle.placa}
                  </h3>
                  <ul className="divide-y divide-white/5">
                    {permits.map((permit) => {
                      const valid = new Date(permit.validUntil).getTime() > Date.now();
                      const name = permit.tipo === "SOAT" ? "SOAT" : "Tecnomecánica";
                      return (
                        <li key={permit.id} className="flex items-center justify-between gap-3 py-3">
                          <span>
                            <span className="block font-semibold text-white">{name}</span>
                            <span className="mt-1 block text-xs text-slate-500">
                              {valid ? "Vence" : "Venció"} {formatDate(permit.validUntil)}
                            </span>
                          </span>
                          <Badge>{valid ? "VIGENTE" : "VENCIDO"}</Badge>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </PanelCard>
  );
}
