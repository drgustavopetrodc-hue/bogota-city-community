import { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { prisma } from "@/lib/prisma";

const CATEGORIAS = ["A1", "A2", "B1", "B2", "B3", "C1", "C2", "C3"];
const LICENSE_STATES = ["VIGENTE", "SUSPENDIDA", "CANCELADA"];
const VEHICLE_STATES = ["ACTIVO", "INMOVILIZADO", "BAJA"];

class ReviewError extends Error {}

export async function GET() {
  const guard = await requirePanel(["movilidad"]);
  if (!guard.ok) return guard.response;

  const applications = await prisma.licenseApplication.findMany({
    where: { status: "PENDIENTE" },
    include: {
      citizen: {
        select: {
          nuip: true,
          nombres: true,
          apellidos: true,
          robloxUsername: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ applications });
}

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

  if (body.kind === "application") {
    const id = str(body.id, 40);
    const status = str(body.status, 20);
    const rejectionReason = str(body.rejectionReason, 300);
    if (!["APROBADA", "RECHAZADA"].includes(status)) return fail("Decisión inválida.");
    if (status === "RECHAZADA" && rejectionReason.length < 3) {
      return fail("Escribe un motivo para rechazar la solicitud.");
    }

    try {
      const application = await prisma.$transaction(async (tx) => {
        const current = await tx.licenseApplication.findUnique({
          where: { id },
          include: { citizen: { select: { id: true, nuip: true } } },
        });
        if (!current) throw new ReviewError("Solicitud de licencia no encontrada.");

        const changed = await tx.licenseApplication.updateMany({
          where: { id, status: "PENDIENTE" },
          data: {
            status,
            rejectionReason: status === "RECHAZADA" ? rejectionReason : null,
            reviewedBy: guard.tag,
            reviewedAt: new Date(),
          },
        });
        if (changed.count !== 1) throw new ReviewError("Esta solicitud ya fue revisada.");

        if (status === "APROBADA") {
          const existing = await tx.license.findFirst({
            where: {
              citizenId: current.citizen.id,
              categoria: current.categoria,
              estado: { not: "CANCELADA" },
            },
          });
          if (existing) throw new ReviewError("El ciudadano ya tiene una licencia de esta categoría.");
          await tx.license.create({
            data: {
              citizenId: current.citizen.id,
              categoria: current.categoria,
              emisor: guard.tag,
            },
          });
        }
        return current;
      });

      await audit(
        guard,
        `SOLICITUD_LICENCIA_${status}`,
        `NUIP ${application.citizen.nuip}: categoría ${application.categoria}${status === "RECHAZADA" ? ` — ${rejectionReason}` : ""}`,
      );
      return NextResponse.json({ ok: true });
    } catch (error) {
      if (error instanceof ReviewError) return fail(error.message, 409);
      console.error("No se pudo revisar la solicitud de licencia:", error);
      return fail("No se pudo revisar la solicitud.", 500);
    }
  }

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
