import { Prisma } from "@/generated/prisma/client";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { VEHICLE_PERMIT_PRICE, VEHICLE_PERMIT_VALIDITY_DAYS } from "@/lib/vehicle-catalog";

class InvoiceError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json({ error: "Tu acceso al portal está suspendido por una sanción vigente." }, { status: 403 });
  }
  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const invoices = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) return [];
      return tx.vehiclePermitInvoice.findMany({
        where: { citizenId: citizen.id, status: "PENDIENTE" },
        include: { vehiclePermit: { include: { vehicle: true } } },
        orderBy: { createdAt: "desc" },
      });
    });
    return NextResponse.json({
      invoices: invoices.map((invoice) => ({
        id: invoice.id,
        tipo: invoice.tipo,
        amount: invoice.amount,
        validUntil: invoice.validUntil,
        createdAt: invoice.createdAt,
        vehicle: {
          placa: invoice.vehiclePermit.vehicle.placa,
          marca: invoice.vehiclePermit.vehicle.marca,
          modelo: invoice.vehiclePermit.vehicle.modelo,
        },
      })),
    });
  } catch (error) {
    console.error("No se pudieron cargar las facturas vehiculares:", error);
    return NextResponse.json({ error: "No se pudieron cargar las facturas." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json({ error: "Tu acceso al portal está suspendido por una sanción vigente." }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || typeof body.invoiceId !== "string" || !body.invoiceId) {
    return NextResponse.json({ error: "Selecciona una factura válida." }, { status: 400 });
  }
  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) throw new InvoiceError("Debes tener una cédula para pagar facturas.", 404);
      const invoice = await tx.vehiclePermitInvoice.findFirst({
        where: { id: body.invoiceId as string, citizenId: citizen.id },
        include: { vehiclePermit: { include: { vehicle: true } } },
      });
      if (!invoice) throw new InvoiceError("No se encontró esa factura para tu personaje activo.", 404);
      if (invoice.status !== "PENDIENTE") throw new InvoiceError("Esta factura ya fue pagada.", 409);
      if (invoice.amount !== VEHICLE_PERMIT_PRICE) {
        throw new InvoiceError("El valor de la factura no es válido. Contacta al equipo de soporte.", 409);
      }
      if (invoice.vehiclePermit.validUntil.getTime() !== invoice.validUntil.getTime()) {
        throw new InvoiceError("La vigencia de este permiso cambió. Actualiza la lista de facturas.", 409);
      }

      const accounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>(
        Prisma.sql`SELECT cash, bank FROM eco
          WHERE guild = ${guild} AND user = ${citizen.discordId} LIMIT 1`,
      );
      const account = accounts[0];
      if (!account) throw new InvoiceError("No se encontró la cuenta compartida.", 409);
      if (account.cash + account.bank < invoice.amount) {
        throw new InvoiceError("No tienes saldo suficiente para pagar esta factura.");
      }

      const claimed = await tx.vehiclePermitInvoice.updateMany({
        where: { id: invoice.id, citizenId: citizen.id, status: "PENDIENTE" },
        data: { status: "PAGADA", paidAt: new Date() },
      });
      if (claimed.count !== 1) throw new InvoiceError("La factura ya fue pagada.", 409);

      const cashPayment = Math.min(account.cash, invoice.amount);
      const bankPayment = invoice.amount - cashPayment;
      const debit = await tx.$executeRaw(
        Prisma.sql`UPDATE eco SET cash = cash - ${cashPayment}, bank = bank - ${bankPayment}
          WHERE guild = ${guild} AND user = ${citizen.discordId}
            AND cash >= ${cashPayment} AND bank >= ${bankPayment}`,
      );
      if (debit !== 1) throw new InvoiceError("El saldo cambió. Actualiza la página e inténtalo de nuevo.", 409);

      const now = new Date();
      const renewalBase = invoice.vehiclePermit.validUntil > now ? invoice.vehiclePermit.validUntil : now;
      const validUntil = new Date(renewalBase);
      validUntil.setUTCDate(validUntil.getUTCDate() + VEHICLE_PERMIT_VALIDITY_DAYS);
      await tx.vehiclePermit.update({
        where: { id: invoice.vehiclePermitId },
        data: { validUntil },
      });
      await tx.citizen.update({
        where: { id: citizen.id },
        data: {
          efectivo: { decrement: cashPayment },
          banco: { decrement: bankPayment },
          updatedAt: now,
        },
      });
      await tx.transaction.create({
        data: {
          citizenId: citizen.id,
          tipo: "PAGO FACTURA VEHICULAR",
          monto: -invoice.amount,
          detalle: `Factura ${invoice.tipo} · ${invoice.vehiclePermit.vehicle.marca} ${invoice.vehiclePermit.vehicle.modelo} · placa ${invoice.vehiclePermit.vehicle.placa}`,
        },
      });

      return { invoiceId: invoice.id, validUntil };
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof InvoiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("No se pudo pagar la factura vehicular:", error);
    return NextResponse.json({ error: "No se pudo pagar la factura. Intenta de nuevo." }, { status: 500 });
  }
}
