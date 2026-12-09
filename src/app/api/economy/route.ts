import { Prisma } from "@/generated/prisma/client";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";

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
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json(
      { error: "Tu acceso al portal está suspendido por una sanción vigente." },
      { status: 403 },
    );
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
  const guildId = getSharedGuildId();
  if (!guildId) {
    return NextResponse.json(
      { error: "Configura DISCORD_GUILD_ID para vincular la economia del bot." },
      { status: 503 },
    );
  }

  try {
    const citizen = await prisma.$transaction(async (tx) => {
      const sender = await syncSharedCitizen(tx, guildId, discordId);
      if (!sender) throw new OperationError("Debes emitir tu cedula antes de usar el banco.");
      const senderAccounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>(
        Prisma.sql`SELECT cash, bank FROM eco
          WHERE guild = ${guildId} AND user = ${sender.discordId} LIMIT 1`,
      );
      const senderAccount = senderAccounts[0] ?? null;
      if (!senderAccount) throw new OperationError("No se encontró la cuenta compartida.");

      if (operation === "transferir") {
        const receiverNuip = String(destinoNuip ?? "").replace(/[.\s-]/g, "");
        if (!receiverNuip) throw new OperationError("Ingresa el NUIP del destinatario.");
        if (receiverNuip === sender.nuip) {
          throw new OperationError("No puedes transferirte a ti mismo.");
        }

        let receiver = await tx.citizen.findUnique({
          where: { nuip: receiverNuip },
        });
        if (!receiver) {
          const formattedNuip = receiverNuip.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
          const botReceivers = await tx.$queryRaw<Array<{ user: string }>>(
            Prisma.sql`SELECT user FROM cedulas
              WHERE guild = ${guildId} AND nuip = ${formattedNuip} LIMIT 1`,
          );
          const botReceiver = botReceivers[0] ?? null;
          if (botReceiver) {
            receiver = await syncSharedCitizen(tx, guildId, botReceiver.user);
          }
        }
        if (!receiver) throw new OperationError("No existe el ciudadano destinatario.");

        const receiverAccounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>(
          Prisma.sql`SELECT cash, bank FROM eco
            WHERE guild = ${guildId} AND user = ${receiver.discordId} LIMIT 1`,
        );
        const receiverAccount = receiverAccounts[0] ?? null;
        if (!receiverAccount) throw new OperationError("No se encontró la cuenta destinataria.");

        const debit = await tx.$executeRaw(
          Prisma.sql`UPDATE eco SET bank = bank - ${monto}
            WHERE guild = ${guildId} AND user = ${sender.discordId} AND bank >= ${monto}`,
        );
        if (debit !== 1) {
          throw new OperationError("Fondos insuficientes en cuenta bancaria.");
        }
        await tx.$executeRaw(Prisma.sql`UPDATE eco SET bank = bank + ${monto}
          WHERE guild = ${guildId} AND user = ${receiver.discordId}`);
        await tx.citizen.update({
          where: { id: sender.id },
          data: { banco: { decrement: monto }, updatedAt: new Date() },
        });
        await tx.citizen.update({
          where: { id: receiver.id },
          data: { banco: { increment: monto }, updatedAt: new Date() },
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
        const debit = await tx.$executeRaw(
          Prisma.sql`UPDATE eco SET bank = bank - ${monto}, cash = cash + ${monto}
            WHERE guild = ${guildId} AND user = ${sender.discordId} AND bank >= ${monto}`,
        );
        if (debit !== 1) {
          throw new OperationError("Saldo insuficiente en el banco.");
        }
        await tx.citizen.update({
          where: { id: sender.id },
          data: { banco: { decrement: monto }, efectivo: { increment: monto }, updatedAt: new Date() },
        });
        await tx.transaction.create({
          data: {
            citizenId: sender.id,
            tipo: "RETIRO ATM",
            monto: -monto,
            detalle: `Retiro ATM${detail ? ` - ${detail}` : ""}`,
          },
        });
      } else {
        const debit = await tx.$executeRaw(
          Prisma.sql`UPDATE eco SET cash = cash - ${monto}, bank = bank + ${monto}
            WHERE guild = ${guildId} AND user = ${sender.discordId} AND cash >= ${monto}`,
        );
        if (debit !== 1) {
          throw new OperationError("Efectivo insuficiente en el bolsillo.");
        }
        await tx.citizen.update({
          where: { id: sender.id },
          data: { efectivo: { decrement: monto }, banco: { increment: monto }, updatedAt: new Date() },
        });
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
