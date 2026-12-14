import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function normalizeNuip(value: string) {
  return value.replace(/[.\s-]/g, "");
}

export async function GET() {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  try {
    const properties = await prisma.deepWebProperty.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        citizen: { select: { nuip: true, nombres: true, apellidos: true } },
      },
    });
    return NextResponse.json({ properties });
  } catch (error) {
    console.error("No se pudieron cargar las propiedades de roleplay:", error);
    return fail("No se pudieron cargar las propiedades.", 500);
  }
}

export async function POST(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (
    !isObject(body) ||
    typeof body.ownerNuip !== "string" ||
    typeof body.name !== "string" ||
    typeof body.address !== "string" ||
    typeof body.description !== "string"
  ) {
    return fail("Completa los datos de la propiedad y su propietario.");
  }
  const ownerNuip = normalizeNuip(body.ownerNuip);
  const name = body.name.trim();
  const address = body.address.trim();
  const description = body.description.trim();
  if (!/^\d{6,12}$/.test(ownerNuip)) return fail("El NUIP del propietario no es válido.");
  if (name.length < 2 || name.length > 80) return fail("El nombre debe tener entre 2 y 80 caracteres.");
  if (address.length < 3 || address.length > 120) return fail("La dirección debe tener entre 3 y 120 caracteres.");
  if (description.length > 500) return fail("La descripción no puede superar 500 caracteres.");

  try {
    const owner = await prisma.citizen.findUnique({
      where: { nuip: ownerNuip },
      select: { id: true, nuip: true, nombres: true, apellidos: true },
    });
    if (!owner) return fail("No existe un ciudadano con ese NUIP.", 404);
    const property = await prisma.deepWebProperty.create({
      data: { citizenId: owner.id, name, address, description },
    });
    await audit(
      { tag: guard.tag, discordId: guard.discordId },
      "REGISTRAR PROPIEDAD RP",
      `${name} · ${address} · NUIP ${owner.nuip}`,
    );
    return NextResponse.json({
      property: {
        ...property,
        citizen: { nuip: owner.nuip, nombres: owner.nombres, apellidos: owner.apellidos },
      },
    }, { status: 201 });
  } catch (error) {
    if (
      typeof error === "object" && error !== null &&
      "code" in error && error.code === "P2002"
    ) {
      return fail("Ya existe una propiedad registrada con esa dirección.", 409);
    }
    console.error("No se pudo registrar la propiedad de roleplay:", error);
    return fail("No se pudo registrar la propiedad.", 500);
  }
}
