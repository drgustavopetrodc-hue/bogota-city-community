import { prisma } from "@/lib/prisma";
import { ensurePhoneNumber } from "@/lib/phone-number";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";

export async function getActiveChatCitizen(discordId: string) {
  const guildId = getSharedGuildId();
  if (!guildId) throw new Error("Configura DISCORD_GUILD_ID para vincular los datos ciudadanos.");
  const citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guildId, discordId));
  if (!citizen) return null;
  const phoneNumber = await ensurePhoneNumber(citizen.id);
  return { ...citizen, phoneNumber };
}

export function normalizeColombianPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("57") && digits.length === 12) digits = digits.slice(2);
  return /^3\d{9}$/.test(digits) ? digits : null;
}
