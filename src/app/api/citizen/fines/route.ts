import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { hasActiveSanction } from "@/lib/access";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { botCharacterIdentity, getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";

const FINE_TYPES = ["MULTA", "COMPARENDO", "SANCION"];

class PaymentError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) {
    return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  }
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json(
      { error: "Tu acceso al portal está suspendido por una sanción vigente." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "La solicitud no es válida." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.id !== "string" || !/^[A-Za-z0-9:_-]{1,40}$/.test(body.id)) {
    return NextResponse.json({ error: "La multa seleccionada no es válida." }, { status: 400 });
  }
  const recordId = body.id;

  const guild = getSharedGuildId();
  if (!guild) {
    return NextResponse.json(
      { error: "La economía compartida no está configurada." },
      { status: 503 },
    );
  }

  try {
    const citizen = await prisma.$transaction(async (tx) => {
      const owner = await syncSharedCitizen(tx, guild, discordId);
      if (!owner) throw new PaymentError("Debes tener una cédula para pagar multas.", 404);
      const character = botCharacterIdentity(owner.discordId);

      const record = await tx.registro.findUnique({ where: { id: recordId } });
      if (!record || record.citizenId !== owner.id || !FINE_TYPES.includes(record.tipo)) {
        throw new PaymentError("No se encontró esa multa en tu expediente.", 404);
      }
      if (record.estado !== "ACTIVO" || record.monto <= 0) {
        throw new PaymentError("La multa ya no está pendiente de pago.", 409);
      }

      const accounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>`
        SELECT cash, bank FROM eco WHERE guild = ${guild} AND user = ${owner.discordId} LIMIT 1
      `;
      const account = accounts[0];
      if (!account) throw new PaymentError("No se encontró tu cuenta compartida.", 409);
      if (account.cash + account.bank < record.monto) {
        throw new PaymentError("No tienes suficiente dinero entre efectivo y banco.");
      }

      const paidRecord = await tx.registro.updateMany({
        where: { id: record.id, citizenId: owner.id, estado: "ACTIVO" },
        data: { estado: "PAGADO" },
      });
      if (paidRecord.count !== 1) {
        throw new PaymentError("La multa ya fue pagada o anulada.", 409);
      }

      const botFine = /^botfine:(\d+)$/.exec(record.id);
      if (botFine) {
        const paidBotFine = await tx.botFine.updateMany({
          where: {
            id: Number(botFine[1]),
            guild,
            user: character.user,
            paid: 0,
            pj: character.pj,
          },
          data: { paid: 1 },
        });
        if (paidBotFine.count !== 1) {
          throw new PaymentError("La multa del bot ya no está pendiente.", 409);
        }
      }

      const cashPayment = Math.min(account.cash, record.monto);
      const bankPayment = record.monto - cashPayment;
      const debit = await tx.$executeRaw`
        UPDATE eco
        SET cash = cash - ${cashPayment}, bank = bank - ${bankPayment}
        WHERE guild = ${guild} AND user = ${owner.discordId}
          AND cash >= ${cashPayment} AND bank >= ${bankPayment}
      `;
      if (debit !== 1) {
        throw new PaymentError("El saldo cambió. Actualiza la página e inténtalo de nuevo.", 409);
      }

      await tx.citizen.update({
        where: { id: owner.id },
        data: {
          efectivo: { decrement: cashPayment },
          banco: { decrement: bankPayment },
          multas: Math.max(0, owner.multas - record.monto),
          updatedAt: new Date(),
        },
      });
      await tx.transaction.create({
        data: {
          citizenId: owner.id,
          tipo: "PAGO MULTA",
          monto: -record.monto,
          detalle: `Pago de ${record.tipo.toLowerCase()}: ${record.descripcion}`.slice(0, 120),
        },
      });

      return tx.citizen.findUnique({
        where: { id: owner.id },
        include: {
          transacciones: { orderBy: { createdAt: "desc" }, take: 25 },
          registros: { orderBy: { createdAt: "desc" }, take: 50 },
          licencias: { orderBy: { createdAt: "desc" } },
          vehiculos: { orderBy: { createdAt: "desc" } },
          casos: { orderBy: { createdAt: "desc" }, take: 20 },
        },
      });
    });

    return NextResponse.json({ citizen });
  } catch (error) {
    if (error instanceof PaymentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("No se pudo pagar la multa:", error);
    return NextResponse.json({ error: "No se pudo pagar la multa." }, { status: 500 });
  }
}
