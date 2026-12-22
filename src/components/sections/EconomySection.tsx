"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { useEffect, useState } from "react";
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

type SalaryStatus = {
  salaries: { id: string; label: string; amount: number }[];
  total: number;
  lastClaimAt: string | null;
  eligibleAt: string | null;
  remainingMs: number;
};

export default function EconomySection({
  session,
  citizen,
  invoices,
  loading,
  operateBank,
  payInvoice,
  onTab,
  onRefresh,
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
  onRefresh: () => Promise<void>;
}) {
  const [subsection, setSubsection] = useState<"banco" | "facturas">("banco");
  const [action, setAction] = useState<BankAction>("transferir");
  const [destinationNuip, setDestinationNuip] = useState("");
  const [amount, setAmount] = useState("");
  const [concept, setConcept] = useState("");
  const [cardType, setCardType] = useState<"DEBIT" | "CREDIT">(citizen?.bankCardType ?? "DEBIT");
  const [cardSaving, setCardSaving] = useState(false);
  const [cardError, setCardError] = useState("");
  const [salaryStatus, setSalaryStatus] = useState<SalaryStatus | null>(null);
  const [salaryLoading, setSalaryLoading] = useState(false);
  const [salaryBusy, setSalaryBusy] = useState(false);
  const [salaryError, setSalaryError] = useState("");
  const [salaryNotice, setSalaryNotice] = useState("");

  useEffect(() => {
    setCardType(citizen?.bankCardType ?? "DEBIT");
  }, [citizen?.id, citizen?.bankCardType]);

  useEffect(() => {
    if (!session || !citizen) return;
    let active = true;
    const loadStatus = async () => {
      try {
        const response = await fetch("/api/bank/salary", { cache: "no-store" });
        const data = await response.json() as SalaryStatus & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "No se pudo consultar el sueldo.");
        if (active) {
          setSalaryStatus(data);
          setSalaryError("");
        }
      } catch (error) {
        if (active) setSalaryError(error instanceof Error ? error.message : "No se pudo consultar el sueldo.");
      } finally {
        if (active) setSalaryLoading(false);
      }
    };
    setSalaryLoading(true);
    void loadStatus();
    const interval = window.setInterval(() => void loadStatus(), 60_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [session, citizen?.id]);

  const saveCardType = async (value: "DEBIT" | "CREDIT") => {
    setCardType(value);
    setCardSaving(true);
    setCardError("");
    try {
      const response = await fetch("/api/bank/card", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardType: value }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo guardar la tarjeta.");
      await onRefresh();
    } catch (error) {
      setCardType(citizen?.bankCardType ?? "DEBIT");
      setCardError(error instanceof Error ? error.message : "No se pudo guardar la tarjeta.");
    } finally {
      setCardSaving(false);
    }
  };

  const claimSalary = async () => {
    setSalaryBusy(true);
    setSalaryError("");
    setSalaryNotice("");
    try {
      const response = await fetch("/api/bank/salary", { method: "POST" });
      const data = await response.json() as { error?: string; total?: number };
      if (!response.ok || typeof data.total !== "number") throw new Error(data.error ?? "No se pudo reclamar el sueldo.");
      setSalaryNotice(`Se depositaron $${money.format(data.total)} COP en Bancolombia.`);
      await Promise.all([onRefresh(), refreshSalaryStatus()]);
    } catch (error) {
      setSalaryError(error instanceof Error ? error.message : "No se pudo reclamar el sueldo.");
    } finally {
      setSalaryBusy(false);
    }
  };

  const refreshSalaryStatus = async () => {
    const response = await fetch("/api/bank/salary", { cache: "no-store" });
    const data = await response.json() as SalaryStatus & { error?: string };
    if (!response.ok) throw new Error(data.error ?? "No se pudo actualizar el estado del sueldo.");
    setSalaryStatus(data);
  };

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

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(15rem,.85fr)]">
        <div className={`relative min-h-48 overflow-hidden rounded-2xl p-5 text-white shadow-xl ${cardType === "DEBIT" ? "bg-gradient-to-br from-[#0b2b52] via-[#174d72] to-[#13836c]" : "bg-gradient-to-br from-[#271547] via-[#552b79] to-[#a33d78]"}`}>
          <div className="absolute -right-10 -top-16 h-48 w-48 rounded-full border border-white/10" />
          <div className="absolute -right-2 -top-8 h-32 w-32 rounded-full border border-white/10" />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-white/70">Bogotá RP · tarjeta virtual</p>
              <p className="mt-1 text-lg font-bold tracking-wide">BANCOLOMBIA</p>
            </div>
            <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">{cardType === "DEBIT" ? "Débito" : "Crédito"}</span>
          </div>
          <p className="relative mt-7 font-mono text-lg tracking-[.16em] text-white/90">•••• &nbsp; •••• &nbsp; •••• &nbsp; ••••</p>
          <div className="relative mt-4 flex items-end justify-between gap-3">
            <div><p className="text-[9px] uppercase tracking-widest text-white/60">Titular RP</p><p className="mt-1 truncate text-sm font-semibold">{citizen.nombres} {citizen.apellidos}</p></div>
            <p className="text-[9px] font-semibold uppercase tracking-widest text-white/65">No es tarjeta bancaria real</p>
          </div>
        </div>
        <div className="glass space-y-3 p-4 sm:p-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Personaliza tu tarjeta</h2>
            <p className="mt-1 text-sm text-slate-400">Elige cómo se verá tu tarjeta en esta cuenta.</p>
          </div>
          <label className="block">
            <span className="label">Tipo de tarjeta</span>
            <select value={cardType} disabled={cardSaving} onChange={(event) => void saveCardType(event.target.value as "DEBIT" | "CREDIT")} className="input">
              <option value="DEBIT">Tarjeta débito</option>
              <option value="CREDIT">Tarjeta crédito · visual</option>
            </select>
          </label>
          {cardError && <p role="alert" className="text-sm text-red-300">{cardError}</p>}
          {cardSaving && <p className="text-xs text-slate-400">Guardando preferencia…</p>}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <Balance label="Efectivo" value={citizen.efectivo} />
        <Balance label="Banco" value={citizen.banco} highlight />
        <Balance label="Multas judiciales" value={citizen.multas} danger={citizen.multas > 0} />
      </div>

      <section className="glass space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Pago de roleplay · cada 72 horas</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-white">Sueldo disponible</h2>
            <p className="mt-1 text-sm text-slate-400">Se depositan juntos los sueldos de Ciudadanos y de todos tus roles de Discord configurados.</p>
          </div>
          <button type="button" disabled={salaryBusy || salaryLoading || !salaryStatus || salaryStatus.remainingMs > 0} onClick={() => void claimSalary()} className="btn-primary">
            {salaryBusy ? "Depositando…" : salaryStatus?.remainingMs ? "En período de espera" : "Reclamar sueldo"}
          </button>
        </div>
        {salaryError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{salaryError}</p>}
        {salaryNotice && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-100">{salaryNotice}</p>}
        {salaryLoading && !salaryStatus ? <p className="text-sm text-slate-400">Consultando cargos y disponibilidad…</p> : salaryStatus && (
          <>
            <ul className="grid gap-2 sm:grid-cols-2">
              {salaryStatus.salaries.map((salary) => (
                <li key={salary.id} className="flex items-center justify-between gap-3 rounded-lg bg-black/15 px-3 py-2.5 text-sm">
                  <span className="text-slate-300">{salary.label}</span>
                  <span className="shrink-0 font-mono font-semibold text-emerald-200">${money.format(salary.amount)}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <p className="text-sm font-semibold text-white">Total por cobro <span className="ml-2 font-mono text-emerald-200">${money.format(salaryStatus.total)} COP</span></p>
              {salaryStatus.eligibleAt && salaryStatus.remainingMs > 0 && <p className="text-xs text-slate-400">Disponible de nuevo: {formatDate(salaryStatus.eligibleAt)}</p>}
            </div>
          </>
        )}
      </section>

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
