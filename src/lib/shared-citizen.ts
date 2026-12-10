import { Prisma } from "@/generated/prisma/client";

const placeholderAvatar =
  "https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO";

function avatarUrl(robloxId: string | null, fallback = placeholderAvatar) {
  return robloxId
    ? `https://www.roblox.com/headshot-thumbnail/image?userId=${robloxId}&width=150&height=150&format=png`
    : fallback || placeholderAvatar;
}

export function botFineRecordId(id: number) {
  return `botfine:${id}`;
}

export function botCharacterIdentity(characterKey: string) {
  const secondCharacter = characterKey.endsWith(":2");
  return {
    user: secondCharacter ? characterKey.slice(0, -2) : characterKey,
    pj: secondCharacter ? 2 : 1,
  };
}

type BotFineRow = {
  id: number | bigint;
  mod: string;
  amount: number;
  reason: string;
  paid: number;
  date: number | bigint;
};

export async function syncPortalFines(
  tx: Prisma.TransactionClient,
  guild: string,
  citizen: { id: string; discordId: string },
) {
  const identity = botCharacterIdentity(citizen.discordId);
  const legacyRecords = await tx.registro.findMany({
    where: {
      citizenId: citizen.id,
      entidad: { in: ["PONAL", "MOVILIDAD", "CORTE"] },
      tipo: { in: ["MULTA", "COMPARENDO", "SANCION"] },
      monto: { gt: 0 },
      estado: { not: "ANULADO" },
      id: { not: { startsWith: "botfine:" } },
    },
  });

  for (const record of legacyRecords) {
    const fine = await tx.botFine.create({
      data: {
        guild,
        user: identity.user,
        mod: record.emisor,
        amount: record.monto,
        reason: record.tipo === "MULTA" ? record.descripcion : `[${record.tipo}] ${record.descripcion}`,
        paid: record.estado === "PAGADO" ? 1 : 0,
        date: 0,
        pj: identity.pj,
      },
    });
    await tx.$executeRaw(Prisma.sql`UPDATE fines
      SET date = ${BigInt(record.createdAt.getTime())}
      WHERE id = ${fine.id}`);
    await tx.registro.update({
      where: { id: record.id },
      data: { id: botFineRecordId(fine.id) },
    });
  }

  const fines = await tx.$queryRaw<BotFineRow[]>(Prisma.sql`SELECT id, mod, amount, reason, paid, date
    FROM fines WHERE guild = ${guild} AND user = ${identity.user}
      AND COALESCE(pj, 1) = ${identity.pj}`);

  for (const fine of fines) {
    const id = botFineRecordId(Number(fine.id));
    const estado = fine.paid ? "PAGADO" : "ACTIVO";
    const existing = await tx.registro.findUnique({ where: { id } });

    if (!existing) {
      await tx.registro.create({
        data: {
          id,
          citizenId: citizen.id,
          entidad: "PONAL",
          tipo: "MULTA",
          descripcion: fine.reason,
          monto: fine.amount,
          estado,
          emisor: `Discord: ${fine.mod}`,
          createdAt: new Date(Number(fine.date)),
        },
      });
      if (estado === "ACTIVO") {
        await tx.citizen.update({
          where: { id: citizen.id },
          data: { multas: { increment: fine.amount } },
        });
      }
      continue;
    }

    if (existing.estado === "ANULADO" || existing.estado === estado) continue;

    const delta =
      (estado === "ACTIVO" ? fine.amount : 0) -
      (existing.estado === "ACTIVO" ? existing.monto : 0);
    if (delta !== 0) {
      await tx.$executeRaw(Prisma.sql`UPDATE "Citizen"
        SET multas = MAX(0, multas + ${delta})
        WHERE id = ${citizen.id}`);
    }
    await tx.registro.update({
      where: { id },
      data: { estado, monto: fine.amount },
    });
  }
}

const citizenRelations = {
  transacciones: { orderBy: { createdAt: "desc" as const }, take: 25 },
  registros: { orderBy: { createdAt: "desc" as const }, take: 50 },
  licencias: { orderBy: { createdAt: "desc" as const } },
  vehiculos: {
    orderBy: { createdAt: "desc" as const },
    include: { permisos: { orderBy: { validUntil: "desc" as const } } },
  },
  casos: { orderBy: { createdAt: "desc" as const }, take: 20 },
};

function formatNuip(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function getSharedGuildId(): string | null {
  return process.env.GUILD_ID || process.env.DISCORD_GUILD_ID || null;
}

export async function syncSharedCitizen(
  tx: Prisma.TransactionClient,
  guild: string,
  discordId: string,
) {
  let characterKey = discordId;
  if (!discordId.endsWith(":2")) {
    const active = await tx.$queryRaw<Array<{ slot: number }>>`
      SELECT slot FROM pj_activo WHERE guild = ${guild} AND user = ${discordId} LIMIT 1
    `;
    if (active[0]?.slot === 2) {
      const secondCharacter = await tx.$queryRaw<Array<{ user: string }>>`
        SELECT user FROM cedulas WHERE guild = ${guild} AND user = ${`${discordId}:2`} LIMIT 1
      `;
      if (secondCharacter.length) characterKey = `${discordId}:2`;
    }
  }
  const identity = botCharacterIdentity(characterKey);
  let citizen = await tx.citizen.findUnique({ where: { discordId: characterKey } });
  const botCedulas = await tx.$queryRaw<
    Array<{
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
      expedida: number | bigint;
      expira: number | bigint;
      ciudad_exp: string | null;
    }>
  >(Prisma.sql`SELECT nombres, apellidos, nacimiento, lugar_nac, roblox_user, roblox_id,
    sexo, rh, estatura, nuip, expedida, expira, ciudad_exp FROM cedulas
    WHERE guild = ${guild} AND user = ${characterKey} LIMIT 1`);
  const botCedula = botCedulas[0] ?? null;
  const wallets = await tx.$queryRaw<Array<{ cash: number; bank: number }>>(
    Prisma.sql`SELECT cash, bank FROM eco WHERE guild = ${guild} AND user = ${characterKey} LIMIT 1`,
  );
  let wallet = wallets[0] ?? null;

  if (!citizen && !botCedula) return null;

  if (!citizen && botCedula) {
    citizen = await tx.citizen.create({
      data: {
        discordId: characterKey,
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
        expedicion: botCedula.ciudad_exp ?? "Bogotá D.C.",
        efectivo: wallet?.cash ?? 0,
        banco: wallet?.bank ?? 0,
        createdAt: new Date(Number(botCedula.expedida)),
        updatedAt: new Date(),
      },
    });
  }

  if (!citizen) return null;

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
        expedicion: botCedula.ciudad_exp ?? "Bogotá D.C.",
        createdAt: new Date(Number(botCedula.expedida)),
        updatedAt: new Date(),
      },
    });
  }

  if (!wallet) {
    await tx.$executeRaw(Prisma.sql`INSERT INTO eco (guild, user, cash, bank)
      VALUES (${guild}, ${characterKey}, ${citizen.efectivo}, ${citizen.banco})
      ON CONFLICT(guild, user) DO NOTHING`);
  } else if (wallet.cash !== citizen.efectivo || wallet.bank !== citizen.banco) {
    citizen = await tx.citizen.update({
      where: { id: citizen.id },
      data: {
        efectivo: wallet.cash,
        banco: wallet.bank,
        updatedAt: new Date(),
      },
    });
  }

  if (!botCedula) {
    const now = citizen.createdAt.getTime();
    const expires = new Date(now);
    expires.setUTCFullYear(expires.getUTCFullYear() + 10);
    await tx.$executeRaw(Prisma.sql`INSERT INTO cedulas
      (guild, user, nombres, apellidos, nacimiento, lugar_nac, roblox_user, roblox_id,
       sexo, rh, estatura, nuip, expedida, expira, ciudad_exp)
      VALUES (${guild}, ${characterKey}, ${citizen.nombres}, ${citizen.apellidos},
       ${citizen.fechaNacimiento}, ${citizen.lugarNacimiento}, ${citizen.robloxUsername},
       ${null}, ${citizen.sexo}, ${citizen.rh}, ${citizen.estatura},
       ${formatNuip(citizen.nuip)}, ${BigInt(now)}, ${BigInt(expires.getTime())},
       ${citizen.expedicion})`);
  }

  await syncPortalFines(tx, guild, citizen);

  const syncedCitizen = await tx.citizen.findUnique({
    where: { id: citizen.id },
    include: citizenRelations,
  });
  if (!syncedCitizen) return null;
  const expirationTimestamp = botCedula?.expira ?? (() => {
    const expires = new Date(syncedCitizen.createdAt);
    expires.setUTCFullYear(expires.getUTCFullYear() + 10);
    return expires.getTime();
  })();
  const inventory = await tx.$queryRaw<Array<{
    id: number;
    nombre: string;
    emoji: string;
    descripcion: string;
    cantidad: number;
  }>>(Prisma.sql`SELECT i.id, i.nombre, i.emoji, i.descripcion, v.cantidad
    FROM inventario v
    INNER JOIN items i ON i.id = v.item_id AND i.guild = v.guild
    WHERE v.guild = ${guild} AND v.user = ${characterKey} AND v.cantidad > 0
    ORDER BY i.nombre`);

  return {
    ...syncedCitizen,
    fechaExpiracion: new Date(Number(expirationTimestamp)).toISOString().slice(0, 10),
    inventario: inventory,
  };
}
