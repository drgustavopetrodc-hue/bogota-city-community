import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";
import { readSharedWallet } from "@/lib/deep-web-economy";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guild, discordId));
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar la Deep Web." }, { status: 409 });
    const [wallet, listings, vehicles, properties, vpnInventory] = await Promise.all([
      prisma.$transaction((tx) => readSharedWallet(tx, guild, citizen.discordId)),
      prisma.deepWebListing.findMany({
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          seller: { select: { id: true, nombres: true, apellidos: true } },
          vehicle: { select: { placa: true, marca: true, modelo: true, color: true } },
          property: { select: { name: true, address: true } },
        },
      }),
      prisma.vehicle.findMany({
        where: {
          citizenId: citizen.id,
          estado: "ACTIVO",
          deepWebListings: { none: { status: "ACTIVE" } },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, placa: true, marca: true, modelo: true, color: true },
      }),
      prisma.deepWebProperty.findMany({
        where: { citizenId: citizen.id, listings: { none: { status: "ACTIVE" } } },
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, address: true, description: true },
      }),
      prisma.deepWebVpnInventory.findMany({
        where: { citizenId: citizen.id, quantity: { gt: 0 } },
        select: { tier: true, quantity: true },
      }),
    ]);

    return NextResponse.json({
      citizenId: citizen.id,
      balance: { cash: wallet?.cash ?? 0, bank: wallet?.bank ?? 0 },
      listings: listings.map((listing) => ({
        id: listing.id,
        sellerId: listing.sellerId,
        sellerName: `${listing.seller.nombres} ${listing.seller.apellidos}`,
        assetType: listing.assetType,
        title: listing.title,
        description: listing.description,
        price: listing.price,
        createdAt: listing.createdAt,
        vehicle: listing.vehicle,
        property: listing.property,
      })),
      vehicles,
      properties,
      vpnInventory,
    });
  } catch (error) {
    console.error("No se pudo cargar la Deep Web:", error);
    return NextResponse.json({ error: "No se pudo cargar la Deep Web." }, { status: 500 });
  }
}
