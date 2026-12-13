"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { useState } from "react";
import { money } from "@/lib/format";
import { formatDate } from "@/lib/panelApi";
import type { BankAction, Citizen, Tab, VehicleInvoice } from "@/lib/types";
import { ArrowDownIcon, ArrowUpRightIcon, DiscordIcon, IdIcon, WalletIcon } from "../icons";
import { Badge } from "../panels/shared";
import { EmptyState, FormField, SectionHeading } from "../ui";

const ACTIONS: { id: BankAction; label: string; hint: string; needsDestination: boolean }[] = [
  { id: "transferir", label: "Transferir", hint: "Envía dinero del banco a otro ciudadano.", needsDestination: true },
  { id: "retirar", label: "Retirar", hint: "Pasa dinero del banco a tu efectivo.", needsDestination: false },
  { id: "consignar", label: "Consignar", hint: "Pasa dinero de tu efectivo al banco.", needsDestination: false },
];

export default function EconomySection({
  session,
  citizen,
  invoices,
  loading,
  operateBank,
  payInvoice,
  onTab,
}: {
  session: Session | null;
  citizen: Citizen | null;
  invoices: VehicleInvoice[];
  loading: boolean;
  operateBank: (
    action: BankAction,
    payload: { destinoNuip: string; monto: number; concepto: string },
  ) => Promise<boolean>;
  payInvoice: (invoiceId: string) => Promise<boolean>;
  onTab: (tab: Tab) => void;
}) {
  const [subsection, setSubsection] = useState<"banco" | "facturas">("banco");
  const [action, setAction] = useState<BankAction>("transferir");
  const [destinationNuip, setDestinationNuip] = useState("");
  const [amount, setAmount] = useState("");
  const [concept, setConcept] = useState("");

  if (!session) {
    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Bancolombia · banca ciudadana" title="Bancolombia" />
        <EmptyState
          icon={<WalletIcon />}
          title="Consulta tu cuenta"
          text="Inicia sesión con Discord para ver tus saldos y operar con tu banco."
          action={
            <button type="button" onClick={() => signIn("discord")} className="btn-discord">
              <DiscordIcon className="text-base" />
              Iniciar sesión con Discord
            </button>
          }
        />
      </div>
    );
  }

  if (!citizen) {
    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Bancolombia · banca ciudadana" title="Bancolombia" />
        <EmptyState
          icon={<IdIcon />}
          title="Primero, tu cédula"
          text="Necesitas registrar tu cédula para abrir una cuenta bancaria."
          action={
            <button type="button" onClick={() => onTab("cedula")} className="btn-primary">
              Tramitar cédula
            </button>
          }
        />
      </div>
    );
  }

  const current = ACTIONS.find((item) => item.id === action) ?? ACTIONS[0];

  const submit = async () => {
    const ok = await operateBank(action, {
      destinoNuip: destinationNuip,
      monto: Number(amount),
      concepto: concept,
    });
    if (ok) {
      setDestinationNuip("");
      setAmount("");
      setConcept("");
    }
  };

  return (
    <div className="stagger space-y-6">
      <SectionHeading
        eyebrow="Bancolombia · banca ciudadana"
        title="Bancolombia"
        description={`Cuenta asociada a la C.C. ${citizen.nuip}`}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Balance label="Efectivo" value={citizen.efectivo} />
        <Balance label="Banco" value={citizen.banco} highlight />
        <Balance label="Multas judiciales" value={citizen.multas} danger={citizen.multas > 0} />
      </div>

      <div role="tablist" aria-label="Secciones de Bancolombia" className="flex flex-wrap gap-1 rounded-xl bg-black/25 p-1 sm:inline-flex">
        {([
          { id: "banco", label: "Operaciones bancarias" },
          { id: "facturas", label: `Facturas${invoices.length ? ` (${invoices.length})` : ""}` },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={subsection === item.id}
            onClick={() => setSubsection(item.id)}
            className={`rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
              subsection === item.id ? "bg-butter-300 text-ink-950" : "text-slate-300 hover:bg-white/10"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {subsection === "banco" && (
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <form
          className="glass space-y-5 p-5 sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <h2 className="font-display text-lg font-semibold text-white">Operaciones bancarias</h2>

          <div role="tablist" aria-label="Tipo de operación" className="grid grid-cols-3 gap-1 rounded-xl bg-black/25 p-1">
            {ACTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={action === item.id}
                onClick={() => setAction(item.id)}
                className={`rounded-lg py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                  action === item.id
                    ? "bg-butter-300 text-ink-950"
                    : "text-slate-300 hover:bg-white/10"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="-mt-2 text-xs text-slate-500">{current.hint}</p>

          {current.needsDestination && (
            <FormField
              label="NUIP del destinatario"
              value={destinationNuip}
              onChange={setDestinationNuip}
              mono
              inputMode="numeric"
              required
            />
          )}
          <label className="block">
            <span className="label">Monto en COP</span>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="input font-mono"
              placeholder="0"
            />
          </label>
          <FormField label="Concepto (opcional)" value={concept} onChange={setConcept} maxLength={120} />

          <button disabled={loading} type="submit" className="btn-primary w-full !py-3.5">
            {loading ? "Procesando…" : current.label}
          </button>
        </form>

        <div className="glass p-5 sm:p-6">
          <h2 className="mb-4 font-display text-lg font-semibold text-white">Extracto reciente</h2>
          {citizen.transacciones.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm text-slate-400">
              Aún no hay transacciones.
            </p>
          ) : (
            <ul className="max-h-[28rem] divide-y divide-white/5 overflow-y-auto pr-1">
              {citizen.transacciones.map((transaction) => {
                const income = transaction.monto >= 0;
                return (
                  <li key={transaction.id} className="flex items-center gap-3 py-3.5">
                    <span
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-base ${
                        income ? "bg-emerald-400/15 text-emerald-300" : "bg-red-400/15 text-red-300"
                      }`}
                    >
                      {income ? <ArrowDownIcon /> : <ArrowUpRightIcon />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-100">{transaction.detalle}</p>
                      <p className="mt-0.5 text-xs capitalize text-slate-500">{transaction.tipo}</p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-sm font-bold ${
                        income ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {income ? "+" : "-"} $ {money.format(Math.abs(transaction.monto))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      )}

      {subsection === "facturas" && (
        <section className="glass space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Facturas pendientes</h2>
            <p className="mt-1 text-sm text-slate-400">
              Paga el SOAT o la tecnomecánica antes de su vencimiento. Cada pago renueva el permiso por 15 días.
            </p>
          </div>
          {invoices.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm text-slate-400">
              No tienes facturas pendientes.
            </p>
          ) : (
            <ul className="space-y-3">
              {invoices.map((invoice) => (
                <li key={invoice.id} className="glass-soft flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-white">
                        {invoice.tipo === "SOAT" ? "SOAT" : "Tecnomecánica"} · {invoice.vehicle.placa}
                      </h3>
                      <Badge>PENDIENTE</Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-400">
                      {invoice.vehicle.marca} {invoice.vehicle.modelo} · vence {formatDate(invoice.validUntil)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Factura #{invoice.id.slice(0, 8).toUpperCase()}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void payInvoice(invoice.id)}
                    className="btn-primary shrink-0"
                  >
                    {loading ? "Procesando…" : `Pagar $${money.format(invoice.amount)} COP`}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Balance({
  label,
  value,
  highlight = false,
  danger = false,
}: {
  label: string;
  value: number;
  highlight?: boolean;
  danger?: boolean;
}) {
  return (
    <article
      className={`glass p-5 ${highlight ? "border-butter-300/30 shadow-glow" : ""}`}
    >
      <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-slate-400">{label}</p>
      <p
        className={`mt-3 font-display text-3xl font-semibold tracking-tight ${
          danger ? "text-red-300" : highlight ? "text-butter-300" : "text-white"
        }`}
      >
        <span className="mr-1 text-lg text-slate-500">$</span>
        {money.format(value)}
      </p>
      <p className="mt-1 font-mono text-[0.7rem] text-slate-500">COP</p>
    </article>
  );
}
