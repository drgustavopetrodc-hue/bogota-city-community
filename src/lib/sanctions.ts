import { prisma } from "@/lib/prisma";
import { botCharacterIdentity } from "@/lib/shared-citizen";
import type { SanctionEntry } from "@/lib/types";

type SanctionRow = {
  id: number | bigint;
  reason: string;
  nivel: number;
  duracion: number;
  revocada: number;
  mod: string;
  date: number | bigint;
};

export async function listSanctions(guild: string, discordId: string): Promise<SanctionEntry[]> {
  const user = botCharacterIdentity(discordId).user;
  const rows = await prisma.$queryRaw<SanctionRow[]>`
    SELECT id, reason, nivel, duracion, revocada, mod, date
    FROM sanciones
    WHERE guild = ${guild} AND user = ${user}
    ORDER BY id DESC
    LIMIT 50
  `;
  const now = Date.now();

  return rows.map((row) => {
    const createdAt = Number(row.date);
    const expiresAt = createdAt + row.duracion;
    const revocada = Number(row.revocada) !== 0;
    return {
      id: Number(row.id),
      reason: row.reason,
      nivel: row.nivel,
      duracion: row.duracion,
      revocada,
      mod: row.mod,
      createdAt: new Date(createdAt).toISOString(),
      expiresAt: new Date(expiresAt).toISOString(),
      status: revocada ? "REVOCADA" : expiresAt > now ? "ACTIVA" : "VENCIDA",
    };
  });
}
