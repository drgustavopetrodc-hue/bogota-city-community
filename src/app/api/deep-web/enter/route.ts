import { randomInt } from "node:crypto";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { DEEP_WEB_BASE_RISK_PERCENT, getDeepWebVpnTier } from "@/lib/deep-web";
import { emptySharedWallet, readSharedWallet } from "@/lib/deep-web-economy";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

class EntryError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json({ error: "Tu acceso al portal está suspendido por una sanción vigente." }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || typeof body.visitKey !== "string" || !/^[a-zA-Z0-9-]{8,80}$/.test(body.visitKey)) {
    return NextResponse.json({ error: "No se pudo validar la entrada a la Deep Web." }, { status: 400 });
  }
  const visitKey = body.visitKey;
  const requestedTier = body.vpnTier === null ? null : getDeepWebVpnTier(body.vpnTier);
  if (body.vpnTier !== null && !requestedTier) {
    return NextResponse.json({ error: "El VPN seleccionado no es válido." }, { status: 400 });
  }

  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const visit = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) throw new EntryError("Registra una cédula para usar la Deep Web.", 409);

      const previousVisit = await tx.deepWebVisit.findUnique({
        where: { citizenId_visitKey: { citizenId: citizen.id, visitKey } },
      });
      if (previousVisit) return previousVisit;

      let riskPercent = DEEP_WEB_BASE_RISK_PERCENT;
      let vpnTier: string | null = null;
      if (requestedTier) {
        const inventory = await tx.deepWebVpnInventory.findUnique({
          where: { citizenId_tier: { citizenId: citizen.id, tier: requestedTier.id } },
          select: { id: true, quantity: true },
        });
        if (!inventory || inventory.quantity < 1) {
          throw new EntryError(`No tienes unidades de ${requestedTier.name}. Compra una en la tienda VPN.`, 409);
        }
        const consumed = await tx.deepWebVpnInventory.updateMany({
          where: { id: inventory.id, quantity: { gt: 0 } },
          data: { quantity: { decrement: 1 } },
        });
        if (consumed.count !== 1) throw new EntryError("El inventario VPN cambió. Actualiza e inténtalo otra vez.", 409);
        riskPercent = requestedTier.riskPercent;
        vpnTier = requestedTier.id;
      }

      const account = await readSharedWallet(tx, guild, citizen.discordId);
      if (!account) throw new EntryError("No se encontró la cuenta compartida.", 409);
      const hacked = randomInt(100) < riskPercent;
      let stolenAmount = 0;
      if (hacked) {
        const stolen = await emptySharedWallet(tx, guild, citizen, account);
        if (stolen === null) throw new EntryError("No se pudo actualizar la cuenta compartida.", 409);
        stolenAmount = stolen.cash + stolen.bank;
        const transactions = [
          ...(stolen.cash > 0 ? [{
            citizenId: citizen.id,
            tipo: "ROBO DEEP WEB",
            monto: -stolen.cash,
            detalle: `Hackeo de cuenta · efectivo${vpnTier ? ` · VPN ${requestedTier?.name}` : " · sin VPN"}.`,
          }] : []),
          ...(stolen.bank > 0 ? [{
            citizenId: citizen.id,
            tipo: "ROBO DEEP WEB",
            monto: -stolen.bank,
            detalle: `Hackeo de cuenta · banco${vpnTier ? ` · VPN ${requestedTier?.name}` : " · sin VPN"}.`,
          }] : []),
        ];
        if (transactions.length) {
          await tx.transaction.createMany({ data: transactions });
        }
      }

      return tx.deepWebVisit.create({
        data: {
          citizenId: citizen.id,
          visitKey,
          vpnTier,
          riskPercent,
          hacked,
          stolenAmount,
        },
      });
    });

    return NextResponse.json({
      visit: {
        id: visit.id,
        vpnTier: visit.vpnTier,
        riskPercent: visit.riskPercent,
        hacked: visit.hacked,
        stolenAmount: visit.stolenAmount,
        createdAt: visit.createdAt,
      },
    });
  } catch (error) {
    if (error instanceof EntryError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guild, discordId));
      const previousVisit = citizen
        ? await prisma.deepWebVisit.findUnique({
            where: { citizenId_visitKey: { citizenId: citizen.id, visitKey } },
          })
        : null;
      if (previousVisit) {
        return NextResponse.json({
          visit: {
            id: previousVisit.id,
            vpnTier: previousVisit.vpnTier,
            riskPercent: previousVisit.riskPercent,
            hacked: previousVisit.hacked,
            stolenAmount: previousVisit.stolenAmount,
            createdAt: previousVisit.createdAt,
          },
        });
      }
    }
    console.error("No se pudo procesar la entrada a la Deep Web:", error);
    return NextResponse.json({ error: "No se pudo procesar la entrada a la Deep Web." }, { status: 500 });
  }
}
