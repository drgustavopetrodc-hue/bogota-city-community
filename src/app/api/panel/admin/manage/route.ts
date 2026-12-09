import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { botCharacterIdentity, getSharedGuildId } from "@/lib/shared-citizen";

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

async function getPersonSummary(nuip: string) {
  const citizen = await prisma.citizen.findUnique({
    where: { nuip },
    select: { id: true, nuip: true, nombres: true, apellidos: true, discordId: true },
  });
  if (!citizen) return null;
  const guild = getSharedGuildId();
  const character = botCharacterIdentity(citizen.discordId);
  const [
    records,
    cases,
    vehicles,
    licenses,
    licenseApplications,
    transactions,
    complaints,
    investigations,
    hearings,
    postulations,
    botFines,
    botArrests,
  ] = await Promise.all([
    prisma.registro.count({ where: { citizenId: citizen.id } }),
    prisma.courtCase.count({ where: { citizenId: citizen.id } }),
    prisma.vehicle.count({ where: { citizenId: citizen.id } }),
    prisma.license.count({ where: { citizenId: citizen.id } }),
    prisma.licenseApplication.count({ where: { citizenId: citizen.id } }),
    prisma.transaction.count({ where: { citizenId: citizen.id } }),
    prisma.judicialComplaint.count({ where: { citizenId: citizen.id } }),
    prisma.judicialInvestigation.count({ where: { complaint: { citizenId: citizen.id } } }),
    prisma.judicialHearing.count({ where: { courtCase: { citizenId: citizen.id } } }),
    prisma.postulation.count({ where: { applicantId: character.user } }),
    guild ? prisma.botFine.count({ where: { guild, user: character.user, pj: character.pj } }) : 0,
    guild ? prisma.botArrest.count({ where: { guild, user: character.user, pj: character.pj } }) : 0,
  ]);
  const counts = { records, cases, vehicles, licenses, licenseApplications, transactions, complaints, investigations, hearings, postulations, botFines, botArrests };
  return {
    citizen,
    counts,
    total: Object.values(counts).reduce((sum, count) => sum + count, 0),
  };
}

export async function GET(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  const params = new URL(request.url).searchParams;
  const resource = params.get("resource");
  if (resource === "person") {
    const nuip = (params.get("nuip") ?? "").replace(/[.\s-]/g, "");
    if (!/^\d{6,12}$/.test(nuip)) return fail("El NUIP no es válido.");
    const summary = await getPersonSummary(nuip);
    if (!summary) return fail("No existe un ciudadano con ese NUIP.", 404);
    return NextResponse.json(summary);
  }
  if (!isResource(resource)) return fail("Selecciona una categoría de registros válida.");
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  const digits = q.replace(/\D/g, "");
  const recordType = params.get("recordType");
  if (recordType && !["MULTA", "CAPTURA", "ANTECEDENTE", "COMPARENDO", "SANCION"].includes(recordType)) {
    return fail("Selecciona un tipo de registro válido.");
  }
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
          where: {
            ...(recordType ? { tipo: recordType } : {}),
            ...(q ? { OR: [{ descripcion: contains! }, { tipo: contains! }, { entidad: contains! }, { citizen: { nuip: { contains: digits || q } } }] } : {}),
          },
          include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        return rows.map((row) => ({ id: row.id, recordType: row.tipo, title: `${row.tipo} · ${row.descripcion}`, detail: `${row.entidad} · ${row.estado} · ${citizenLabel(row.citizen)}` }));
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
  const total = resource === "records"
    ? await prisma.registro.count({ where: recordType ? { tipo: recordType } : {} })
    : resource === "citizens"
      ? await prisma.citizen.count()
      : resource === "cases"
        ? await prisma.courtCase.count()
        : resource === "vehicles"
          ? await prisma.vehicle.count()
          : resource === "licenses"
            ? await prisma.license.count()
            : resource === "licenseApplications"
              ? await prisma.licenseApplication.count()
              : resource === "transactions"
                ? await prisma.transaction.count()
                : resource === "complaints"
                  ? await prisma.judicialComplaint.count()
                  : resource === "investigations"
                    ? await prisma.judicialInvestigation.count()
                    : resource === "hearings"
                      ? await prisma.judicialHearing.count()
                      : resource === "postulations"
                        ? await prisma.postulation.count()
                        : await prisma.botWarning.count({ where: { guild: getSharedGuildId() ?? "" } });
  const recordTypeCounts = resource === "records"
    ? Object.fromEntries((await prisma.registro.groupBy({
        by: ["tipo"],
        _count: { _all: true },
      })).map((entry) => [entry.tipo, entry._count._all]))
    : {};
  return NextResponse.json({ records, total, recordTypeCounts });
}

async function resetCitizen(nuip: string, confirmNuip: string, guild: string) {
  if (confirmNuip !== nuip) return false;
  const citizen = await prisma.citizen.findUnique({ where: { nuip } });
  if (!citizen) return false;
  const character = botCharacterIdentity(citizen.discordId);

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
    await tx.botFine.deleteMany({ where: { guild, user: character.user, pj: character.pj } });
    await tx.botArrest.deleteMany({ where: { guild, user: character.user, pj: character.pj } });
    await tx.botCedula.deleteMany({ where: { guild, user: citizen.discordId } });
    await tx.botEconomy.updateMany({
      where: { guild, user: citizen.discordId },
      data: { cash: 0, bank: 0, dirty: 0 },
    });
    await tx.citizen.delete({ where: { id: citizen.id } });
  });
  return true;
}

async function deletePersonRecords(nuip: string, confirmNuip: string, guild: string) {
  if (confirmNuip !== nuip) return null;
  const citizen = await prisma.citizen.findUnique({
    where: { nuip },
    select: { id: true, discordId: true, nombres: true, apellidos: true },
  });
  if (!citizen) return null;
  const character = botCharacterIdentity(citizen.discordId);
  const summary = await getPersonSummary(nuip);
  if (!summary) return null;

  await prisma.$transaction(async (tx) => {
    const complaints = await tx.judicialComplaint.findMany({
      where: { citizenId: citizen.id },
      select: { id: true },
    });
    const complaintIds = complaints.map((complaint) => complaint.id);
    if (complaintIds.length) {
      await tx.judicialInvestigation.deleteMany({ where: { complaintId: { in: complaintIds } } });
    }

    const cases = await tx.courtCase.findMany({
      where: { citizenId: citizen.id },
      select: { id: true },
    });
    const caseIds = cases.map((courtCase) => courtCase.id);
    if (caseIds.length) {
      await tx.judicialHearing.deleteMany({ where: { caseId: { in: caseIds } } });
    }

    await tx.judicialComplaint.deleteMany({ where: { citizenId: citizen.id } });
    await tx.courtCase.deleteMany({ where: { citizenId: citizen.id } });
    await tx.registro.deleteMany({ where: { citizenId: citizen.id } });
    await tx.vehicle.deleteMany({ where: { citizenId: citizen.id } });
    await tx.license.deleteMany({ where: { citizenId: citizen.id } });
    await tx.licenseApplication.deleteMany({ where: { citizenId: citizen.id } });
    await tx.transaction.deleteMany({ where: { citizenId: citizen.id } });
    await tx.postulation.deleteMany({ where: { applicantId: character.user } });
    await tx.botFine.deleteMany({ where: { guild, user: character.user, pj: character.pj } });
    await tx.botArrest.deleteMany({ where: { guild, user: character.user, pj: character.pj } });
    await tx.citizen.update({
      where: { id: citizen.id },
      data: { multas: 0 },
    });
  });
  return { citizen, total: summary.total };
}

async function deleteAllRecords(resource: Resource, recordType: string | null) {
  switch (resource) {
    case "records": {
      const where = recordType ? { tipo: recordType } : {};
      const records = await prisma.registro.findMany({
        where,
        select: { id: true, citizenId: true, monto: true, estado: true },
      });
      if (!records.length) return 0;
      const amounts = new Map<string, number>();
      for (const record of records) {
        if (record.estado === "ACTIVO" && record.monto > 0) {
          amounts.set(record.citizenId, (amounts.get(record.citizenId) ?? 0) + record.monto);
        }
      }
      const botFineIds = records.flatMap((record) => {
        const match = /^botfine:(\d+)$/.exec(record.id);
        return match ? [Number(match[1])] : [];
      });
      await prisma.$transaction(async (tx) => {
        await tx.registro.deleteMany({ where: recordType ? { tipo: recordType } : {} });
        if (botFineIds.length) await tx.botFine.deleteMany({ where: { id: { in: botFineIds } } });
        for (const [citizenId, amount] of Array.from(amounts.entries())) {
          const citizen = await tx.citizen.findUnique({ where: { id: citizenId }, select: { multas: true } });
          if (citizen) {
            await tx.citizen.update({
              where: { id: citizenId },
              data: { multas: Math.max(0, citizen.multas - amount) },
            });
          }
        }
      });
      return records.length;
    }
    case "cases": {
      const cases = await prisma.courtCase.findMany({ select: { id: true } });
      if (cases.length) {
        await prisma.$transaction(async (tx) => {
          await tx.judicialHearing.deleteMany({ where: { caseId: { in: cases.map((item) => item.id) } } });
          await tx.courtCase.deleteMany();
        });
      }
      return cases.length;
    }
    case "vehicles": return (await prisma.vehicle.deleteMany()).count;
    case "licenses": return (await prisma.license.deleteMany()).count;
    case "licenseApplications": return (await prisma.licenseApplication.deleteMany()).count;
    case "transactions": return (await prisma.transaction.deleteMany()).count;
    case "complaints": {
      const complaints = await prisma.judicialComplaint.findMany({ select: { id: true } });
      if (complaints.length) {
        await prisma.$transaction(async (tx) => {
          await tx.judicialInvestigation.deleteMany({
            where: { complaintId: { in: complaints.map((item) => item.id) } },
          });
          await tx.judicialComplaint.deleteMany();
        });
      }
      return complaints.length;
    }
    case "investigations": return (await prisma.judicialInvestigation.deleteMany()).count;
    case "hearings": return (await prisma.judicialHearing.deleteMany()).count;
    case "postulations": return (await prisma.postulation.deleteMany()).count;
    case "warnings": {
      const guild = getSharedGuildId();
      if (!guild) throw new Error("Configura GUILD_ID para eliminar advertencias del bot.");
      return (await prisma.botWarning.deleteMany({ where: { guild } })).count;
    }
    case "citizens": throw new Error("Las cédulas se eliminan mediante CK, una persona a la vez.");
  }
}

export async function DELETE(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const mode = str(body.mode, 20);
  if (mode === "person") {
    const nuip = str(body.nuip, 20).replace(/[.\s-]/g, "");
    const confirmNuip = str(body.confirmNuip, 20).replace(/[.\s-]/g, "");
    if (!/^\d{6,12}$/.test(nuip)) return fail("El NUIP no es válido.");
    if (confirmNuip !== nuip) return fail("Escribe nuevamente el NUIP para confirmar la limpieza de registros.");
    const guild = getSharedGuildId();
    if (!guild) return fail("Configura GUILD_ID para limpiar las multas del personaje.", 503);
    const result = await deletePersonRecords(nuip, confirmNuip, guild);
    if (!result) return fail("La persona ya no existe o no coincide con el NUIP.", 404);
    await audit(
      guard,
      "LIMPIAR_REGISTROS_PERSONA",
      `${result.citizen.nombres} ${result.citizen.apellidos} · NUIP ${nuip}: ${result.total} registros eliminados; se conservó la cédula y el saldo`,
    );
    return NextResponse.json({ ok: true, deleted: result.total });
  }

  const resource = typeof body.resource === "string" && RESOURCES.some((value) => value === body.resource)
    ? body.resource as Resource
    : null;
  const id = str(body.id, 80);
  const reason = str(body.reason, 300);
  if (!resource) return fail("Selecciona el tipo de registros.");
  if (mode === "all" || mode === "type") {
    if (resource === "citizens") return fail("Las cédulas se eliminan mediante CK, una persona a la vez.");
    const recordType = body.recordType === undefined ? null : str(body.recordType, 30);
    if (recordType && (resource !== "records" || !["MULTA", "CAPTURA", "ANTECEDENTE", "COMPARENDO", "SANCION"].includes(recordType))) {
      return fail("El tipo de registro solicitado no es válido.");
    }
    const deleted = await deleteAllRecords(resource, recordType);
    await audit(
      guard,
      mode === "type" ? "ELIMINAR_TIPO_REGISTRO" : "ELIMINAR_CATEGORIA",
      `${recordType ?? resource}: ${deleted} registros eliminados`,
    );
    return NextResponse.json({ ok: true, deleted });
  }
  if (!id) return fail("Selecciona el registro que deseas eliminar.");

  if (resource === "citizens") {
    if (body.requireReason === true && reason.length < 5) return fail("Explica el motivo del CK (mínimo 5 caracteres).");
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
    await audit(guard, "CK_CEDULA", `${citizen.nombres} ${citizen.apellidos} · NUIP ${nuip}${reason ? `: ${reason}` : ""}`);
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
