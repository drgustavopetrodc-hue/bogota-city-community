import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { DEEP_WEB_MAX_LISTING_PRICE } from "@/lib/deep-web";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

class ListingError extends Error {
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
  if (
    !isObject(body) ||
    (body.assetType !== "VEHICLE" && body.assetType !== "PROPERTY") ||
    typeof body.assetId !== "string" ||
    typeof body.description !== "string"
  ) {
    return NextResponse.json({ error: "Selecciona un vehículo o propiedad y escribe una descripción válida." }, { status: 400 });
  }
  const price = Number(body.price);
  const description = body.description.trim();
  if (!Number.isSafeInteger(price) || price < 1 || price > DEEP_WEB_MAX_LISTING_PRICE) {
    return NextResponse.json({ error: `El precio debe ser de $1 a $${DEEP_WEB_MAX_LISTING_PRICE.toLocaleString("es-CO")} COP.` }, { status: 400 });
  }
  if (description.length > 500) return NextResponse.json({ error: "La descripción no puede superar 500 caracteres." }, { status: 400 });

  const guild = getSharedGuildId();
  if (!guild) return NextResponse.json({ error: "La economía compartida no está configurada." }, { status: 503 });

  try {
    const listing = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) throw new ListingError("Registra una cédula para publicar.", 409);

      if (body.assetType === "VEHICLE") {
        const vehicle = await tx.vehicle.findFirst({
          where: { id: body.assetId as string, citizenId: citizen.id, estado: "ACTIVO" },
          select: { id: true, placa: true, marca: true, modelo: true, color: true },
        });
        if (!vehicle) throw new ListingError("Ese vehículo no está disponible en tu inventario.", 404);
        const current = await tx.deepWebListing.findFirst({
          where: { vehicleId: vehicle.id, status: "ACTIVE" },
          select: { id: true },
        });
        if (current) throw new ListingError("Ese vehículo ya está publicado.", 409);
        return tx.deepWebListing.create({
          data: {
            sellerId: citizen.id,
            assetType: "VEHICLE",
            vehicleId: vehicle.id,
            title: `${vehicle.marca} ${vehicle.modelo} · ${vehicle.placa}`,
            description: [vehicle.color, description].filter(Boolean).join(" · "),
            price,
          },
        });
      }

      const property = await tx.deepWebProperty.findFirst({
        where: { id: body.assetId as string, citizenId: citizen.id },
        select: { id: true, name: true, address: true, description: true },
      });
      if (!property) throw new ListingError("Esa propiedad no está disponible en tu inventario.", 404);
      const current = await tx.deepWebListing.findFirst({
        where: { propertyId: property.id, status: "ACTIVE" },
        select: { id: true },
      });
      if (current) throw new ListingError("Esa propiedad ya está publicada.", 409);
      return tx.deepWebListing.create({
        data: {
          sellerId: citizen.id,
          assetType: "PROPERTY",
          propertyId: property.id,
          title: property.name,
          description: [property.address, property.description, description].filter(Boolean).join(" · ").slice(0, 1000),
          price,
        },
      });
    });
    return NextResponse.json({ listing }, { status: 201 });
  } catch (error) {
    if (error instanceof ListingError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("No se pudo crear la publicación de Deep Web:", error);
    return NextResponse.json({ error: "No se pudo crear la publicación." }, { status: 500 });
  }
}
