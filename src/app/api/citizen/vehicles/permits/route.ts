import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { VEHICLE_PERMIT_PRICE, VEHICLE_PERMIT_VALIDITY_DAYS } from "@/lib/vehicle-catalog";

type PermitType = "SOAT" | "TECNOMECANICA";

class PermitPurchaseError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function permitExpiryAfter(date: Date) {
  const expiration = new Date(date);
  expiration.setUTCDate(expiration.getUTCDate() + VEHICLE_PERMIT_VALIDITY_DAYS);
  return expiration;
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json({ error: "Tu acceso al portal está suspendido por una sanción vigente." }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (
    !isRecord(body) ||
    typeof body.vehicleId !== "string" ||
    !["SOAT", "TECNOMECANICA"].includes(String(body.tipo))
  ) {
    return NextResponse.json({ error: "Selecciona un vehículo y un trámite válido." }, { status: 400 });
  }
  const tipo = body.tipo as PermitType;
  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const permit = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) throw new PermitPurchaseError("Debes tener una cédula para comprar permisos.", 404);

      const vehicle = await tx.vehicle.findFirst({
        where: { id: body.vehicleId as string, citizenId: citizen.id },
        select: { id: true, placa: true, marca: true, modelo: true },
      });
      if (!vehicle) throw new PermitPurchaseError("El vehículo no pertenece a tu personaje activo.", 404);

      const accounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>`
        SELECT cash, bank FROM eco
        WHERE guild = ${guild} AND user = ${citizen.discordId} LIMIT 1
      `;
      const account = accounts[0];
      if (!account) throw new PermitPurchaseError("No se encontró la cuenta compartida.", 409);
      if (account.cash + account.bank < VEHICLE_PERMIT_PRICE) {
        throw new PermitPurchaseError("No tienes suficiente dinero para pagar este trámite.");
      }

      const cashPayment = Math.min(account.cash, VEHICLE_PERMIT_PRICE);
      const bankPayment = VEHICLE_PERMIT_PRICE - cashPayment;
      const debit = await tx.$executeRaw`
        UPDATE eco SET cash = cash - ${cashPayment}, bank = bank - ${bankPayment}
        WHERE guild = ${guild} AND user = ${citizen.discordId}
          AND cash >= ${cashPayment} AND bank >= ${bankPayment}
      `;
      if (debit !== 1) throw new PermitPurchaseError("El saldo cambió. Actualiza la página e inténtalo de nuevo.", 409);

      const now = new Date();
      const existing = await tx.vehiclePermit.findUnique({
        where: { vehicleId_tipo: { vehicleId: vehicle.id, tipo } },
      });
      if (existing) {
        await tx.vehiclePermitInvoice.updateMany({
          where: {
            vehiclePermitId: existing.id,
            validUntil: existing.validUntil,
            status: "PENDIENTE",
          },
          data: { status: "PAGADA", paidAt: now },
        });
      }
      const currentValidUntil = existing && existing.validUntil > now ? existing.validUntil : now;
      const validUntil = permitExpiryAfter(currentValidUntil);
      const updatedPermit = await tx.vehiclePermit.upsert({
        where: { vehicleId_tipo: { vehicleId: vehicle.id, tipo } },
        create: { vehicleId: vehicle.id, tipo, validUntil },
        update: { validUntil },
      });

      await tx.citizen.update({
        where: { id: citizen.id },
        data: {
          efectivo: { decrement: cashPayment },
          banco: { decrement: bankPayment },
        },
      });
      await tx.transaction.create({
        data: {
          citizenId: citizen.id,
          tipo: `PAGO ${tipo}`,
          monto: -VEHICLE_PERMIT_PRICE,
          detalle: `${tipo} para ${vehicle.marca} ${vehicle.modelo} · placa ${vehicle.placa}`,
        },
      });
      return updatedPermit;
    });

    return NextResponse.json({ ok: true, permit });
  } catch (error) {
    if (error instanceof PermitPurchaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("No se pudo completar la compra del permiso vehicular:", error);
    return NextResponse.json({ error: "No se pudo completar el trámite vehicular." }, { status: 500 });
  }
}
