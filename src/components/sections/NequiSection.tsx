"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { useCallback, useEffect, useState } from "react";
import { money } from "@/lib/format";
import { formatDate } from "@/lib/panelApi";
import type { Citizen, Tab, Transaction } from "@/lib/types";
import { DiscordIcon, NequiIcon } from "../icons";

type NequiData = {
  phoneNumber: string;
  balance: number;
  transactions: Transaction[];
};

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la solicitud.");
  return data;
}

export default function NequiSection({
  session,
  citizen,
  onTab,
  onRefresh,
}: {
  session: Session | null;
  citizen: Citizen | null;
  onTab: (tab: Tab) => void;
  onRefresh: () => Promise<void>;
}) {
  const [data, setData] = useState<NequiData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAccount = useCallback(async () => {
    if (!session || !citizen) return;
    setLoading(true);
    setError("");
    try {
      setData(await readJson<NequiData>(await fetch("/api/nequi", { cache: "no-store" })));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar Nequi.");
    } finally {
      setLoading(false);
    }
  }, [session, citizen]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const submitTransfer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedAmount = Number(amount);
    if (!Number.isSafeInteger(parsedAmount) || parsedAmount <= 0) {
      setError("Ingresa un monto entero mayor que cero.");
      return;
    }
    if (!window.confirm(`¿Confirmas transferir $${money.format(parsedAmount)} COP al número ${phoneNumber}?`)) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await readJson<{ message: string }>(await fetch("/api/nequi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber, amount: parsedAmount, description }),
      }));
      setPhoneNumber("");
      setAmount("");
      setDescription("");
      setNotice(result.message);
      await Promise.all([loadAccount(), onRefresh()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo realizar la transferencia.");
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <section className="stagger space-y-6">
        <PageHeading />
        <div className="glass space-y-3 p-6 text-center">
          <p className="font-display text-lg font-semibold text-white">Conecta tu cuenta</p>
          <p className="text-sm text-slate-400">Inicia sesión con Discord para abrir Nequi y hacer transferencias.</p>
          <button type="button" onClick={() => signIn("discord")} className="btn-discord"><DiscordIcon className="text-base" />Iniciar sesión con Discord</button>
        </div>
      </section>
    );
  }

  if (!citizen) {
    return (
      <section className="stagger space-y-6">
        <PageHeading />
        <div className="glass space-y-3 p-6 text-center">
          <p className="font-display text-lg font-semibold text-white">Primero, tu cédula</p>
          <p className="text-sm text-slate-400">Registra tu personaje para activar su número de WhatsApp como número Nequi.</p>
          <button type="button" onClick={() => onTab("cedula")} className="btn-primary">Tramitar cédula</button>
        </div>
      </section>
    );
  }

  return (
    <section className="stagger space-y-6">
      <PageHeading />
      {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm text-emerald-100">{notice}</p>}

      {loading && !data ? (
        <p className="py-8 text-center text-sm text-slate-400">Cargando tu cuenta Nequi…</p>
      ) : data && (
        <>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <div className="overflow-hidden rounded-2xl bg-[#e5007d] p-5 text-white shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.2em] text-white/75">Billetera RP</p>
                  <h2 className="mt-1 text-2xl font-black tracking-tight">nequi</h2>
                </div>
                <NequiIcon className="h-8 w-8" />
              </div>
              <p className="mt-7 text-xs font-medium uppercase tracking-wider text-white/75">Saldo disponible</p>
              <p className="mt-1 font-mono text-3xl font-bold">${money.format(data.balance)} <span className="text-sm">COP</span></p>
              <div className="mt-6 border-t border-white/20 pt-3">
                <p className="text-[10px] uppercase tracking-widest text-white/70">Número Nequi · mismo WhatsApp</p>
                <p className="mt-1 font-mono text-lg font-semibold">+57 {data.phoneNumber}</p>
              </div>
            </div>

            <form onSubmit={(event) => void submitTransfer(event)} className="glass space-y-4 p-5 sm:p-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">Enviar dinero</h2>
                <p className="mt-1 text-sm text-slate-400">Busca al destinatario por el número de WhatsApp registrado en su personaje. El pago se mueve desde y hacia el banco compartido.</p>
              </div>
              <label className="block">
                <span className="label">Número Nequi / WhatsApp</span>
                <input required type="tel" inputMode="tel" autoComplete="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} className="input font-mono" placeholder="300 000 0000" />
              </label>
              <label className="block">
                <span className="label">Monto en COP</span>
                <input required type="number" min={1} max={2_147_483_647} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} className="input font-mono" placeholder="0" />
              </label>
              <label className="block">
                <span className="label">Concepto (opcional)</span>
                <input maxLength={120} value={description} onChange={(event) => setDescription(event.target.value)} className="input" placeholder="Motivo de la transferencia" />
              </label>
              <button type="submit" disabled={busy || loading} className="w-full rounded-xl bg-[#e5007d] px-4 py-3 font-semibold text-white transition hover:bg-[#c9006d] disabled:opacity-50">
                {busy ? "Procesando…" : "Enviar transferencia"}
              </button>
            </form>
          </div>

          <section className="glass p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div><h2 className="font-display text-lg font-semibold text-white">Movimientos recientes</h2><p className="text-xs text-slate-400">Actividad de tu cuenta de personaje.</p></div>
              <button type="button" onClick={() => void loadAccount()} disabled={loading} className="text-xs text-pink-200 hover:underline">Actualizar</button>
            </div>
            {data.transactions.length ? (
              <ul className="divide-y divide-white/5">
                {data.transactions.map((transaction) => (
                  <li key={transaction.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">{transaction.detalle}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{transaction.tipo} · {formatDate(transaction.createdAt)}</p>
                    </div>
                    <span className={`font-mono text-sm font-semibold ${transaction.monto >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                      {transaction.monto >= 0 ? "+" : "−"}${money.format(Math.abs(transaction.monto))}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="py-8 text-center text-sm text-slate-400">Aún no tienes movimientos.</p>}
          </section>
        </>
      )}
    </section>
  );
}

function PageHeading() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#e5007d] text-white shadow-lg shadow-pink-950/30"><NequiIcon className="h-7 w-7" /></span>
      <div>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-pink-200">Transferencias entre personajes</p>
        <h1 className="font-display text-2xl font-semibold text-white">Nequi</h1>
      </div>
    </div>
  );
}
