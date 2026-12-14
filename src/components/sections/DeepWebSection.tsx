"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEEP_WEB_BASE_RISK_PERCENT, DEEP_WEB_MAX_LISTING_PRICE, DEEP_WEB_VPN_TIERS } from "@/lib/deep-web";
import { money } from "@/lib/format";
import { ButterflyLogo } from "../icons";

type Asset = { id: string; placa: string; marca: string; modelo: string; color: string };
type Property = { id: string; name: string; address: string; description: string };
type VpnInventory = { tier: string; quantity: number };
type Listing = {
  id: string;
  sellerId: string;
  sellerName: string;
  assetType: "VEHICLE" | "PROPERTY";
  title: string;
  description: string;
  price: number;
  createdAt: string;
  vehicle: { placa: string; marca: string; modelo: string; color: string } | null;
  property: { name: string; address: string } | null;
};
type DeepWebData = {
  citizenId: string;
  balance: { cash: number; bank: number };
  listings: Listing[];
  vehicles: Asset[];
  properties: Property[];
  vpnInventory: VpnInventory[];
};
type VisitResult = {
  vpnTier: string | null;
  riskPercent: number;
  hacked: boolean;
  stolenAmount: number;
};

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la solicitud.");
  return data;
}

function assetTitle(listing: Listing) {
  return listing.assetType === "VEHICLE" ? "Vehículo" : "Propiedad";
}

export default function DeepWebSection({
  session,
  onBack,
}: {
  session: Session | null;
  onBack: () => void;
}) {
  const [data, setData] = useState<DeepWebData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [vpnSelection, setVpnSelection] = useState("none");
  const [entry, setEntry] = useState<VisitResult | null>(null);
  const [assetSelection, setAssetSelection] = useState("");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const entryKey = useRef<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await readJson<DeepWebData>(await fetch("/api/deep-web", { cache: "no-store" }));
      setData(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el mercado.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session) void loadData();
    else setLoading(false);
  }, [session, loadData]);

  const inventoryCount = (tier: string) =>
    data?.vpnInventory.find((item) => item.tier === tier)?.quantity ?? 0;

  const enterDeepWeb = async () => {
    if (vpnSelection === "none" && !window.confirm(
      `Vas a entrar sin VPN. Tienes ${DEEP_WEB_BASE_RISK_PERCENT}% de probabilidad de perder todo tu efectivo y saldo bancario. ¿Continuar?`,
    )) return;
    setBusy(true);
    setError("");
    setNotice("");
    entryKey.current ??= crypto.randomUUID();
    try {
      const result = await readJson<{ visit: VisitResult }>(await fetch("/api/deep-web/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitKey: entryKey.current,
          vpnTier: vpnSelection === "none" ? null : vpnSelection,
        }),
      }));
      entryKey.current = null;
      setEntry(result.visit);
      setNotice(result.visit.hacked
        ? `¡Hackearon tu cuenta! El bot retiró $${money.format(result.visit.stolenAmount)} COP entre efectivo y banco.`
        : `Conexión segura: no te hackearon. Riesgo de esta entrada: ${result.visit.riskPercent}%.`);
      await loadData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo entrar a la Deep Web.");
    } finally {
      setBusy(false);
    }
  };

  const buyVpn = async (tier: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await readJson(await fetch("/api/deep-web/vpn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier }),
      }));
      setNotice("VPN agregado al inventario. Protege una entrada y luego se consume.");
      await loadData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo comprar el VPN.");
    } finally {
      setBusy(false);
    }
  };

  const createListing = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const splitAt = assetSelection.indexOf(":");
    if (splitAt < 1) {
      setError("Selecciona un vehículo o propiedad disponible.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await readJson(await fetch("/api/deep-web/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetType: assetSelection.slice(0, splitAt),
          assetId: assetSelection.slice(splitAt + 1),
          price: Number(price),
          description,
        }),
      }));
      setAssetSelection("");
      setPrice("");
      setDescription("");
      setNotice("Publicación creada.");
      await loadData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo crear la publicación.");
    } finally {
      setBusy(false);
    }
  };

  const updateListing = async (listing: Listing, action: "buy" | "cancel") => {
    const confirmation = action === "buy"
      ? `Confirmas comprar "${listing.title}" por $${money.format(listing.price)} COP?`
      : `¿Retirar la publicación "${listing.title}"?`;
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await readJson(await fetch(`/api/deep-web/listings/${encodeURIComponent(listing.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      }));
      setNotice(action === "buy" ? "Compra completada; el bien y el pago fueron transferidos." : "Publicación retirada.");
      await loadData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo actualizar la publicación.");
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <section className="mx-auto max-w-2xl space-y-4 rounded-2xl bg-[#111827] p-6 text-center text-white">
        <button type="button" onClick={onBack} className="text-sm text-slate-300 hover:underline">← Volver a Google</button>
        <h1 className="font-display text-2xl font-semibold">Deep Web · Mercado RP</h1>
        <p className="text-sm text-slate-400">Esta simulación requiere iniciar sesión con Discord.</p>
        <button type="button" onClick={() => signIn("discord")} className="btn-primary">Conectar Discord</button>
      </section>
    );
  }

  return (
    <section className="space-y-5 rounded-2xl bg-[#10141f] p-4 text-slate-100 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-400/20 pb-4">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#0b2b52] text-3xl"><ButterflyLogo /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">Red privada · roleplay</p>
            <h1 className="font-display text-xl font-semibold text-white">Deep Web · Mercado RP</h1>
          </div>
        </div>
        <button type="button" onClick={onBack} className="btn-ghost !py-2">← Volver a Google</button>
      </header>

      <p className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100">
        Simulación ficticia de roleplay. No es un servicio real de la Deep Web. Entrar puede activar un hackeo del juego y vaciar tu efectivo y cuenta bancaria.
      </p>

      {error && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className={`rounded-lg border px-4 py-3 text-sm ${entry?.hacked ? "border-red-400/25 bg-red-400/10 text-red-100" : "border-emerald-400/25 bg-emerald-400/10 text-emerald-100"}`}>{notice}</p>}

      {loading && !data ? <p className="py-8 text-center text-sm text-slate-400">Conectando al mercado…</p> : data && (
        <>
          {!entry && (
            <section className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,.9fr)]">
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-4">
                <h2 className="font-display text-lg font-semibold">Entrada al mercado</h2>
                <p className="mt-2 text-sm text-slate-400">
                  Sin protección: {DEEP_WEB_BASE_RISK_PERCENT}% de probabilidad de hackeo. Un VPN se consume al entrar; puedes elegir cuál usar.
                </p>
                <label className="mt-4 block text-sm text-slate-300">Protección para esta entrada
                  <select value={vpnSelection} onChange={(event) => setVpnSelection(event.target.value)} className="input mt-1">
                    <option value="none">Entrar sin VPN · {DEEP_WEB_BASE_RISK_PERCENT}% de riesgo</option>
                    {DEEP_WEB_VPN_TIERS.map((tier) => (
                      <option key={tier.id} value={tier.id} disabled={inventoryCount(tier.id) < 1}>
                        {tier.name} · {tier.riskPercent}% riesgo · {inventoryCount(tier.id)} disponible(s)
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={() => void enterDeepWeb()} disabled={busy || loading || (vpnSelection !== "none" && inventoryCount(vpnSelection) < 1)} className="btn-primary mt-4 w-full">
                  {busy ? "Conectando…" : "Entrar a la Deep Web"}
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[.03] p-4">
                <h2 className="font-display text-lg font-semibold">Tienda VPN</h2>
                <p className="mt-1 text-sm text-slate-400">Cada unidad protege una entrada. Se cobra primero del efectivo y luego del banco.</p>
                <ul className="mt-3 space-y-2">
                  {DEEP_WEB_VPN_TIERS.map((tier) => (
                    <li key={tier.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/20 p-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{tier.name}</p>
                        <p className="text-xs text-slate-400">${money.format(tier.price)} COP · {tier.riskPercent}% de riesgo · tienes {inventoryCount(tier.id)}</p>
                      </div>
                      <button type="button" onClick={() => void buyVpn(tier.id)} disabled={busy} className="btn-ghost !px-3 !py-2">Comprar</button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {entry && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                  <p className="text-xs text-slate-400">Efectivo</p><p className="mt-1 font-mono text-lg text-white">${money.format(data.balance.cash)}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                  <p className="text-xs text-slate-400">Banco</p><p className="mt-1 font-mono text-lg text-white">${money.format(data.balance.bank)}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                  <p className="text-xs text-slate-400">VPN consumido</p><p className="mt-1 text-lg text-white">{entry.vpnTier ?? "Ninguno"}</p>
                </div>
              </div>

              <section className="grid gap-5 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
                <form onSubmit={(event) => void createListing(event)} className="space-y-3 rounded-xl border border-white/10 bg-white/[.03] p-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold">Crear publicación</h2>
                    <p className="mt-1 text-xs text-slate-400">Solo puedes vender vehículos tuyos o propiedades asignadas por administración.</p>
                  </div>
                  <label className="block text-sm text-slate-300">Bien
                    <select required value={assetSelection} onChange={(event) => setAssetSelection(event.target.value)} className="input mt-1">
                      <option value="">Selecciona un bien</option>
                      {data.vehicles.map((vehicle) => (
                        <option key={vehicle.id} value={`VEHICLE:${vehicle.id}`}>{vehicle.marca} {vehicle.modelo} · {vehicle.placa}</option>
                      ))}
                      {data.properties.map((property) => (
                        <option key={property.id} value={`PROPERTY:${property.id}`}>{property.name} · {property.address}</option>
                      ))}
                    </select>
                  </label>
                  {!data.vehicles.length && !data.properties.length && <p className="text-xs text-amber-200">No tienes bienes disponibles. Las propiedades las registra y asigna administración.</p>}
                  <label className="block text-sm text-slate-300">Precio en COP
                    <input required type="number" min={1} max={DEEP_WEB_MAX_LISTING_PRICE} step={1} value={price} onChange={(event) => setPrice(event.target.value)} className="input mt-1" />
                  </label>
                  <label className="block text-sm text-slate-300">Detalles de la publicación
                    <textarea maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} className="input mt-1 min-h-20" placeholder="Condición, detalles y forma de entrega." />
                  </label>
                  <button type="submit" disabled={busy || !assetSelection} className="btn-primary w-full">Publicar bien</button>
                </form>

                <section className="rounded-xl border border-white/10 bg-white/[.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div><h2 className="font-display text-lg font-semibold">Publicaciones</h2><p className="text-xs text-slate-400">Compras y ventas entre personajes.</p></div>
                    <button type="button" onClick={() => void loadData()} disabled={loading || busy} className="text-xs text-emerald-200 hover:underline">Actualizar</button>
                  </div>
                  {data.listings.length ? (
                    <ul className="mt-3 space-y-3">
                      {data.listings.map((listing) => {
                        const mine = listing.sellerId === data.citizenId;
                        const soldAsset = listing.vehicle
                          ? `${listing.vehicle.placa} · ${listing.vehicle.color}`
                          : listing.property?.address ?? "";
                        return (
                          <li key={listing.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">{assetTitle(listing)}</span>
                                <h3 className="mt-1 font-semibold text-white">{listing.title}</h3>
                              </div>
                              <p className="font-mono font-bold text-amber-200">${money.format(listing.price)}</p>
                            </div>
                            {soldAsset && <p className="mt-1 text-xs text-slate-400">{soldAsset}</p>}
                            {listing.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{listing.description}</p>}
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs text-slate-500">Vendedor: {listing.sellerName}</p>
                              {mine ? (
                                <button type="button" disabled={busy} onClick={() => void updateListing(listing, "cancel")} className="rounded-lg border border-red-300/20 px-3 py-1.5 text-xs text-red-200 hover:bg-red-300/10">Retirar publicación</button>
                              ) : (
                                <button type="button" disabled={busy || loading} onClick={() => void updateListing(listing, "buy")} className="btn-primary !px-3 !py-1.5 !text-xs">Comprar</button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="py-8 text-center text-sm text-slate-400">Todavía no hay publicaciones activas.</p>}
                </section>
              </section>
            </>
          )}
        </>
      )}
    </section>
  );
}
