"use client";

import type { Citizen, SanctionEntry } from "@/lib/types";
import { RecordsList, PanelCard } from "@/components/panels/shared";
import { money } from "@/lib/format";
import { formatDate } from "@/lib/panelApi";
import CitizenJudicialForms from "@/components/judicial/CitizenJudicialForms";
import SanctionsHistory from "./SanctionsHistory";

export default function AntecedentsSection({
  citizen,
  sanctions,
  suspended,
  loading,
  payFine,
}: {
  citizen: Citizen | null;
  sanctions: SanctionEntry[];
  suspended: boolean;
  loading: boolean;
  payFine: (recordId: string) => Promise<boolean>;
}) {
  const records = citizen?.registros ?? [];
  const cases = citizen?.casos ?? [];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <SanctionsHistory sanctions={sanctions} />
        <PanelCard title="Registros, multas y comparendos">
          {!citizen && <p className="mb-4 text-sm text-slate-400">Emite tu cédula para consultar los registros asociados a tu expediente.</p>}
          {citizen && (
            <p className="mb-4 text-sm text-slate-400">
              Multas pendientes:{" "}
              <b className={citizen.multas > 0 ? "text-red-300" : "text-emerald-300"}>
                $ {money.format(citizen.multas)} COP
              </b>
            </p>
          )}
          {citizen && (
            <RecordsList
              records={records}
              onPay={suspended ? undefined : (record) => void payFine(record.id)}
              busy={loading}
            />
          )}
        </PanelCard>
      </div>

      <PanelCard title="Procesos judiciales">
        {!citizen ? (
          <p className="text-sm text-slate-400">Emite tu cédula para consultar los procesos asociados a tu expediente.</p>
        ) : cases.length === 0 ? (
          <p className="text-sm text-slate-400">Sin procesos judiciales.</p>
        ) : (
          <ul className="space-y-3">
            {cases.map((item) => (
              <li key={item.id} className="glass-soft p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-butter-300">{item.radicado}</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[0.62rem] font-bold uppercase text-slate-300">{item.estado}</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-white">{item.titulo}</p>
                {item.sentencia && <p className="mt-1 text-xs text-slate-300">Sentencia: {item.sentencia}</p>}
                <p className="mt-1 text-xs text-slate-500">{item.emisor} · {formatDate(item.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
      <div className="lg:col-span-2">
        <CitizenJudicialForms />
      </div>
    </div>
  );
}
