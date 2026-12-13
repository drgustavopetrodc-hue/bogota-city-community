import { prisma } from "@/lib/prisma";
import { ensurePhoneNumber } from "@/lib/phone-number";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";

export async function getActiveChatCitizen(discordId: string) {
  const guildId = getSharedGuildId();
  if (!guildId) throw new Error("Configura DISCORD_GUILD_ID para vincular los datos ciudadanos.");

  let characterKey = discordId;
  if (!discordId.endsWith(":2")) {
    const active = await prisma.$queryRaw<Array<{ slot: number }>>`
      SELECT slot FROM pj_activo WHERE guild = ${guildId} AND user = ${discordId} LIMIT 1
    `;
    if (active[0]?.slot === 2) {
      const secondCharacter = await prisma.$queryRaw<Array<{ user: string }>>`
        SELECT user FROM cedulas WHERE guild = ${guildId} AND user = ${`${discordId}:2`} LIMIT 1
      `;
      if (secondCharacter.length) characterKey = `${discordId}:2`;
    }
  }

  let citizen = await prisma.citizen.findUnique({
    where: { discordId: characterKey },
    select: { id: true, nombres: true, apellidos: true },
  });
  if (!citizen) {
    citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guildId, characterKey));
  }
  if (!citizen) return null;
  const phoneNumber = await ensurePhoneNumber(citizen.id);
  return {
    id: citizen.id,
    nombres: citizen.nombres,
    apellidos: citizen.apellidos,
    phoneNumber,
  };
}

export function normalizeColombianPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("57") && digits.length === 12) digits = digits.slice(2);
  return /^3\d{9}$/.test(digits) ? digits : null;
}
