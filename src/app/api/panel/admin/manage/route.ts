import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId } from "@/lib/shared-citizen";

export const dynamic = "force-dynamic";
const RESOURCES = [
  "citizens",
  "records",
  "cases",
  "vehicles",
  "licenses",
  "licenseApplications",
  "transactions",
  "complaints",
  "investigations",
  "hearings",
  "postulations",
  "warnings",
] as const;
type Resource = typeof RESOURCES[number];

function isResource(value: string | null): value is Resource {
  return RESOURCES.some((resource) => resource === value);
}

function citizenLabel(citizen: { nuip: string; nombres: string; apellidos: string } | null) {
  return citizen ? `${citizen.nombres} ${citizen.apellidos} · C.C. ${citizen.nuip}` : "Sin ciudadano asociado";
}

export async function GET(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  const params = new URL(request.url).searchParams;
  const resource = params.get("resource");
  if (!isResource(resource)) return fail("Selecciona una categoría de registros válida.");
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  const digits = q.replace(/\D/g, "");
  const contains = q ? { contains: q } : undefined;
  const records = await (async () => {
    switch (resource) {
      case "citizens": {
        const rows = await prisma.citizen.findMany({
          where: q ? { OR: [
            ...(digits ? [{ nuip: { contains: digits } }] : []),
            { nombres: contains! },
            { apellidos: contains! },
            { robloxUsername: contains! },
          ] } : {},
          select: { id: true, nuip: true, nombres: true, apellidos: true, robloxUsername: true },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, nuip: row.nuip, title: `${row.nombres} ${row.apellidos}`, detail: `C.C. ${row.nuip} · @${row.robloxUsername}` }));
      }
      case "records": {
        const rows = await prisma.registro.findMany({
          where: q ? { OR: [{ descripcion: contains! }, { tipo: contains! }, { entidad: contains! }, { citizen: { nuip: { contains: digits || q } } }] } : {},
          include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `${row.tipo} · ${row.descripcion}`, detail: `${row.entidad} · ${row.estado} · ${citizenLabel(row.citizen)}` }));
      }
      case "cases": {
        const rows = await prisma.courtCase.findMany({
          where: q ? { OR: [{ radicado: contains! }, { titulo: contains! }, { citizen: { nuip: { contains: digits || q } } }] } : {},
          include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `${row.radicado} · ${row.titulo}`, detail: `${row.estado} · ${citizenLabel(row.citizen)}` }));
      }
      case "vehicles": {
        const rows = await prisma.vehicle.findMany({
          where: q ? { OR: [{ placa: contains! }, { marca: contains! }, { modelo: contains! }, { citizen: { nuip: { contains: digits || q } } }] } : {},
          include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `${row.placa} · ${row.marca} ${row.modelo}`, detail: `${row.estado} · ${citizenLabel(row.citizen)}` }));
      }
      case "licenses": {
        const rows = await prisma.license.findMany({
          where: q ? { OR: [{ categoria: contains! }, { estado: contains! }, { citizen: { nuip: { contains: digits || q } } }] } : {},
          include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `Licencia ${row.categoria} · ${row.estado}`, detail: citizenLabel(row.citizen) }));
      }
      case "licenseApplications": {
        const rows = await prisma.licenseApplication.findMany({
          where: q ? { OR: [{ categoria: contains! }, { status: contains! }, { citizen: { nuip: { contains: digits || q } } }] } : {},
          include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `Solicitud de licencia ${row.categoria} · ${row.status}`, detail: `${row.score}/10 · ${citizenLabel(row.citizen)}` }));
      }
      case "transactions": {
        const rows = await prisma.transaction.findMany({
          where: q ? { OR: [{ tipo: contains! }, { detalle: contains! }, { citizen: { nuip: { contains: digits || q } } }] } : {},
          include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `${row.tipo} · $${row.monto} · ${row.detalle}`, detail: citizenLabel(row.citizen) }));
      }
      case "complaints": {
        const rows = await prisma.judicialComplaint.findMany({
          where: q ? { OR: [{ title: contains! }, { subjectName: contains! }, { reporterName: contains! }, { category: contains! }] } : {},
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `${row.title} · ${row.subjectName}`, detail: `${row.category} · ${row.status} · Reportante: ${row.reporterName}` }));
      }
      case "investigations": {
        const rows = await prisma.judicialInvestigation.findMany({
          where: q ? { OR: [{ title: contains! }, { description: contains! }, { status: contains! }] } : {},
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: row.title, detail: `${row.status} · ${row.description.slice(0, 180)}` }));
      }
      case "hearings": {
        const rows = await prisma.judicialHearing.findMany({
          where: q ? { OR: [{ title: contains! }, { location: contains! }, { status: contains! }] } : {},
          orderBy: { scheduledAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `${row.title} · ${row.location}`, detail: `${row.status} · ${row.scheduledAt.toISOString()}` }));
      }
      case "postulations": {
        const rows = await prisma.postulation.findMany({
          where: q ? { OR: [{ applicantName: contains! }, { applicantId: contains! }, { branch: contains! }, { status: contains! }] } : {},
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, title: `${row.applicantName} · ${row.branch}`, detail: `${row.status} · ${row.score}/${row.maxScore} · ${row.applicantId}` }));
      }
      case "warnings": {
        const guild = getSharedGuildId();
        if (!guild) throw new Error("Configura GUILD_ID para consultar las advertencias del bot.");
        const rows = await prisma.botWarning.findMany({
          where: q ? { guild, OR: [{ user: { contains: digits || q } }, { reason: contains! }, { mod: { contains: digits || q } }] } : { guild },
          orderBy: { date: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: String(row.id), title: `Advertencia #${row.id} · Usuario ${row.user}`, detail: `${row.reason} · Moderador ${row.mod}` }));
      }
    }
  })().catch((error: unknown) => {
    console.error(`No se pudieron cargar los registros de ${resource}:`, error);
    throw error;
  });
  return NextResponse.json({ records });
}

async function resetCitizen(nuip: string, confirmNuip: string, guild: string) {
  if (confirmNuip !== nuip) return false;
  const citizen = await prisma.citizen.findUnique({ where: { nuip } });
  if (!citizen) return false;

  await prisma.$transaction(async (tx) => {
    const complaints = await tx.judicialComplaint.findMany({
      where: { citizenId: citizen.id },
      select: { id: true },
    });
    const complaintIds = complaints.map((complaint) => complaint.id);
    if (complaintIds.length) {
      await tx.judicialInvestigation.deleteMany({ where: { complaintId: { in: complaintIds } } });
    }
    await tx.judicialComplaint.deleteMany({ where: { citizenId: citizen.id } });
    const cases = await tx.courtCase.findMany({
      where: { citizenId: citizen.id },
      select: { id: true },
    });
    const caseIds = cases.map((courtCase) => courtCase.id);
    if (caseIds.length) {
      await tx.judicialHearing.deleteMany({ where: { caseId: { in: caseIds } } });
    }
    await tx.courtCase.deleteMany({ where: { citizenId: citizen.id } });
    await tx.botFine.deleteMany({ where: { guild, user: citizen.discordId, pj: 1 } });
    await tx.botArrest.deleteMany({ where: { guild, user: citizen.discordId, pj: 1 } });
    await tx.botCedula.deleteMany({ where: { guild, user: citizen.discordId } });
    await tx.botEconomy.updateMany({
      where: { guild, user: citizen.discordId },
      data: { cash: 0, bank: 0, dirty: 0 },
    });
    await tx.citizen.delete({ where: { id: citizen.id } });
  });
  return true;
}

export async function DELETE(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const resource = typeof body.resource === "string" && RESOURCES.some((value) => value === body.resource)
    ? body.resource as Resource
    : null;
  const id = str(body.id, 80);
  const reason = str(body.reason, 300);
  if (!resource || !id) return fail("Selecciona el registro que deseas eliminar.");
  if (reason.length < 5) return fail("Explica el motivo de la eliminación (mínimo 5 caracteres).");

  if (resource === "citizens") {
    const nuip = str(body.nuip, 20).replace(/[.\s-]/g, "");
    const confirmNuip = str(body.confirmNuip, 20).replace(/[.\s-]/g, "");
    if (!/^\d{6,12}$/.test(nuip) || id === "") return fail("El NUIP no es válido.");
    if (confirmNuip !== nuip) return fail("Escribe nuevamente el NUIP para confirmar el CK.");
    const guild = getSharedGuildId();
    if (!guild) return fail("Configura GUILD_ID para completar el reinicio del personaje.", 503);
    const citizen = await prisma.citizen.findUnique({
      where: { nuip },
      select: { id: true, discordId: true, nombres: true, apellidos: true },
    });
    if (!citizen || citizen.id !== id) return fail("La cédula seleccionada ya no coincide con el NUIP.", 404);
    await resetCitizen(nuip, confirmNuip, guild);
    await audit(guard, "CK_CEDULA", `${citizen.nombres} ${citizen.apellidos} · NUIP ${nuip}: ${reason}`);
    return NextResponse.json({ ok: true });
  }

  switch (resource) {
    case "records": {
      const record = await prisma.registro.findUnique({ where: { id } });
      if (!record) return fail("Registro no encontrado.", 404);
      await prisma.$transaction(async (tx) => {
        await tx.registro.delete({ where: { id } });
        const botFineId = /^botfine:(\d+)$/.exec(id);
        if (botFineId) await tx.botFine.deleteMany({ where: { id: Number(botFineId[1]) } });
        if (record.monto > 0 && record.estado === "ACTIVO") {
          const citizen = await tx.citizen.findUnique({ where: { id: record.citizenId } });
          if (citizen) {
            await tx.citizen.update({
              where: { id: citizen.id },
              data: { multas: Math.max(0, citizen.multas - record.monto) },
            });
          }
        }
      });
      break;
    }
    case "cases": {
      const record = await prisma.courtCase.findUnique({ where: { id }, select: { radicado: true, citizenId: true } });
      if (!record) return fail("Caso no encontrado.", 404);
      await prisma.$transaction(async (tx) => {
        await tx.judicialHearing.deleteMany({ where: { caseId: id } });
        await tx.courtCase.delete({ where: { id } });
      });
      break;
    }
    case "vehicles":
      if (!(await prisma.vehicle.deleteMany({ where: { id } })).count) return fail("Vehículo no encontrado.", 404);
      break;
    case "licenses":
      if (!(await prisma.license.deleteMany({ where: { id } })).count) return fail("Licencia no encontrada.", 404);
      break;
    case "licenseApplications":
      if (!(await prisma.licenseApplication.deleteMany({ where: { id } })).count) return fail("Solicitud no encontrada.", 404);
      break;
    case "transactions":
      if (!(await prisma.transaction.deleteMany({ where: { id } })).count) return fail("Transacción no encontrada.", 404);
      break;
    case "complaints": {
      const complaint = await prisma.judicialComplaint.findUnique({ where: { id }, select: { title: true } });
      if (!complaint) return fail("Denuncia no encontrada.", 404);
      await prisma.$transaction(async (tx) => {
        await tx.judicialInvestigation.deleteMany({ where: { complaintId: id } });
        await tx.judicialComplaint.delete({ where: { id } });
      });
      break;
    }
    case "investigations":
      if (!(await prisma.judicialInvestigation.deleteMany({ where: { id } })).count) return fail("Investigación no encontrada.", 404);
      break;
    case "hearings":
      if (!(await prisma.judicialHearing.deleteMany({ where: { id } })).count) return fail("Audiencia no encontrada.", 404);
      break;
    case "postulations":
      if (!(await prisma.postulation.deleteMany({ where: { id } })).count) return fail("Postulación no encontrada.", 404);
      break;
    case "warnings": {
      const guild = getSharedGuildId();
      const warningId = Number(id);
      if (!guild || !Number.isSafeInteger(warningId) || warningId < 1) return fail("La advertencia seleccionada no es válida.");
      if (!(await prisma.botWarning.deleteMany({ where: { id: warningId, guild } })).count) return fail("Advertencia no encontrada.", 404);
      break;
    }
  }
  await audit(guard, "ELIMINAR_REGISTRO", `${resource} ${id}: ${reason}`);
  return NextResponse.json({ ok: true });
}
