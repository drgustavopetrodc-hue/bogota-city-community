import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { getActiveChatCitizen, normalizeColombianPhone } from "@/lib/chat-context";
import { ensurePhoneNumber } from "@/lib/phone-number";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const MAX_ECONOMY_BALANCE = 2_147_483_647;

class NequiError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord." }, 401);
  if (await hasActiveSanction(discordId)) return json({ error: "Tu acceso está suspendido." }, 403);

  const guild = getSharedGuildId();
  if (!guild) return json({ error: "La economía compartida no está configurada." }, 503);
  try {
    const citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guild, discordId));
    if (!citizen) return json({ error: "Registra una cédula para abrir Nequi." }, 409);
    const phoneNumber = await ensurePhoneNumber(citizen.id);
    const account = await prisma.$queryRaw<Array<{ bank: number }>>(
      Prisma.sql`SELECT bank FROM eco WHERE guild = ${guild} AND user = ${citizen.discordId} LIMIT 1`,
    );
    if (!account[0]) return json({ error: "No se encontró la cuenta bancaria compartida." }, 409);
    const transactions = await prisma.transaction.findMany({
      where: { citizenId: citizen.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, tipo: true, monto: true, detalle: true, createdAt: true },
    });
    return json({ phoneNumber, balance: account[0].bank, transactions });
  } catch (error) {
    console.error("No se pudo cargar Nequi:", error);
    return json({ error: "No se pudo cargar Nequi." }, 500);
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord." }, 401);
  if (await hasActiveSanction(discordId)) return json({ error: "Tu acceso está suspendido." }, 403);

  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null || !("phoneNumber" in body) || typeof body.phoneNumber !== "string") {
    return json({ error: "Ingresa un número de Nequi válido." }, 400);
  }
  const phoneNumber = normalizeColombianPhone(body.phoneNumber);
  const amount = "amount" in body ? Number(body.amount) : NaN;
  const description = "description" in body && typeof body.description === "string" ? body.description.trim().slice(0, 120) : "";
  if (!phoneNumber) return json({ error: "El número debe coincidir con un WhatsApp registrado (celular colombiano)." }, 400);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_ECONOMY_BALANCE) {
    return json({ error: "Ingresa un monto entero válido en COP." }, 400);
  }
  if ("description" in body && typeof body.description !== "string") {
    return json({ error: "El concepto no es válido." }, 400);
  }

  const guild = getSharedGuildId();
  if (!guild) return json({ error: "La economía compartida no está configurada." }, 503);
  try {
    const activeChatCitizen = await getActiveChatCitizen(discordId);
    if (!activeChatCitizen) return json({ error: "Registra una cédula y activa tu WhatsApp antes de transferir." }, 409);

    const result = await prisma.$transaction(async (tx) => {
      const sender = await syncSharedCitizen(tx, guild, discordId);
      if (!sender || sender.id !== activeChatCitizen.id) {
        throw new NequiError("Cambió tu personaje activo. Actualiza la página e inténtalo de nuevo.", 409);
      }
      const senderPhone = activeChatCitizen.phoneNumber;
      if (phoneNumber === senderPhone) throw new NequiError("No puedes transferir a tu propio número.");

      const recipientLine = await tx.citizenPhone.findUnique({
        where: { phoneNumber },
        include: { citizen: { select: { id: true, discordId: true, nombres: true, apellidos: true } } },
      });
      if (!recipientLine) throw new NequiError("No existe una cuenta Nequi asociada a ese WhatsApp.", 404);
      const recipient = recipientLine.citizen;
      if (recipient.id === sender.id) throw new NequiError("No puedes transferirte a tu propio número.");
      const recipientAccounts = await tx.$queryRaw<Array<{ bank: number }>>(
        Prisma.sql`SELECT bank FROM eco WHERE guild = ${guild} AND user = ${recipient.discordId} LIMIT 1`,
      );
      if (!recipientAccounts[0]) throw new NequiError("No se encontró la cuenta compartida del destinatario.", 409);

      const senderDebit = await tx.$executeRaw(
        Prisma.sql`UPDATE eco SET bank = bank - ${amount}
          WHERE guild = ${guild} AND user = ${sender.discordId} AND bank >= ${amount}`,
      );
      if (senderDebit !== 1) throw new NequiError("Saldo bancario insuficiente.");

      const recipientCredit = await tx.$executeRaw(
        Prisma.sql`UPDATE eco SET bank = bank + ${amount}
          WHERE guild = ${guild} AND user = ${recipient.discordId}
            AND bank <= ${MAX_ECONOMY_BALANCE - amount}`,
      );
      if (recipientCredit !== 1) throw new NequiError("No se pudo acreditar la cuenta del destinatario.", 409);

      await tx.citizen.update({
        where: { id: sender.id },
        data: { banco: { decrement: amount }, updatedAt: new Date() },
      });
      await tx.citizen.update({
        where: { id: recipient.id },
        data: { banco: recipientAccounts[0].bank + amount, updatedAt: new Date() },
      });
      await tx.transaction.createMany({
        data: [
          {
            citizenId: sender.id,
            tipo: "NEQUI",
            monto: -amount,
            detalle: `Transferencia Nequi a ${recipient.nombres} · ${phoneNumber}${description ? ` · ${description}` : ""}`,
          },
          {
            citizenId: recipient.id,
            tipo: "NEQUI",
            monto: amount,
            detalle: `Transferencia Nequi recibida de ${sender.nombres} · ${senderPhone}${description ? ` · ${description}` : ""}`,
          },
        ],
      });
      return { amount, recipientName: `${recipient.nombres} ${recipient.apellidos}`, phoneNumber };
    });
    return json({ ...result, message: "Transferencia Nequi completada." });
  } catch (error) {
    if (error instanceof NequiError) return json({ error: error.message }, error.status);
    console.error("No se pudo procesar la transferencia Nequi:", error);
    return json({ error: "No se pudo completar la transferencia." }, 500);
  }
}
