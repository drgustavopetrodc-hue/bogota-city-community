import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { audit, fail, getAccess, hasActiveSanction, isObject, requirePanel, str, type PanelId } from "@/lib/access";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  evaluateOpenAnswers,
  grantInstitutionRole,
  parseQuestionOptions,
  sendPostulationStatusToDiscord,
  type JudicialBranch,
  type OpenAnswer,
} from "@/lib/judicial-postulations";

export const dynamic = "force-dynamic";
const BRANCH_ACCESS: Record<JudicialBranch, PanelId> = {
  FISCALIA: "fiscaliaMando",
  JUDICATURA: "judicaturaMando",
};

function readBranch(value: unknown): JudicialBranch | null {
  return value === "FISCALIA" || value === "JUDICATURA" ? value : null;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const branch = readBranch(params.get("branch"));
  if (!branch) return fail("Selecciona una institución válida.");
  const manage = params.get("manage") === "1";
  const mineOnly = params.get("mine") === "1";
  let canManage = false;
  if (manage) {
    const guard = await requirePanel([BRANCH_ACCESS[branch]]);
    if (!guard.ok) return guard.response;
    canManage = true;
  }

  const settings = await prisma.postulationSettings.findUnique({ where: { branch } });
  const questions = await prisma.postulationQuestion.findMany({
    where: { branch, ...(canManage ? {} : { active: true }) },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  let applications: Array<Record<string, unknown>> = [];
  if (canManage) {
    const records = await prisma.postulation.findMany({
      where: { branch },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    applications = records.map((application) => ({
      ...application,
      answers: parseJson(application.answers),
      evaluation: parseJson(application.evaluation),
    }));
  } else if (discordId && !mineOnly) {
    const access = await getAccess(discordId);
    if (access[BRANCH_ACCESS[branch]]) {
      const records = await prisma.postulation.findMany({
        where: { branch },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      applications = records.map((application) => ({
        ...application,
        answers: parseJson(application.answers),
        evaluation: parseJson(application.evaluation),
      }));
    } else {
      const records = await prisma.postulation.findMany({
        where: { branch, applicantId: discordId },
        orderBy: { createdAt: "desc" },
        take: 10,
      });
      applications = records.map((application) => ({
        ...application,
        answers: parseJson(application.answers),
        evaluation: parseJson(application.evaluation),
      }));
    }
  } else if (discordId) {
    const records = await prisma.postulation.findMany({
      where: { branch, applicantId: discordId },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    applications = records.map((application) => ({
      ...application,
      answers: parseJson(application.answers),
      evaluation: parseJson(application.evaluation),
    }));
  }

  return NextResponse.json({
    open: settings?.open ?? false,
    questions: questions.map((question) => ({
      id: question.id,
      branch: question.branch,
      prompt: question.prompt,
      type: question.type,
      options: canManage
        ? parseQuestionOptions(question.options)
        : parseQuestionOptions(question.options).map((option) => option.label),
      ...(canManage ? { rubric: question.rubric, maxPoints: question.maxPoints, active: question.active, order: question.order } : { maxPoints: question.maxPoints }),
    })),
    applications,
  });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const applicantId = session?.user?.discordId;
  if (!applicantId) return fail("Inicia sesión con Discord para postularte.", 401);
  if (await hasActiveSanction(applicantId)) return fail("Tu acceso al portal está suspendido.", 403);
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Completa el formulario de postulación.");
  const branch = readBranch(body.branch);
  if (!branch || !isObject(body.answers)) return fail("Envía respuestas válidas para una institución.");

  const settings = await prisma.postulationSettings.findUnique({ where: { branch } });
  if (!settings?.open) return fail("Las postulaciones de esta institución están cerradas.", 409);
  const questions = await prisma.postulationQuestion.findMany({
    where: { branch, active: true },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });
  if (!questions.length) return fail("La convocatoria todavía no tiene preguntas configuradas.", 409);
  if (questions.length > 20 || Object.keys(body.answers).length !== questions.length) {
    return fail("El formulario cambió o las respuestas están incompletas. Recárgalo e inténtalo de nuevo.", 409);
  }

  const openAnswers: OpenAnswer[] = [];
  const snapshots: Array<{
    questionId: string;
    prompt: string;
    type: string;
    answer: string;
    score: number;
    maxPoints: number;
    correct?: boolean;
    feedback?: string;
  }> = [];
  for (const question of questions) {
    const rawAnswer = body.answers[question.id];
    if (typeof rawAnswer !== "string") return fail("Responde todas las preguntas.");
    const answer = rawAnswer.trim().slice(0, 2000);
    if (answer.length < 1) return fail("Responde todas las preguntas.");
    if (question.type === "CERRADA") {
      const options = parseQuestionOptions(question.options);
      const selected = options.find((option) => option.label === answer);
      if (!selected) return fail("Una respuesta cerrada no coincide con sus opciones.");
      snapshots.push({
        questionId: question.id,
        prompt: question.prompt,
        type: question.type,
        answer,
        score: selected.points,
        maxPoints: Math.max(...options.map((option) => option.points)),
        correct: selected.points > 0,
      });
    } else {
      if (answer.length < 5 || !question.rubric) return fail("Una respuesta abierta no cumple los requisitos.");
      openAnswers.push({
        questionId: question.id,
        prompt: question.prompt,
        rubric: question.rubric,
        answer,
        maxPoints: question.maxPoints,
      });
    }
  }

  let evaluations;
  try {
    evaluations = await evaluateOpenAnswers(openAnswers);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "No se pudo evaluar la postulación con IA.", 503);
  }
  for (const question of openAnswers) {
    const evaluation = evaluations.find((item) => item.questionId === question.questionId);
    if (!evaluation) return fail("La evaluación IA no incluyó todas las respuestas.", 503);
    snapshots.push({
      questionId: question.questionId,
      prompt: question.prompt,
      type: "ABIERTA",
      answer: question.answer,
      score: evaluation.score,
      maxPoints: question.maxPoints,
      correct: evaluation.correct,
      feedback: evaluation.feedback,
    });
  }
  snapshots.sort((left, right) => questions.findIndex((question) => question.id === left.questionId) - questions.findIndex((question) => question.id === right.questionId));
  const score = snapshots.reduce((total, answer) => total + answer.score, 0);
  const maxScore = snapshots.reduce((total, answer) => total + answer.maxPoints, 0);
  const openTextAnswers = snapshots.filter((answer) => answer.type === "ABIERTA").map((answer) => answer.answer);
  const applicantName = session.user?.discordTag ?? session.user?.name ?? applicantId;

  let application;
  try {
    application = await prisma.$transaction(async (tx) => {
      const pending = await tx.postulation.findFirst({
        where: { branch, applicantId, status: "PENDIENTE" },
      });
      if (pending) throw new Error("Ya tienes una postulación pendiente para esta institución.");
      return tx.postulation.create({
        data: {
          branch,
          applicantId,
          applicantName,
          experience: openTextAnswers[0] ?? "Formulario de postulación",
          motivation: openTextAnswers[1] ?? "Respuestas registradas en el formulario",
          answers: JSON.stringify(snapshots),
          evaluation: JSON.stringify(evaluations),
          score,
          maxScore,
        },
        select: { id: true, branch: true, status: true, createdAt: true },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Ya tienes")) return fail(error.message, 409);
    throw error;
  }

  return NextResponse.json({ application, score, maxScore });
}

export async function PATCH(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const branch = readBranch(body.branch);
  if (!branch) return fail("Selecciona una institución válida.");
  const guard = await requirePanel([BRANCH_ACCESS[branch]]);
  if (!guard.ok) return guard.response;

  if (typeof body.open === "boolean") {
    const previousSettings = await prisma.postulationSettings.findUnique({ where: { branch } });
    if ((previousSettings?.open ?? false) === body.open) {
      return NextResponse.json({ ok: true, open: body.open });
    }
    if (body.open && await prisma.postulationQuestion.count({ where: { branch, active: true } }) === 0) {
      return fail("Configura al menos una pregunta activa antes de abrir la convocatoria.");
    }
    await prisma.postulationSettings.upsert({
      where: { branch },
      create: { branch, open: body.open, updatedBy: guard.tag },
      update: { open: body.open, updatedBy: guard.tag },
    });
    try {
      await sendPostulationStatusToDiscord({ branch, open: body.open });
    } catch (error) {
      try {
        if (previousSettings) {
          await prisma.postulationSettings.update({
            where: { branch },
            data: { open: previousSettings.open, updatedBy: previousSettings.updatedBy },
          });
        } else {
          await prisma.postulationSettings.deleteMany({ where: { branch } });
        }
      } catch (rollbackError) {
        console.error(`No se pudo revertir el estado de convocatoria para ${branch}:`, rollbackError);
      }
      return fail(error instanceof Error ? error.message : "No se pudo publicar el aviso de convocatoria.", 503);
    }
    await audit(guard, "POSTULACIONES_ESTADO", `${branch}: ${body.open ? "ABIERTAS" : "CERRADAS"}`);
    return NextResponse.json({ ok: true, open: body.open });
  }

  const id = str(body.id, 40);
  const status = str(body.status, 20);
  const decisionNote = str(body.decisionNote, 500);
  if (!["ACEPTADA", "RECHAZADA"].includes(status)) return fail("Decisión de postulación inválida.");
  if (status === "RECHAZADA" && decisionNote.length < 3) return fail("Escribe el motivo del rechazo.");
  const reviewedAt = new Date();
  const result = await prisma.postulation.updateMany({
    where: { id, branch, status: "PENDIENTE" },
    data: {
      status,
      decisionNote: decisionNote || null,
      reviewedBy: guard.tag,
      reviewedAt,
    },
  });
  if (!result.count) return fail("Postulación no encontrada o ya revisada.", 404);
  if (status === "ACEPTADA") {
    const application = await prisma.postulation.findUnique({ where: { id }, select: { applicantId: true } });
    if (!application) return fail("No se encontró la postulación aprobada.", 404);
    try {
      await grantInstitutionRole(branch, application.applicantId);
    } catch (error) {
      const rollback = await prisma.postulation.updateMany({
        where: { id, branch, status: "ACEPTADA", reviewedAt },
        data: { status: "PENDIENTE", decisionNote: null, reviewedBy: null, reviewedAt: null },
      });
      if (!rollback.count) console.error(`No se pudo revertir la aprobación ${id} tras fallar la asignación del rol.`);
      return fail(error instanceof Error ? error.message : "No se pudo asignar el rol institucional.", 503);
    }
  }
  await audit(guard, `POSTULACION_${status}`, `${branch}: ${id}`);
  return NextResponse.json({ ok: true });
}
