import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId } from "@/lib/shared-citizen";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;

  const [citizens, activeRecords, openCases, vehicles, logs] = await Promise.all([
    prisma.citizen.count(),
    prisma.registro.count({ where: { estado: "ACTIVO" } }),
    prisma.courtCase.count({ where: { estado: "ABIERTO" } }),
    prisma.vehicle.count(),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 }),
  ]);
  return NextResponse.json({ stats: { citizens, activeRecords, openCases, vehicles }, logs });
}

/** Ajusta efectivo, banco y multas de un ciudadano. */
export async function POST(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud invalida.");

  const values = [body.efectivo, body.banco, body.multas].map(Number);
  if (values.some((v) => !Number.isInteger(v) || v < 0 || v > 2_000_000_000)) {
    return fail("Los valores deben ser enteros entre 0 y 2.000.000.000.");
  }
  const nuip = str(body.nuip, 20);
  const before = await prisma.citizen.findUnique({ where: { nuip } });
  if (!before) return fail("No existe un ciudadano con ese NUIP.", 404);

  const guild = getSharedGuildId();
  if (!guild) return fail("Configura GUILD_ID para sincronizar los saldos con el bot.", 503);

  await prisma.$transaction(async (tx) => {
    await tx.citizen.update({
      where: { id: before.id },
      data: { efectivo: values[0], banco: values[1], multas: values[2] },
    });
    await tx.$executeRaw`
      INSERT INTO eco (guild, user, cash, bank)
      VALUES (${guild}, ${before.discordId}, ${values[0]}, ${values[1]})
      ON CONFLICT(guild, user) DO UPDATE
      SET cash = excluded.cash, bank = excluded.bank
    `;
  });
  await audit(
    guard,
    "AJUSTE_SALDOS",
    `NUIP ${nuip}: efectivo ${before.efectivo}->${values[0]}, banco ${before.banco}->${values[1]}, multas ${before.multas}->${values[2]}`,
  );
  return NextResponse.json({ ok: true });
}
