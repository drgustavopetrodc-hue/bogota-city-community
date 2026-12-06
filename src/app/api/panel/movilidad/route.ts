import { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { prisma } from "@/lib/prisma";

const CATEGORIAS = ["A1", "A2", "B1", "B2", "B3", "C1", "C2", "C3"];
const LICENSE_STATES = ["VIGENTE", "SUSPENDIDA", "CANCELADA"];
const VEHICLE_STATES = ["ACTIVO", "INMOVILIZADO", "BAJA"];

export async function POST(request: Request) {
  const guard = await requirePanel(["movilidad"]);
  if (!guard.ok) return guard.response;

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud invalida.");

  const citizen = await prisma.citizen.findUnique({ where: { nuip: str(body.nuip, 20) } });
  if (!citizen) return fail("No existe un ciudadano con ese NUIP.", 404);

  if (body.kind === "license") {
    const categoria = str(body.categoria, 3);
    if (!CATEGORIAS.includes(categoria)) return fail("Categoria de licencia invalida.");
    const existing = await prisma.license.findFirst({
      where: { citizenId: citizen.id, categoria, estado: { not: "CANCELADA" } },
    });
    if (existing) return fail("El ciudadano ya tiene una licencia de esa categoria.", 409);
    await prisma.license.create({
      data: { citizenId: citizen.id, categoria, emisor: guard.tag },
    });
    await audit(guard, "LICENCIA", `NUIP ${citizen.nuip}: categoria ${categoria}`);
    return NextResponse.json({ ok: true });
  }

  if (body.kind === "vehicle") {
    const placa = str(body.placa, 8).toUpperCase().replace(/\s/g, "");
    const marca = str(body.marca, 40);
    const modelo = str(body.modelo, 40);
    const color = str(body.color, 30);
    if (!/^[A-Z0-9-]{4,8}$/.test(placa)) return fail("Placa invalida (4 a 8 letras o numeros).");
    if (!marca || !modelo || !color) return fail("Completa marca, modelo y color.");
    try {
      await prisma.vehicle.create({
        data: { citizenId: citizen.id, placa, marca, modelo, color, emisor: guard.tag },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return fail("Esa placa ya esta registrada.", 409);
      }
      throw error;
    }
    await audit(guard, "VEHICULO", `NUIP ${citizen.nuip}: placa ${placa}`);
    return NextResponse.json({ ok: true });
  }

  return fail("Tipo de tramite invalido.");
}

export async function PATCH(request: Request) {
  const guard = await requirePanel(["movilidad"]);
  if (!guard.ok) return guard.response;

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud invalida.");
  const id = str(body.id, 40);
  const estado = str(body.estado, 20);

  if (body.kind === "license") {
    if (!LICENSE_STATES.includes(estado)) return fail("Estado invalido.");
    const result = await prisma.license.updateMany({ where: { id }, data: { estado } });
    if (!result.count) return fail("Licencia no encontrada.", 404);
    await audit(guard, "LICENCIA_ESTADO", `${id} -> ${estado}`);
    return NextResponse.json({ ok: true });
  }
  if (body.kind === "vehicle") {
    if (!VEHICLE_STATES.includes(estado)) return fail("Estado invalido.");
    const result = await prisma.vehicle.updateMany({ where: { id }, data: { estado } });
    if (!result.count) return fail("Vehiculo no encontrado.", 404);
    await audit(guard, "VEHICULO_ESTADO", `${id} -> ${estado}`);
    return NextResponse.json({ ok: true });
  }
  return fail("Tipo de tramite invalido.");
}
