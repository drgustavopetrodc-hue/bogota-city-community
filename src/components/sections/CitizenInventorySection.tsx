"use client";

import type { Citizen } from "@/lib/types";
import { PanelCard } from "../panels/shared";

export default function CitizenInventorySection({ citizen }: { citizen: Citizen | null }) {
  const items = citizen?.inventario ?? [];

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
        Objetos del personaje activo, sincronizados con el inventario del bot.
      </p>
      {items.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-slate-400">
          Tu inventario está vacío.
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
    </PanelCard>
  );
}
