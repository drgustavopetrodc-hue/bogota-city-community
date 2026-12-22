import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { getDiscordRoleIds, hasActiveSanction } from "@/lib/access";
import { getEligibleSalaries, SALARY_COOLDOWN_MS } from "@/lib/salaries";
import { botCharacterIdentity, getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const MAX_ECONOMY_BALANCE = 2_147_483_647;

class SalaryError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

async function getSalaryStatus(discordId: string) {
  const guild = getSharedGuildId();
  if (!guild) return { error: "La economía compartida no está configurada.", status: 503 as const };
  const roles = await getDiscordRoleIds(discordId);
  const salaries = getEligibleSalaries(roles);
  const accountId = botCharacterIdentity(discordId).user;
  const payout = await prisma.salaryPayout.findUnique({
    where: { discordId: accountId },
    select: { lastClaimAt: true },
  });
  const lastClaimAt = payout?.lastClaimAt ?? null;
  const eligibleAt = lastClaimAt ? new Date(lastClaimAt.getTime() + SALARY_COOLDOWN_MS) : null;
  const remainingMs = eligibleAt ? Math.max(0, eligibleAt.getTime() - Date.now()) : 0;
  return {
    salaries: salaries.map(({ id, label, amount }) => ({ id, label, amount })),
    total: salaries.reduce((sum, salary) => sum + salary.amount, 0),
    lastClaimAt,
    eligibleAt,
    remainingMs,
  };
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord." }, 401);
  if (await hasActiveSanction(discordId)) return json({ error: "Tu acceso está suspendido." }, 403);

  try {
    const guild = getSharedGuildId();
    if (!guild) return json({ error: "La economía compartida no está configurada." }, 503);
    const citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guild, discordId));
    if (!citizen) return json({ error: "Registra una cédula para reclamar tu sueldo." }, 409);
    const status = await getSalaryStatus(discordId);
    if ("error" in status) return json({ error: status.error }, status.status);
    return json(status);
  } catch (error) {
    console.error("No se pudo consultar la disponibilidad del sueldo:", error);
    return json({ error: "No se pudo consultar tu sueldo." }, 500);
  }
}

export async function POST() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord." }, 401);
  if (await hasActiveSanction(discordId)) return json({ error: "Tu acceso está suspendido." }, 403);

  const guild = getSharedGuildId();
  if (!guild) return json({ error: "La economía compartida no está configurada." }, 503);
  try {
    const roleIds = await getDiscordRoleIds(discordId);
    const salaries = getEligibleSalaries(roleIds);
    const total = salaries.reduce((sum, salary) => sum + salary.amount, 0);
    const accountId = botCharacterIdentity(discordId).user;
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const citizen = await syncSharedCitizen(tx, guild, discordId);
      if (!citizen) throw new SalaryError("Registra una cédula para reclamar tu sueldo.", 409);

      const account = await tx.$queryRaw<Array<{ bank: number }>>(
        Prisma.sql`SELECT bank FROM eco WHERE guild = ${guild} AND user = ${citizen.discordId} LIMIT 1`,
      );
      if (!account[0]) throw new SalaryError("No se encontró la cuenta bancaria compartida.", 409);

      const payout = await tx.salaryPayout.upsert({
        where: { discordId: accountId },
        create: { discordId: accountId },
        update: {},
        select: { lastClaimAt: true },
      });
      if (payout.lastClaimAt && now.getTime() - payout.lastClaimAt.getTime() < SALARY_COOLDOWN_MS) {
        const eligibleAt = new Date(payout.lastClaimAt.getTime() + SALARY_COOLDOWN_MS);
        throw new SalaryError(`Tu próximo sueldo estará disponible el ${eligibleAt.toLocaleString("es-CO")}.`, 409);
      }

      const claimed = await tx.salaryPayout.updateMany({
        where: { discordId: accountId, lastClaimAt: payout.lastClaimAt },
        data: { lastClaimAt: now },
      });
      if (claimed.count !== 1) throw new SalaryError("Ya se está procesando un reclamo de sueldo. Intenta de nuevo.", 409);

      const credited = await tx.$executeRaw(
        Prisma.sql`UPDATE eco SET bank = bank + ${total}
          WHERE guild = ${guild} AND user = ${citizen.discordId}
            AND bank <= ${MAX_ECONOMY_BALANCE - total}`,
      );
      if (credited !== 1) throw new SalaryError("El saldo bancario no admite este pago.", 409);
      await tx.citizen.update({
        where: { id: citizen.id },
        data: { banco: { increment: total }, updatedAt: now },
      });
      await tx.transaction.createMany({
        data: salaries.map((salary) => ({
          citizenId: citizen.id,
          tipo: "SUELDO",
          monto: salary.amount,
          detalle: `${salary.label} · pago cada 72 horas`,
          createdAt: now,
        })),
      });
      return {
        total,
        salaries: salaries.map(({ id, label, amount }) => ({ id, label, amount })),
        bankBalance: account[0].bank + total,
        lastClaimAt: now,
        eligibleAt: new Date(now.getTime() + SALARY_COOLDOWN_MS),
      };
    });
    return json(result);
  } catch (error) {
    if (error instanceof SalaryError) return json({ error: error.message }, error.status);
    console.error("No se pudo pagar el sueldo:", error);
    return json({ error: "No se pudo depositar el sueldo." }, 500);
  }
}
