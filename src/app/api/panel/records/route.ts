import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str, type PanelId } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { botCharacterIdentity, botFineRecordId, getSharedGuildId } from "@/lib/shared-citizen";

const TIPOS: Record<string, { panel: PanelId; entidad: string; fine: boolean }> = {
  MULTA: { panel: "ponal", entidad: "PONAL", fine: true },
  CAPTURA: { panel: "ponal", entidad: "PONAL", fine: false },
  ANTECEDENTE: { panel: "ponal", entidad: "PONAL", fine: false },
  COMPARENDO: { panel: "movilidad", entidad: "MOVILIDAD", fine: true },
  SANCION: { panel: "corte", entidad: "CORTE", fine: true },
};
const PANEL_BY_ENTIDAD: Record<string, PanelId> = {
  PONAL: "ponal",
  MOVILIDAD: "movilidad",
  CORTE: "corte",
};

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud invalida.");

  const tipo = str(body.tipo, 20);
  const config = TIPOS[tipo];
  if (!config) return fail("Tipo de registro invalido.");

  const guard = await requirePanel([config.panel]);
  if (!guard.ok) return guard.response;

  const nuip = str(body.nuip, 20);
  const descripcion = str(body.descripcion, 300);
  const monto = config.fine ? Number(body.monto) : 0;
  if (descripcion.length < 3) return fail("Escribe una descripcion (minimo 3 caracteres).");
  if (config.fine && (!Number.isInteger(monto) || monto < 0 || monto > 100_000_000)) {
    return fail("El monto debe ser un numero entero entre 0 y 100.000.000.");
  }

  const citizen = await prisma.citizen.findUnique({ where: { nuip } });
  if (!citizen) return fail("No existe un ciudadano con ese NUIP.", 404);

  const guild = config.fine && monto > 0 ? getSharedGuildId() : null;
  if (config.fine && monto > 0 && !guild) {
    return fail("Falta configurar DISCORD_GUILD_ID o GUILD_ID para sincronizar las multas.", 503);
  }

  await prisma.$transaction(async (tx) => {
    let recordId: string | undefined;
    if (guild) {
      const character = botCharacterIdentity(citizen.discordId);
      const date = Date.now();
      const fine = await tx.botFine.create({
        data: {
          guild,
          user: character.user,
          mod: guard.discordId,
          amount: monto,
          reason: tipo === "MULTA" ? descripcion : `[${tipo}] ${descripcion}`,
          paid: 0,
          date: 0,
          pj: character.pj,
        },
      });
      recordId = botFineRecordId(fine.id);
      await tx.$executeRaw`UPDATE fines SET date = ${BigInt(date)} WHERE id = ${fine.id}`;
    }

    await tx.registro.create({
      data: {
        id: recordId,
        citizenId: citizen.id,
        entidad: config.entidad,
        tipo,
        descripcion,
        monto,
        emisor: guard.tag,
      },
    });
    if (config.fine && monto > 0) {
      await tx.citizen.update({
        where: { id: citizen.id },
        data: { multas: { increment: monto } },
      });
    }
  });
  await audit(guard, `${tipo}`, `NUIP ${nuip}: ${descripcion}${monto ? ` ($${monto})` : ""}`);
  return NextResponse.json({ ok: true });
}

/** Anula un registro. Si era una multa activa, descuenta su monto de las multas del ciudadano. */
export async function PATCH(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud invalida.");

  const record = await prisma.registro.findUnique({ where: { id: str(body.id, 40) } });
  if (!record) return fail("Registro no encontrado.", 404);

  // Puede anular quien emitió desde su panel, la Corte Suprema o un administrador
  const guard = await requirePanel([PANEL_BY_ENTIDAD[record.entidad] ?? "admin", "corte"]);
  if (!guard.ok) return guard.response;
  if (record.estado !== "ACTIVO") return fail("El registro no está activo y no se puede anular.", 409);

  await prisma.$transaction(async (tx) => {
    await tx.registro.update({ where: { id: record.id }, data: { estado: "ANULADO" } });
    const botFineId = /^botfine:(\d+)$/.exec(record.id);
    if (botFineId) {
      await tx.botFine.deleteMany({ where: { id: Number(botFineId[1]) } });
    }
    if (record.monto > 0) {
      const citizen = await tx.citizen.findUnique({ where: { id: record.citizenId } });
      if (citizen) {
        await tx.citizen.update({
          where: { id: citizen.id },
          data: { multas: Math.max(0, citizen.multas - record.monto) },
        });
      }
    }
  });
  await audit(guard, "ANULAR", `${record.tipo} ${record.id} (${record.entidad}) $${record.monto}`);
  return NextResponse.json({ ok: true });
}
