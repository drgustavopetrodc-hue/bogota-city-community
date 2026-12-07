"use client";

import { formatDate } from "@/lib/panelApi";
import type { SanctionEntry } from "@/lib/types";
import { Badge, PanelCard } from "../panels/shared";

export default function SanctionsHistory({ sanctions }: { sanctions: SanctionEntry[] }) {
  const active = sanctions.some((sanction) => sanction.status === "ACTIVA");

  return (
    <PanelCard title="Mis sanciones">
      {active && (
        <p className="mb-4 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm text-red-200">
          Tienes una sanción vigente. Las operaciones y los paneles están suspendidos hasta su vencimiento o revocación.
        </p>
      )}
      {sanctions.length === 0 ? (
        <p className="text-sm text-slate-400">No tienes sanciones registradas.</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {sanctions.map((sanction) => (
            <li key={sanction.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{sanction.status}</Badge>
                <span className="text-xs text-slate-400">Nivel {sanction.nivel}</span>
              </div>
              <p className="mt-1.5 text-sm text-slate-200">{sanction.reason}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {formatDate(sanction.createdAt)} · vence {formatDate(sanction.expiresAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </PanelCard>
  );
}
