import { Prisma } from "@/generated/prisma/client";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { hasActiveSanction } from "@/lib/access";
import { listSanctions } from "@/lib/sanctions";
import { ensurePhoneNumber } from "@/lib/phone-number";

const placeholderAvatar =
  "https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO";
const bloodTypes = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

type CitizenInput = {
  nuip: string;
  robloxUsername: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  estatura: string;
  rh: string;
  sexo: string;
  expedicion: string;
};

class RegistrationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

class CharacterSwitchError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readInput(value: unknown): CitizenInput | null {
  if (!isRecord(value)) return null;

  const fields = [
    "nuip",
    "robloxUsername",
    "nombres",
    "apellidos",
    "fechaNacimiento",
    "lugarNacimiento",
    "estatura",
    "rh",
    "sexo",
    "expedicion",
  ] as const;

  if (fields.some((field) => typeof value[field] !== "string")) return null;

  return Object.fromEntries(
    fields.map((field) => [field, (value[field] as string).trim()]),
  ) as CitizenInput;
}

function validateInput(input: CitizenInput): string | null {
  const nuipDigits = input.nuip.replace(/[.\s-]/g, "");
  if (!/^\d{6,12}$/.test(nuipDigits)) {
    return "El NUIP debe contener entre 6 y 12 digitos.";
  }
  if (!/^[\d.\s-]+$/.test(input.nuip)) return "El NUIP tiene un formato invalido.";
  if (input.robloxUsername.length < 3 || input.robloxUsername.length > 20) {
    return "Ingresa un usuario de Roblox valido.";
  }
  if (!input.nombres || input.nombres.length > 80) return "Ingresa nombres validos.";
  if (!input.apellidos || input.apellidos.length > 80) {
    return "Ingresa apellidos validos.";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fechaNacimiento) ||
      Number.isNaN(Date.parse(`${input.fechaNacimiento}T00:00:00`))) {
    return "Ingresa una fecha de nacimiento valida.";
  }
  if (!input.lugarNacimiento || input.lugarNacimiento.length > 100) {
    return "Ingresa un lugar de nacimiento valido.";
  }
  const height = Number(input.estatura.replace(",", "."));
  if (!Number.isFinite(height) || height < 0.5 || height > 2.5) {
    return "La estatura debe estar entre 0,5 y 2,5 metros.";
  }
  if (!bloodTypes.includes(input.rh)) return "Selecciona un grupo sanguineo valido.";
  if (!["M", "F"].includes(input.sexo)) return "Selecciona un sexo valido.";
  if (!input.expedicion || input.expedicion.length > 100) {
    return "Ingresa un lugar y fecha de expedicion validos.";
  }
  return null;
}

function normalizePj2Code(value: string) {
  const normalized = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = /^PJ2([A-Z0-9]{4})([A-Z0-9]{4})$/.exec(normalized);
  return match ? `PJ2-${match[1]}-${match[2]}` : "";
}

type RobloxAvatar = { userId: string | null; url: string };

async function fetchRobloxAvatar(username: string): Promise<RobloxAvatar> {
  try {
    const userResponse = await fetch(
      "https://users.roblox.com/v1/usernames/users",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usernames: [username],
          excludeBannedUsers: true,
        }),
        cache: "no-store",
      },
    );
    if (!userResponse.ok) throw new Error(`Roblox user lookup returned ${userResponse.status}`);

    const userData = (await userResponse.json()) as {
      data?: Array<{ id?: number }>;
    };
    const userId = userData.data?.[0]?.id;
    if (!userId) return { userId: null, url: placeholderAvatar };

    const thumbnailResponse = await fetch(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`,
      { cache: "no-store" },
    );
    if (!thumbnailResponse.ok) {
      throw new Error(`Roblox avatar lookup returned ${thumbnailResponse.status}`);
    }

    const thumbnailData = (await thumbnailResponse.json()) as {
      data?: Array<{ imageUrl?: string }>;
    };
    return {
      userId: String(userId),
      url: thumbnailData.data?.[0]?.imageUrl ?? placeholderAvatar,
    };
  } catch (error) {
    console.warn("No se pudo obtener el avatar de Roblox:", error);
    return { userId: null, url: placeholderAvatar };
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  const guildId = await getSharedGuildId();
  if (!guildId) {
    return NextResponse.json(
      { error: "Configura DISCORD_GUILD_ID para vincular los datos del bot." },
      { status: 503 },
    );
  }

  try {
    let citizen = await prisma.$transaction((tx) =>
      syncSharedCitizen(tx, guildId, discordId),
    );
    const activeCharacter = citizen?.discordId.endsWith(":2") ? 2 : 1;
    const secondCharacters = await prisma.$queryRaw<Array<{ found: number }>>`
      SELECT 1 AS found FROM cedulas
      WHERE guild = ${guildId} AND user = ${`${discordId}:2`} LIMIT 1
    `;
    if (citizen?.robloxAvatarUrl === placeholderAvatar) {
      const avatar = await fetchRobloxAvatar(citizen.robloxUsername);
      if (avatar.userId && avatar.url !== placeholderAvatar) {
        await prisma.$transaction([
          prisma.citizen.update({
            where: { id: citizen.id },
            data: { robloxAvatarUrl: avatar.url },
          }),
          prisma.$executeRaw(Prisma.sql`UPDATE cedulas
            SET roblox_id = ${avatar.userId}
            WHERE guild = ${guildId} AND user = ${citizen.discordId}
              AND (roblox_id IS NULL OR roblox_id = '')`),
        ]);
        citizen = { ...citizen, robloxAvatarUrl: avatar.url };
      }
    }
    const phoneNumber = citizen ? await ensurePhoneNumber(citizen.id) : null;
    const sanciones = await listSanctions(guildId, discordId);
    return NextResponse.json({
      citizen: citizen ? { ...citizen, phoneNumber } : null,
      sanciones,
      activeCharacter,
      hasSecondCharacter: secondCharacters.length > 0,
    });
  } catch (error) {
    console.error("No se pudo consultar el ciudadano:", error);
    return NextResponse.json(
      { error: "No se pudo consultar el registro ciudadano." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) {
    return NextResponse.json(
      { error: "Debes iniciar sesion con Discord." },
      { status: 401 },
    );
  }
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json(
      { error: "Tu acceso al portal está suspendido por una sanción vigente." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El formulario no es valido." }, { status: 400 });
  }
  const input = readInput(body);
  if (!input) {
    return NextResponse.json({ error: "Completa todos los campos." }, { status: 400 });
  }
  const bodyRecord = isRecord(body) ? body : {};
  const characterSlot = bodyRecord.characterSlot === undefined ? 1 : bodyRecord.characterSlot;
  if (characterSlot !== 1 && characterSlot !== 2) {
    return NextResponse.json({ error: "El personaje seleccionado no es válido." }, { status: 400 });
  }
  const code = typeof bodyRecord.code === "string" ? normalizePj2Code(bodyRecord.code) : "";
  if (characterSlot === 2 && !code) {
    return NextResponse.json({ error: "Ingresa un código PJ2 válido generado por el bot." }, { status: 400 });
  }

  const validationError = validateInput(input);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const nuip = input.nuip.replace(/[.\s-]/g, "");
  const avatar = await fetchRobloxAvatar(input.robloxUsername);
  const guildId = await getSharedGuildId();
  if (!guildId) {
    return NextResponse.json(
      { error: "Configura DISCORD_GUILD_ID para vincular los datos del bot." },
      { status: 503 },
    );
  }

  try {
    const citizen = await prisma.$transaction(async (tx) => {
      const characterKey = characterSlot === 2 ? `${discordId}:2` : discordId;
      if (characterSlot === 1) {
        const alreadyLinked = await syncSharedCitizen(tx, guildId, discordId);
        if (alreadyLinked) {
          throw new RegistrationError("Ya tienes una cédula vinculada al bot. Recarga tus datos.", 409);
        }
      } else {
        const primary = await tx.$queryRaw<Array<{ found: number }>>`
          SELECT 1 AS found FROM cedulas
          WHERE guild = ${guildId} AND user = ${discordId} LIMIT 1
        `;
        if (!primary.length) {
          throw new RegistrationError("Primero debes tener la cédula de tu Personaje 1.", 409);
        }
        const secondary = await tx.$queryRaw<Array<{ found: number }>>`
          SELECT 1 AS found FROM cedulas
          WHERE guild = ${guildId} AND user = ${characterKey} LIMIT 1
        `;
        if (secondary.length) {
          throw new RegistrationError("Ya existe la cédula de tu Personaje 2.", 409);
        }

        const codes = await tx.$queryRaw<Array<{ para: string | null; expira: number | bigint; usado_por: string | null }>>`
          SELECT para, expira, usado_por FROM pj2_codigos
          WHERE codigo = ${code} AND guild = ${guildId} LIMIT 1
        `;
        const pj2Code = codes[0];
        if (!pj2Code) throw new RegistrationError("Ese código no existe.", 400);
        if (pj2Code.usado_por) throw new RegistrationError("Ese código ya fue usado.", 409);
        if (Number(pj2Code.expira) < Date.now()) {
          throw new RegistrationError("Ese código ya venció. Pídele uno nuevo a un administrador.", 400);
        }
        if (pj2Code.para && pj2Code.para !== discordId) {
          throw new RegistrationError("Ese código está reservado para otra persona.", 403);
        }
        const consumed = await tx.$executeRaw`
          UPDATE pj2_codigos SET usado_por = ${discordId}, usado = ${Date.now()}
          WHERE codigo = ${code} AND guild = ${guildId} AND usado_por IS NULL
            AND expira > ${Date.now()} AND (para IS NULL OR para = ${discordId})
        `;
        if (consumed !== 1) {
          throw new RegistrationError("Ese código ya no está disponible. Pide uno nuevo.", 409);
        }
      }

      const initialCash = characterSlot === 1 ? 850_000 : 0;
      const initialBank = characterSlot === 1 ? 4_250_000 : 0;
      await tx.$executeRaw(Prisma.sql`INSERT INTO eco (guild, user, cash, bank)
        VALUES (${guildId}, ${characterKey}, ${initialCash}, ${initialBank})
        ON CONFLICT(guild, user) DO NOTHING`);
      const accounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>(
        Prisma.sql`SELECT cash, bank FROM eco
          WHERE guild = ${guildId} AND user = ${characterKey} LIMIT 1`,
      );
      const account = accounts[0];
      if (!account) throw new RegistrationError("No se pudo preparar la cuenta del personaje.", 409);
      const cash = account.cash;
      const bank = account.bank;
      const nombres = input.nombres.toLocaleUpperCase("es-CO");
      const apellidos = input.apellidos.toLocaleUpperCase("es-CO");
      const now = Date.now();
      const expiry = new Date(now);
      expiry.setUTCFullYear(expiry.getUTCFullYear() + 10);
      const citizen = await tx.citizen.create({
        data: {
          discordId: characterKey,
          discordTag: session.user.discordTag ?? session.user.name ?? "Ciudadano",
          robloxUsername: input.robloxUsername,
          robloxAvatarUrl: avatar.url,
          nuip,
          nombres,
          apellidos,
          fechaNacimiento: input.fechaNacimiento,
          lugarNacimiento: input.lugarNacimiento.toLocaleUpperCase("es-CO"),
          estatura: input.estatura.replace(",", "."),
          rh: input.rh,
          sexo: input.sexo,
          expedicion: input.expedicion.toLocaleUpperCase("es-CO"),
          efectivo: cash,
          banco: bank,
          createdAt: new Date(now),
          transacciones: account
            ? undefined
            : characterSlot === 1
              ? {
                  create: {
                    tipo: "ABONO",
                    monto: 4_250_000,
                    detalle: "Apertura de cuenta - bono ciudadano inicial",
                  },
                }
              : undefined,
        },
        include: { transacciones: true },
      });

      await tx.$executeRaw(Prisma.sql`INSERT INTO cedulas
        (guild, user, nombres, apellidos, nacimiento, lugar_nac, roblox_user, roblox_id,
         sexo, rh, estatura, nuip, expedida, expira, ciudad_exp)
        VALUES (${guildId}, ${characterKey}, ${nombres}, ${apellidos}, ${input.fechaNacimiento},
         ${input.lugarNacimiento.toLocaleUpperCase("es-CO")}, ${input.robloxUsername},
         ${avatar.userId}, ${input.sexo}, ${input.rh}, ${input.estatura.replace(",", ".")},
         ${nuip.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}, ${BigInt(now)},
         ${BigInt(expiry.getTime())},
         ${input.expedicion.toLocaleUpperCase("es-CO")})`);
      return citizen;
    });
    const phoneNumber = await ensurePhoneNumber(citizen.id);
    return NextResponse.json(
      { citizen: { ...citizen, phoneNumber }, activeCharacter: 1, hasSecondCharacter: characterSlot === 2 },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof RegistrationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { error: "El NUIP o la cuenta de Discord ya esta registrado." },
        { status: 409 },
      );
    }
    console.error("No se pudo registrar el ciudadano:", error);
    return NextResponse.json(
      { error: "No se pudo completar el registro. Intenta de nuevo." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) {
    return NextResponse.json({ error: "Debes iniciar sesión con Discord." }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const characterSlot = isRecord(body) ? body.characterSlot : null;
  if (characterSlot !== 1 && characterSlot !== 2) {
    return NextResponse.json({ error: "Selecciona un personaje válido." }, { status: 400 });
  }

  const guildId = getSharedGuildId();
  if (!guildId) {
    return NextResponse.json(
      { error: "Configura DISCORD_GUILD_ID para vincular los datos del bot." },
      { status: 503 },
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const characterKey = characterSlot === 2 ? `${discordId}:2` : discordId;
      const selected = await tx.$queryRaw<Array<{ user: string }>>`
        SELECT user FROM cedulas
        WHERE guild = ${guildId} AND user = ${characterKey} LIMIT 1
      `;
      if (!selected.length) {
        throw new CharacterSwitchError(
          `No tienes una cédula para el Personaje ${characterSlot}.`,
          404,
        );
      }

      await tx.$executeRaw`
        INSERT INTO pj_activo (guild, user, slot)
        VALUES (${guildId}, ${discordId}, ${characterSlot})
        ON CONFLICT (guild, user) DO UPDATE SET slot = excluded.slot
      `;
      const citizen = await syncSharedCitizen(tx, guildId, discordId);
      if (!citizen) {
        throw new CharacterSwitchError("No se pudo cargar el personaje seleccionado.", 404);
      }
      const secondCharacters = await tx.$queryRaw<Array<{ user: string }>>`
        SELECT user FROM cedulas
        WHERE guild = ${guildId} AND user = ${`${discordId}:2`} LIMIT 1
      `;
      return { citizen, hasSecondCharacter: secondCharacters.length > 0 };
    });

    return NextResponse.json({
      ...result,
      activeCharacter: characterSlot,
    });
  } catch (error) {
    if (error instanceof CharacterSwitchError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("No se pudo cambiar el personaje activo:", error);
    return NextResponse.json(
      { error: "No se pudo cambiar el personaje activo." },
      { status: 500 },
    );
  }
}