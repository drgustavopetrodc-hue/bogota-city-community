"use client";
import React, { useEffect, useState } from "react";
import { SessionProvider, signIn, signOut, useSession } from "next-auth/react";
rnfunction PortalContent() {
  const { data: session, status } = useSession();
  const [tab, setTab] = useState<"inicio" | "cedula" | "economia">("inicio");
  const [citizen, setCitizen] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "err"; texto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
rn  const [form, setForm] = useState({
    nuip: "1.014.289.410",
    robloxUsername: "",
    apellidos: "",
    nombres: "",
    fechaNacimiento: "1999-04-20",
    lugarNacimiento: "BOGOTA D.C.",
    estatura: "1.76",
    rh: "O+",
    sexo: "M",
    expedicion: "15-ENE-2018 BOGOTA D.C.",
  });
rn  const [tx, setTx] = useState({ destinoNuip: "", monto: "", concepto: "" });
rn  useEffect(() => {
    if (status === "authenticated") {
      fetch("/api/citizen").then((r) => r.json()).then((d) => { if (d.citizen) setCitizen(d.citizen); });
    }
  }, [status]);
rn  const notificar = (tipo: "ok" | "err", texto: string) => {
    setMensaje({ tipo, texto });
    setTimeout(() => setMensaje(null), 4500);
  };
rn  const generarNuip = () => {
    const n = Math.floor(1000000000 + Math.random() * 199999999).toLocaleString("es-CO");
    setForm({ ...form, nuip: n });
  };
rn  const registrarCedula = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await fetch("/api/citizen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) return notificar("err", data.error);
    setCitizen(data.citizen);
    notificar("ok", "Cedula emitida y vinculada permanentemente a tu cuenta de Discord.");
  };
rn  const operarBanco = async (accion: "transferir" | "retirar" | "consignar") => {
    setLoading(true);
    const res = await fetch("/api/economy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion, destinoNuip: tx.destinoNuip, monto: Number(tx.monto), concepto: tx.concepto }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) return notificar("err", data.error);
    setCitizen(data.citizen);
    setTx({ destinoNuip: "", monto: "", concepto: "" });
    notificar("ok", "Operacion bancaria registrada en base de datos.");
  };
rn  const copiarCodigo = () => {
    navigator.clipboard.writeText("BOGOTA26");
    setCopiado(true);
    setTimeout(() => setCopiado(false), 3000);
  };
rn  return (rn    rn      rn        rn        rn        rn      rn      rn        rn          rn            Bogota City Communityrn            Portal Ciudadano Unico - Autenticacion Discordrn          rn          rn            <button onClick={() => setTab("inicio")} className={"px-3.5 py-2 rounded-lg text-xs font-bold uppercase " + (tab === "inicio" ? "bg-amber-500 text-slate-950" : "bg-slate-900 text-slate-300")}>Iniciorn            <button onClick={() => setTab("cedula")} className={"px-3.5 py-2 rounded-lg text-xs font-bold uppercase " + (tab === "cedula" ? "bg-amber-500 text-slate-950" : "bg-slate-900 text-slate-300")}>Cedularn            <button onClick={() => setTab("economia")} className={"px-3.5 py-2 rounded-lg text-xs font-bold uppercase " + (tab === "economia" ? "bg-amber-500 text-slate-950" : "bg-slate-900 text-slate-300")}>Economiarn          rn          rn            {status === "authenticated" ? (rn              rn                rn                  {session.user?.name}
                  {citizen ? "C.C. " + citizen.nuip : "Sin Cedula"}
                rn                <button onClick={() => signOut()} className="text-[11px] text-red-400 font-bold ml-2">Salirrn              rn            ) : (rn              <button onClick={() => signIn("discord")} className="px-4 py-2 bg-[#5865F2] text-white font-bold text-xs uppercase rounded-lg">Iniciar Sesion con Discordrn            )}
          rn        rn      rn      {mensaje && (rn        <div className={"fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-bold " + (mensaje.tipo === "ok" ? "bg-slate-900 border-emerald-500 text-emerald-300" : "bg-slate-900 border-red-500 text-red-300")}>{mensaje.texto}
      )}
      rn        {tab === "inicio" && (rn          rn            rn              rn                Emergency Response: Liberty Countyrn                Bogota City Communityrn                Servidor oficial de simulacion colombiana. Inicia sesion con Discord para registrar tu unica Cedula de Ciudadania y operar en el banco.rn                Conectar Directo a Roblox ER:LCrn              rn              rn                Codigo Servidor Privadorn                rn                  BOGOTA26rn                  {copiado ? "Copiado!" : "Copiar"}
                rn              rn            rn            rn              FundadorDr. Alejandro MendozaPresidente Corte Supremarn              Co-FundadorSebastian ValderramaAdministracion Generalrn              DireccionCamilo RestrepoDirector de Operacionesrn            rn          rn        )}
        {tab === "cedula" && (rn          rn            {status !== "authenticated" ? (rn              rn                Autenticacion Requeridarn                Inicia sesion con Discord para tramitar tu cedula unica.rn                <button onClick={() => signIn("discord")} className="px-5 py-2.5 bg-[#5865F2] text-white font-bold text-xs uppercase rounded-lg">Iniciar Sesion con Discordrn              rn            ) : (rn              rn                rn                  {citizen ? (rn                    Ciudadano RegistradoTu cuenta de Discord ya esta vinculada al NUIP {citizen.nuip}.rn                  ) : (rn                    rn                      Registro Civil UnicoGenerar NUIPrn                      rn                        <input required placeholder="NUIP" value={form.nuip} onChange={(e) => setForm({ ...form, nuip: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono" />
                        <input required placeholder="Usuario Roblox" value={form.robloxUsername} onChange={(e) => setForm({ ...form, robloxUsername: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white" />
                      rn                      rn                        <input required placeholder="Apellidos" value={form.apellidos} onChange={(e) => setForm({ ...form, apellidos: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white uppercase" />
                        <input required placeholder="Nombres" value={form.nombres} onChange={(e) => setForm({ ...form, nombres: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white uppercase" />
                      rn                      rn                        <input type="date" required value={form.fechaNacimiento} onChange={(e) => setForm({ ...form, fechaNacimiento: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white" />
                        <input required placeholder="Lugar Nacimiento" value={form.lugarNacimiento} onChange={(e) => setForm({ ...form, lugarNacimiento: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white uppercase" />
                      rn                      rn                        <input required placeholder="Estatura" value={form.estatura} onChange={(e) => setForm({ ...form, estatura: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono" />
                        <select value={form.rh} onChange={(e) => setForm({ ...form, rh: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-sm text-white">O+O-A+A-B+AB+rn                        <select value={form.sexo} onChange={(e) => setForm({ ...form, sexo: e.target.value })} className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-sm text-white">MFrn                      rn                      {loading ? "Registrando..." : "Emitir Cedula Unica"}
                    rn                  )}
                rn                rn                  REPUBLICA DE COLOMBIACEDULA DE CIUDADANIA{citizen ? citizen.nuip : form.nuip}
                  rn                    <img src={citizen?.robloxAvatarUrl || "https://placehold.co/150x150/0f172a/f59e0b?text=ROBLOX"} alt="Avatar" className="w-24 h-28 object-cover rounded-lg border-2 border-slate-600" />
                    rn                      APELLIDOS{(citizen ? citizen.apellidos : form.apellidos) || "---"}
                      NOMBRES{(citizen ? citizen.nombres : form.nombres) || "---"}
                      EST: {citizen ? citizen.estatura : form.estatura}RH: {citizen ? citizen.rh : form.rh}SEXO: {citizen ? citizen.sexo : form.sexo}
                    rn                  rn                rn              rn            )}
          rn        )}
        {tab === "economia" && (rn          rn            {!citizen ? (rn              Cuenta Bancaria No DisponibleInicia sesion con Discord y emite tu Cedula primero.rn            ) : (rn              rn                rn                  Efectivo$ {citizen.efectivo.toLocaleString("es-CO")} COPrn                  Banco (C.C. {citizen.nuip})$ {citizen.banco.toLocaleString("es-CO")} COPrn                  Multas$ {citizen.multas.toLocaleString("es-CO")} COPrn                rn                rn                  rn                    Operaciones en Linearn                    <input placeholder="Cedula Destinatario (NUIP)" value={tx.destinoNuip} onChange={(e) => setTx({ ...tx, destinoNuip: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono" />
                    <input type="number" placeholder="Monto en COP" value={tx.monto} onChange={(e) => setTx({ ...tx, monto: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono" />
                    <input placeholder="Concepto" value={tx.concepto} onChange={(e) => setTx({ ...tx, concepto: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white" />
                    rn                      <button disabled={loading} onClick={() => operarBanco("transferir")} className="py-2 bg-amber-500 text-slate-950 font-extrabold text-xs uppercase rounded-lg">Transferirrn                      <button disabled={loading} onClick={() => operarBanco("retirar")} className="py-2 bg-slate-800 text-white font-bold text-xs uppercase rounded-lg">Retirarrn                      <button disabled={loading} onClick={() => operarBanco("consignar")} className="py-2 bg-[#7F1D1D] text-white font-bold text-xs uppercase rounded-lg">Consignarrn                    rn                  rn                  rn                    Extracto Auditadorn                    rn                      {citizen.transacciones?.map((m: any) => (rn                        rn                          {m.detalle}{m.tipo}
                          <span className={"font-mono font-bold " + (m.monto >= 0 ? "text-emerald-400" : "text-red-400")}>{m.monto >= 0 ? "+" : "-"} $ {Math.abs(m.monto).toLocaleString("es-CO")}
                        rn                      ))}
                    rn                  rn                rn              rn            )}
          rn        )}
      rn    rn  );
}
rnexport default function HomePage() {
  return (rn    rn      rn    rn  );
}