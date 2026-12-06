import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Action = "transferir" | "retirar" | "consignar";

class OperationError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) {
    return NextResponse.json({ error: "Sesion no valida." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!isRecord(value)) throw new Error("invalid body");
    body = value;
  } catch {
    return NextResponse.json({ error: "La solicitud no es valida." }, { status: 400 });
  }

  const { accion, destinoNuip, concepto } = body;
  const monto = Number(body.monto);
  if (!["transferir", "retirar", "consignar"].includes(String(accion))) {
    return NextResponse.json({ error: "Selecciona una operacion valida." }, { status: 400 });
  }
  if (!Number.isSafeInteger(monto) || monto <= 0) {
    return NextResponse.json(
      { error: "El monto debe ser un numero entero mayor que cero." },
      { status: 400 },
    );
  }
  if (concepto !== undefined && typeof concepto !== "string") {
    return NextResponse.json({ error: "El concepto no es valido." }, { status: 400 });
  }
  if (typeof destinoNuip !== "undefined" && typeof destinoNuip !== "string") {
    return NextResponse.json({ error: "El NUIP destinatario no es valido." }, { status: 400 });
  }

  const operation = accion as Action;
  const detail = typeof concepto === "string" ? concepto.trim().slice(0, 120) : "";

  try {
    const citizen = await prisma.$transaction(async (tx) => {
      const sender = await tx.citizen.findUnique({ where: { discordId } });
      if (!sender) throw new OperationError("Debes emitir tu cedula antes de usar el banco.");

      if (operation === "transferir") {
        const receiverNuip = String(destinoNuip ?? "").replace(/[.\s-]/g, "");
        if (!receiverNuip) throw new OperationError("Ingresa el NUIP del destinatario.");
        if (receiverNuip === sender.nuip) {
          throw new OperationError("No puedes transferirte a ti mismo.");
        }

        const receiver = await tx.citizen.findUnique({
          where: { nuip: receiverNuip },
        });
        if (!receiver) throw new OperationError("No existe el ciudadano destinatario.");

        const debit = await tx.citizen.updateMany({
          where: { id: sender.id, banco: { gte: monto } },
          data: { banco: { decrement: monto } },
        });
        if (debit.count !== 1) {
          throw new OperationError("Fondos insuficientes en cuenta bancaria.");
        }
        await tx.citizen.update({
          where: { id: receiver.id },
          data: { banco: { increment: monto } },
        });
        await tx.transaction.createMany({
          data: [
            {
              citizenId: sender.id,
              tipo: "TRANSFERENCIA",
              monto: -monto,
              detalle: `Envio a ${receiver.nombres} (${receiver.nuip})${detail ? ` - ${detail}` : ""}`,
            },
            {
              citizenId: receiver.id,
              tipo: "ABONO",
              monto,
              detalle: `Recibido de ${sender.nombres} (${sender.nuip})${detail ? ` - ${detail}` : ""}`,
            },
          ],
        });
      } else if (operation === "retirar") {
        const debit = await tx.citizen.updateMany({
          where: { id: sender.id, banco: { gte: monto } },
          data: { banco: { decrement: monto }, efectivo: { increment: monto } },
        });
        if (debit.count !== 1) {
          throw new OperationError("Saldo insuficiente en el banco.");
        }
        await tx.transaction.create({
          data: {
            citizenId: sender.id,
            tipo: "RETIRO ATM",
            monto: -monto,
            detalle: `Retiro ATM${detail ? ` - ${detail}` : ""}`,
          },
        });
      } else {
        const debit = await tx.citizen.updateMany({
          where: { id: sender.id, efectivo: { gte: monto } },
          data: { efectivo: { decrement: monto }, banco: { increment: monto } },
        });
        if (debit.count !== 1) {
          throw new OperationError("Efectivo insuficiente en el bolsillo.");
        }
        await tx.transaction.create({
          data: {
            citizenId: sender.id,
            tipo: "CONSIGNACION",
            monto,
            detalle: `Consignacion${detail ? ` - ${detail}` : ""}`,
          },
        });
      }

      return tx.citizen.findUnique({
        where: { id: sender.id },
        include: { transacciones: { orderBy: { createdAt: "desc" }, take: 25 } },
      });
    });

    return NextResponse.json({ citizen });
  } catch (error) {
    if (error instanceof OperationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("No se pudo completar la operacion bancaria:", error);
    return NextResponse.json(
      { error: "No se pudo completar la operacion. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
