import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { getDeepWebVpnTier } from "@/lib/deep-web";
import { debitSharedWallet, readSharedWallet } from "@/lib/deep-web-economy";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

class VpnPurchaseError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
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
  const tier = body && typeof body === "object" && "tier" in body
    ? getDeepWebVpnTier(body.tier)
    : null;
  if (!tier) return NextResponse.json({ error: "Selecciona un VPN disponible." }, { status: 400 });
  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const inventory = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) return null;
      const account = await readSharedWallet(tx, guild, citizen.discordId);
      if (!account) throw new VpnPurchaseError("No se encontró la cuenta compartida.", 409);
      const payment = await debitSharedWallet(tx, guild, citizen, account, tier.price);
      if (!payment) throw new VpnPurchaseError("Fondos insuficientes para comprar este VPN.");
      await tx.transaction.create({
        data: {
          citizenId: citizen.id,
          tipo: "COMPRA VPN DEEP WEB",
          monto: -tier.price,
          detalle: `${tier.name} · protección de un uso`,
        },
      });
      return tx.deepWebVpnInventory.upsert({
        where: { citizenId_tier: { citizenId: citizen.id, tier: tier.id } },
        create: { citizenId: citizen.id, tier: tier.id, quantity: 1 },
        update: { quantity: { increment: 1 } },
        select: { tier: true, quantity: true },
      });
    });
    if (!inventory) return NextResponse.json({ error: "Registra una cédula para comprar VPN." }, { status: 409 });
    return NextResponse.json({ inventory, purchased: tier.id }, { status: 201 });
  } catch (error) {
    if (error instanceof VpnPurchaseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("Error de base de datos al comprar VPN:", error);
    }
    console.error("No se pudo comprar el VPN:", error);
    return NextResponse.json({ error: "No se pudo comprar el VPN." }, { status: 500 });
  }
}
