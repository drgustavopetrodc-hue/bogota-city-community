import { randomInt } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import {
  getCatalogVehicle,
  VEHICLE_REGISTRATION_FEE,
} from "@/lib/vehicle-catalog";

class VehiclePurchaseError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function randomPlate() {
  const letters = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const prefix = Array.from({ length: 3 }, () => letters[randomInt(letters.length)]).join("");
  return `${prefix}${String(randomInt(100, 1000))}`;
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json({ error: "Tu acceso al portal está suspendido por una sanción vigente." }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || typeof body.catalogId !== "string" || typeof body.color !== "string") {
    return NextResponse.json({ error: "Selecciona un vehículo y su color." }, { status: 400 });
  }
  const catalogVehicle = getCatalogVehicle(body.catalogId);
  const color = body.color.trim();
  if (!catalogVehicle) return NextResponse.json({ error: "El vehículo seleccionado no existe." }, { status: 400 });
  if (color.length < 2 || color.length > 30) {
    return NextResponse.json({ error: "Escribe un color válido para el vehículo." }, { status: 400 });
  }

  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) throw new VehiclePurchaseError("Debes tener una cédula para comprar vehículos.", 404);

      const accounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>`
        SELECT cash, bank FROM eco
        WHERE guild = ${guild} AND user = ${citizen.discordId} LIMIT 1
      `;
      const account = accounts[0];
      if (!account) throw new VehiclePurchaseError("No se encontró la cuenta compartida.", 409);

      const total = catalogVehicle.price + VEHICLE_REGISTRATION_FEE;
      if (account.cash + account.bank < total) {
        throw new VehiclePurchaseError(
          `Fondos insuficientes. El vehículo y su registro cuestan $${total.toLocaleString("es-CO")} COP.`,
        );
      }

      const cashPayment = Math.min(account.cash, total);
      const bankPayment = total - cashPayment;
      const debit = await tx.$executeRaw`
        UPDATE eco SET cash = cash - ${cashPayment}, bank = bank - ${bankPayment}
        WHERE guild = ${guild} AND user = ${citizen.discordId}
          AND cash >= ${cashPayment} AND bank >= ${bankPayment}
      `;
      if (debit !== 1) throw new VehiclePurchaseError("El saldo cambió. Actualiza la página e inténtalo de nuevo.", 409);

      let placa = "";
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = randomPlate();
        const existing = await tx.vehicle.findUnique({ where: { placa: candidate }, select: { id: true } });
        if (!existing) {
          placa = candidate;
          break;
        }
      }
      if (!placa) throw new VehiclePurchaseError("No se pudo generar una placa disponible. Inténtalo otra vez.", 503);

      const firstSpace = catalogVehicle.name.indexOf(" ");
      const marca = firstSpace < 0 ? catalogVehicle.name : catalogVehicle.name.slice(0, firstSpace);
      const modelo = firstSpace < 0
        ? ""
        : catalogVehicle.name.slice(firstSpace + 1).replace(/\s*\((\d{4})\)$/, " ($1)");
      const vehicle = await tx.vehicle.create({
        data: {
          citizenId: citizen.id,
          placa,
          marca,
          modelo,
          color,
          emisor: "Compra ciudadana",
        },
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
          tipo: "COMPRA VEHÍCULO",
          monto: -total,
          detalle: `${catalogVehicle.name} · vehículo $${catalogVehicle.price.toLocaleString("es-CO")} + registro $${VEHICLE_REGISTRATION_FEE.toLocaleString("es-CO")}`,
        },
      });
      return { vehicle, total };
    });

    return NextResponse.json({ ...result, ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof VehiclePurchaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "La placa generada ya está registrada. Inténtalo de nuevo." }, { status: 409 });
    }
    console.error("No se pudo completar la compra del vehículo:", error);
    return NextResponse.json({ error: "No se pudo completar la compra del vehículo." }, { status: 500 });
  }
}
