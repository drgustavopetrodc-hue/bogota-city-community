import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { creditSharedBank, debitSharedWallet, readSharedWallet } from "@/lib/deep-web-economy";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

class PurchaseError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function PATCH(request: Request, { params }: { params: { listingId: string } }) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json({ error: "Tu acceso al portal está suspendido por una sanción vigente." }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || (body.action !== "buy" && body.action !== "cancel")) {
    return NextResponse.json({ error: "Selecciona una acción válida para la publicación." }, { status: 400 });
  }
  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const buyer = await syncSharedCitizen(tx, guild, discordId);
      if (!buyer) throw new PurchaseError("Registra una cédula para usar el mercado.", 409);
      const listing = await tx.deepWebListing.findUnique({
        where: { id: params.listingId },
        include: {
          seller: { select: { id: true, discordId: true, nombres: true, apellidos: true } },
          vehicle: { select: { id: true, marca: true, modelo: true, placa: true, citizenId: true } },
          property: { select: { id: true, name: true, address: true, citizenId: true } },
        },
      });
      if (!listing || listing.status !== "ACTIVE") throw new PurchaseError("Esta publicación ya no está disponible.", 404);

      if (body.action === "cancel") {
        if (listing.sellerId !== buyer.id) throw new PurchaseError("Solo el vendedor puede retirar esta publicación.", 403);
        const changed = await tx.deepWebListing.updateMany({
          where: { id: listing.id, sellerId: buyer.id, status: "ACTIVE" },
          data: { status: "CANCELLED" },
        });
        if (changed.count !== 1) throw new PurchaseError("La publicación ya cambió de estado.", 409);
        return { cancelled: true, listingId: listing.id };
      }

      if (listing.sellerId === buyer.id) throw new PurchaseError("No puedes comprar tu propia publicación.");
      if (!Number.isSafeInteger(listing.price) || listing.price < 1) {
        throw new PurchaseError("El precio de esta publicación no es válido.", 409);
      }
      if (
        (listing.assetType === "VEHICLE" && (!listing.vehicle || listing.vehicle.citizenId !== listing.sellerId || listing.property)) ||
        (listing.assetType === "PROPERTY" && (!listing.property || listing.property.citizenId !== listing.sellerId || listing.vehicle)) ||
        (listing.assetType !== "VEHICLE" && listing.assetType !== "PROPERTY")
      ) {
        throw new PurchaseError("El propietario del bien cambió; la publicación ya no se puede vender.", 409);
      }

      const buyerAccount = await readSharedWallet(tx, guild, buyer.discordId);
      if (!buyerAccount) throw new PurchaseError("No se encontró tu cuenta compartida.", 409);
      const payment = await debitSharedWallet(tx, guild, buyer, buyerAccount, listing.price);
      if (!payment) throw new PurchaseError("Fondos insuficientes para comprar este bien.");

      const sellerPaid = await creditSharedBank(tx, guild, listing.seller, listing.price);
      if (!sellerPaid) throw new PurchaseError("No se encontró la cuenta compartida del vendedor.", 409);

      if (listing.vehicle) {
        await tx.vehicle.update({
          where: { id: listing.vehicle.id },
          data: { citizenId: buyer.id },
        });
      } else if (listing.property) {
        await tx.deepWebProperty.update({
          where: { id: listing.property.id },
          data: { citizenId: buyer.id },
        });
      }

      const changed = await tx.deepWebListing.updateMany({
        where: { id: listing.id, status: "ACTIVE" },
        data: { status: "SOLD", buyerId: buyer.id, soldAt: new Date() },
      });
      if (changed.count !== 1) throw new PurchaseError("La publicación ya fue comprada por otra persona.", 409);

      const assetName = listing.title;
      await tx.transaction.createMany({
        data: [
          {
            citizenId: buyer.id,
            tipo: "COMPRA DEEP WEB",
            monto: -listing.price,
            detalle: `${assetName} · compra en mercado de roleplay`,
          },
          {
            citizenId: listing.sellerId,
            tipo: "VENTA DEEP WEB",
            monto: listing.price,
            detalle: `${assetName} · venta en mercado de roleplay`,
          },
        ],
      });
      return { bought: true, listingId: listing.id, price: listing.price };
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PurchaseError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("Error de base de datos en compra de Deep Web:", error);
    } else {
      console.error("No se pudo procesar la publicación de Deep Web:", error);
    }
    return NextResponse.json({ error: "No se pudo procesar la operación del mercado." }, { status: 500 });
  }
}
