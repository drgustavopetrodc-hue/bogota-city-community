import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
rnexport async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const discordId = (session?.user as any)?.discordId;
  if (!discordId) return NextResponse.json({ error: "Sesion no valida." }, { status: 401 });
  const { accion, destinoNuip, monto, concepto } = await req.json();
  const valor = Number(monto);
  if (!valor || valor <= 0) return NextResponse.json({ error: "Monto invalido." }, { status: 400 });
rn  try {
    const actualizado = await prisma.$transaction(async (tx) => {
      const emisor = await tx.citizen.findUnique({ where: { discordId } });
      if (!emisor) throw new Error("Debes emitir tu cedula antes de usar el banco.");
rn      if (accion === "transferir") {
        if (!destinoNuip) throw new Error("Ingresa el NUIP del destinatario.");
        if (destinoNuip === emisor.nuip) throw new Error("No puedes transferirte a ti mismo.");
        if (emisor.banco < valor) throw new Error("Fondos insuficientes en cuenta bancaria.");
        const receptor = await tx.citizen.findUnique({ where: { nuip: destinoNuip.trim() } });
        if (!receptor) throw new Error("No existe ningun ciudadano con C.C. " + destinoNuip);
rn        await tx.citizen.update({ where: { id: emisor.id }, data: { banco: { decrement: valor } } });
        await tx.citizen.update({ where: { id: receptor.id }, data: { banco: { increment: valor } } });
rn        await tx.transaction.create({
          data: {
            citizenId: emisor.id,
            tipo: "TRANSFERENCIA",
            monto: -valor,
            detalle: "Envio a " + receptor.nombres + " (" + receptor.nuip + ") - " + (concepto || "Transferencia"),
          },
        });
        await tx.transaction.create({
          data: {
            citizenId: receptor.id,
            tipo: "ABONO",
            monto: valor,
            detalle: "Recibido de " + emisor.nombres + " (" + emisor.nuip + ") - " + (concepto || "Transferencia"),
          },
        });
      } else if (accion === "retirar") {
        if (emisor.banco < valor) throw new Error("Saldo insuficiente en banco.");
        await tx.citizen.update({ where: { id: emisor.id }, data: { banco: { decrement: valor }, efectivo: { increment: valor } } });
        await tx.transaction.create({
          data: { citizenId: emisor.id, tipo: "RETIRO ATM", monto: -valor, detalle: "Retiro ATM " + (concepto || "") },
        });
      } else if (accion === "consignar") {
        if (emisor.efectivo < valor) throw new Error("Efectivo insuficiente en bolsillo.");
        await tx.citizen.update({ where: { id: emisor.id }, data: { efectivo: { decrement: valor }, banco: { increment: valor } } });
        await tx.transaction.create({
          data: { citizenId: emisor.id, tipo: "CONSIGNACION", monto: valor, detalle: "Consignacion " + (concepto || "") },
        });
      }
rn      return tx.citizen.findUnique({
        where: { id: emisor.id },
        include: { transacciones: { orderBy: { createdAt: "desc" }, take: 25 } },
      });
    });
    return NextResponse.json({ citizen: actualizado });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Error en operacion" }, { status: 400 });
  }
}