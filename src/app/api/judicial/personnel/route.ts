import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str, type PanelId } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
type Branch = "FISCALIA" | "JUDICATURA";
const BRANCH_ACCESS: Record<Branch, PanelId> = {
  FISCALIA: "fiscaliaMando",
  JUDICATURA: "judicaturaMando",
};
const ACTIONS = ["VINCULACION", "ASCENSO", "DESCENSO", "DESTITUCION"];

function readBranch(value: unknown): Branch | null {
  return value === "FISCALIA" || value === "JUDICATURA" ? value : null;
}

export async function GET(request: Request) {
  const branch = readBranch(new URL(request.url).searchParams.get("branch"));
  if (!branch) return fail("Selecciona una institución válida.");
  const guard = await requirePanel([BRANCH_ACCESS[branch]]);
  if (!guard.ok) return guard.response;
  const personnel = await prisma.institutionPersonnel.findMany({
    where: { branch },
    include: { actions: { orderBy: { createdAt: "desc" }, take: 10 } },
    orderBy: [{ status: "asc" }, { displayName: "asc" }],
  });
  return NextResponse.json({ personnel });
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Completa los datos de la acción de personal.");
  const branch = readBranch(body.branch);
  if (!branch) return fail("Selecciona una institución válida.");
  const guard = await requirePanel([BRANCH_ACCESS[branch]]);
  if (!guard.ok) return guard.response;

  const discordId = str(body.discordId, 20);
  const displayName = str(body.displayName, 100);
  const action = str(body.action, 20);
  const reason = str(body.reason, 500);
  const newRank = str(body.newRank, 80);
  if (!/^\d{17,20}$/.test(discordId)) return fail("El ID de Discord no es válido.");
  if (displayName.length < 2 || reason.length < 5 || !ACTIONS.includes(action)) {
    return fail("Completa nombre, motivo y tipo de acción válidos.");
  }
  if (action !== "DESTITUCION" && newRank.length < 2) {
    return fail("Escribe el nuevo cargo o rango.");
  }

  const previous = await prisma.institutionPersonnel.findUnique({
    where: { branch_discordId: { branch, discordId } },
  });
  if (action === "VINCULACION" && previous?.status === "ACTIVO") {
    return fail("El funcionario ya está registrado como personal activo.", 409);
  }
  if (action !== "VINCULACION" && previous?.status !== "ACTIVO") {
    return fail("Primero registra o vincula al funcionario al personal activo.", 404);
  }
  const previousRank = previous?.rank ?? "SIN CARGO";
  const rank = action === "DESTITUCION" ? previousRank : newRank;
  const personnel = await prisma.$transaction(async (tx) => {
    const person = await tx.institutionPersonnel.upsert({
      where: { branch_discordId: { branch, discordId } },
      create: {
        branch,
        discordId,
        displayName,
        rank,
        status: "ACTIVO",
      },
      update: {
        displayName,
        rank,
        status: "ACTIVO",
      },
    });
    await tx.personnelAction.create({
      data: {
        personnelId: person.id,
        action,
        previousRank,
        newRank: action === "DESTITUCION" ? "DESTITUIDO" : newRank,
        reason,
        actor: guard.tag,
        actorId: guard.discordId,
      },
    });
    if (action === "DESTITUCION") {
      await tx.institutionPersonnel.update({
        where: { id: person.id },
        data: { status: "DESTITUIDO" },
      });
    }
    return person;
  });
  await audit(guard, `PERSONAL_${action}`, `${branch}: ${displayName} (${discordId}), ${previousRank} -> ${rank}`);
  return NextResponse.json({ personnel });
}
