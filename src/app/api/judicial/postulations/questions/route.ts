import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str, type PanelId } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import type { JudicialBranch, PostulationOption } from "@/lib/judicial-postulations";

export const dynamic = "force-dynamic";
const BRANCH_ACCESS: Record<JudicialBranch, PanelId> = {
  FISCALIA: "fiscaliaMando",
  JUDICATURA: "judicaturaMando",
};

function readBranch(value: unknown): JudicialBranch | null {
  return value === "FISCALIA" || value === "JUDICATURA" ? value : null;
}

function readOptions(value: unknown): PostulationOption[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > 8) return null;
  const options: PostulationOption[] = [];
  for (const item of value) {
    if (!isObject(item)) return null;
    const label = str(item.label, 120);
    const points = item.points;
    if (label.length < 1 || typeof points !== "number" || !Number.isInteger(points) || points < 0 || points > 100) return null;
    options.push({ label, points });
  }
  if (new Set(options.map((option) => option.label.toLocaleLowerCase())).size !== options.length) return null;
  if (!options.some((option) => option.points > 0)) return null;
  return options;
}

async function ensureClosed(branch: JudicialBranch) {
  const settings = await prisma.postulationSettings.findUnique({ where: { branch }, select: { open: true } });
  return !settings?.open;
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Completa los datos de la pregunta.");
  const branch = readBranch(body.branch);
  if (!branch) return fail("Selecciona una institución válida.");
  const guard = await requirePanel([BRANCH_ACCESS[branch]]);
  if (!guard.ok) return guard.response;
  if (!await ensureClosed(branch)) return fail("Cierra la convocatoria antes de modificar sus preguntas.", 409);

  const prompt = str(body.prompt, 300);
  const type = str(body.type, 20);
  const id = str(body.id, 40);
  const order = typeof body.order === "number" && Number.isInteger(body.order) ? Math.max(0, Math.min(1000, body.order)) : 0;
  if (prompt.length < 5) return fail("La pregunta debe tener al menos 5 caracteres.");
  if (type !== "ABIERTA" && type !== "CERRADA") return fail("Selecciona el tipo de pregunta.");

  let options: PostulationOption[] = [];
  let rubric: string | null = null;
  let maxPoints = typeof body.maxPoints === "number" ? Math.round(body.maxPoints) : 1;
  if (type === "CERRADA") {
    const validOptions = readOptions(body.options);
    if (!validOptions) return fail("Agrega entre 2 y 8 opciones únicas, con puntaje de 0 a 100 y al menos una opción con puntos.");
    options = validOptions;
    maxPoints = Math.max(...options.map((option) => option.points));
  } else {
    rubric = str(body.rubric, 1500);
    if (rubric.length < 10 || !Number.isInteger(maxPoints) || maxPoints < 1 || maxPoints > 100) {
      return fail("Escribe una pauta de al menos 10 caracteres y asigna un máximo de 1 a 100 puntos.");
    }
  }

  const data = {
    branch,
    prompt,
    type,
    options: JSON.stringify(options),
    rubric,
    maxPoints,
    order,
    active: body.active !== false,
  };
  if (id) {
    const result = await prisma.postulationQuestion.updateMany({ where: { id, branch }, data });
    if (!result.count) return fail("Pregunta no encontrada.", 404);
    const question = await prisma.postulationQuestion.findUnique({ where: { id } });
    await audit(guard, "POSTULACION_PREGUNTA_EDITADA", `${branch}: ${id}`);
    return NextResponse.json({ question });
  }
  const question = await prisma.postulationQuestion.create({ data });
  await audit(guard, "POSTULACION_PREGUNTA_CREADA", `${branch}: ${question.id}`);
  return NextResponse.json({ question }, { status: 201 });
}

export async function DELETE(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const branch = readBranch(body.branch);
  const id = str(body.id, 40);
  if (!branch || !id) return fail("Selecciona la pregunta que deseas eliminar.");
  const guard = await requirePanel([BRANCH_ACCESS[branch]]);
  if (!guard.ok) return guard.response;
  if (!await ensureClosed(branch)) return fail("Cierra la convocatoria antes de modificar sus preguntas.", 409);
  const result = await prisma.postulationQuestion.deleteMany({ where: { id, branch } });
  if (!result.count) return fail("Pregunta no encontrada.", 404);
  await audit(guard, "POSTULACION_PREGUNTA_ELIMINADA", `${branch}: ${id}`);
  return NextResponse.json({ ok: true });
}
