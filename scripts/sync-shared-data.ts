import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import dotenv from "dotenv";
import path from "node:path";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { syncPortalFines } from "../src/lib/shared-citizen";

dotenv.config({ path: path.join(process.cwd(), ".env") });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Configura DATABASE_URL antes de sincronizar los datos.");
}

const adapter = new PrismaBetterSqlite3(
  { url: databaseUrl },
  { timestampFormat: "unixepoch-ms" },
);
const prisma = new PrismaClient({ adapter });
const guild = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;

function formatNuip(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function avatarUrl(robloxId: string | null, fallback = "https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO") {
  return robloxId
    ? `https://www.roblox.com/headshot-thumbnail/image?userId=${robloxId}&width=150&height=150&format=png`
    : fallback || "https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO";
}

async function syncCitizen(tx: Prisma.TransactionClient, discordId: string, guildId: string) {
  let citizen = await tx.citizen.findUnique({ where: { discordId } });
  const botCedulas = await tx.$queryRaw<
    {
      nombres: string;
      apellidos: string;
      nacimiento: string;
      lugar_nac: string;
      roblox_user: string;
      roblox_id: string | null;
      sexo: string;
      rh: string;
      estatura: string;
      nuip: string;
      expedida: bigint | string | number;
      ciudad_exp: string | null;
    }[]
  >`SELECT nombres, apellidos, nacimiento, lugar_nac,
    roblox_user, roblox_id, sexo, rh, estatura, nuip, expedida, ciudad_exp
    FROM cedulas WHERE guild = ${guildId} AND user = ${discordId} LIMIT 1`;
  const botCedula = botCedulas[0] || null;
  const wallets = await tx.$queryRaw<
    { cash: number; bank: number }[]
  >`SELECT cash, bank FROM eco
    WHERE guild = ${guildId} AND user = ${discordId} LIMIT 1`;
  const wallet = wallets[0] || null;
  if (!citizen && !botCedula) return;

  if (!citizen && botCedula) {
    citizen = await tx.citizen.create({
      data: {
        discordId,
        discordTag: "Ciudadano",
        robloxUsername: botCedula.roblox_user,
        robloxAvatarUrl: avatarUrl(botCedula.roblox_id),
        nuip: botCedula.nuip.replace(/\D/g, ""),
        nombres: botCedula.nombres,
        apellidos: botCedula.apellidos,
        fechaNacimiento: botCedula.nacimiento,
        lugarNacimiento: botCedula.lugar_nac,
        estatura: botCedula.estatura,
        rh: botCedula.rh,
        sexo: botCedula.sexo,
        expedicion: botCedula.ciudad_exp || "Bogotá D.C.",
        efectivo: wallet ? wallet.cash : 0,
        banco: wallet ? wallet.bank : 0,
        createdAt: new Date(Number(botCedula.expedida)),
        updatedAt: new Date(),
      },
    });
  }
  if (!citizen) return;

  if (botCedula) {
    citizen = await tx.citizen.update({
      where: { id: citizen.id },
      data: {
        robloxUsername: botCedula.roblox_user,
        robloxAvatarUrl: avatarUrl(botCedula.roblox_id, citizen.robloxAvatarUrl),
        nuip: botCedula.nuip.replace(/\D/g, ""),
        nombres: botCedula.nombres,
        apellidos: botCedula.apellidos,
        fechaNacimiento: botCedula.nacimiento,
        lugarNacimiento: botCedula.lugar_nac,
        estatura: botCedula.estatura,
        rh: botCedula.rh,
        sexo: botCedula.sexo,
        expedicion: botCedula.ciudad_exp || "Bogotá D.C.",
        updatedAt: new Date(),
      },
    });
  }

  if (!wallet) {
    await tx.$executeRaw`INSERT INTO eco (guild, user, cash, bank)
      VALUES (${guildId}, ${discordId}, ${citizen.efectivo}, ${citizen.banco})
      ON CONFLICT(guild, user) DO NOTHING`;
  } else if (wallet.cash !== citizen.efectivo || wallet.bank !== citizen.banco) {
    await tx.citizen.update({
      where: { id: citizen.id },
      data: { efectivo: wallet.cash, banco: wallet.bank, updatedAt: new Date() },
    });
  }

  if (!botCedula) {
    const now = citizen.createdAt.getTime();
    await tx.$executeRaw`INSERT INTO cedulas
      (guild, user, nombres, apellidos, nacimiento, lugar_nac, roblox_user, roblox_id,
       sexo, rh, estatura, nuip, expedida, expira, ciudad_exp)
      VALUES (${guildId}, ${discordId}, ${citizen.nombres}, ${citizen.apellidos},
       ${citizen.fechaNacimiento}, ${citizen.lugarNacimiento}, ${citizen.robloxUsername},
       ${null}, ${citizen.sexo}, ${citizen.rh}, ${citizen.estatura},
       ${formatNuip(citizen.nuip)}, ${BigInt(now)}, ${BigInt(now + 10 * 365 * 24 * 60 * 60 * 1000)},
       ${citizen.expedicion})`;
  }

  await syncPortalFines(tx, guildId, citizen);
}

async function main() {
  if (!guild) {
    throw new Error("Configura DISCORD_GUILD_ID o GUILD_ID antes de sincronizar los datos.");
  }

  const users = new Set(
    (await prisma.citizen.findMany({ select: { discordId: true } })).map(
      (citizen) => citizen.discordId,
    ),
  );
  const botCedulas = await prisma.$queryRaw<{ user: string }[]>`
    SELECT user FROM cedulas WHERE guild = ${guild}
  `;
  for (const row of botCedulas) {
    if (!row.user.includes(":")) users.add(row.user);
  }

  for (const discordId of Array.from(users)) {
    await prisma.$transaction((tx) => syncCitizen(tx, discordId, guild));
  }
  console.log(`Datos enlazados para ${users.size} cuentas.`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error("No se pudieron enlazar los datos del bot y el portal:", message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
