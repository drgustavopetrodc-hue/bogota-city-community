import { Prisma } from "@/generated/prisma/client";

export type SharedWallet = { cash: number; bank: number };
const MAX_ECONOMY_BALANCE = 2_147_483_647;

function isValidWallet(account: SharedWallet) {
  return Number.isSafeInteger(account.cash) && account.cash >= 0 &&
    Number.isSafeInteger(account.bank) && account.bank >= 0;
}

export async function readSharedWallet(
  tx: Prisma.TransactionClient,
  guild: string,
  discordId: string,
) {
  const rows = await tx.$queryRaw<SharedWallet[]>(Prisma.sql`SELECT cash, bank FROM eco
    WHERE guild = ${guild} AND user = ${discordId} LIMIT 1`);
  return rows[0] ?? null;
}

export async function debitSharedWallet(
  tx: Prisma.TransactionClient,
  guild: string,
  citizen: { id: string; discordId: string },
  account: SharedWallet,
  amount: number,
) {
  if (!isValidWallet(account) || !Number.isSafeInteger(amount) || amount < 0) return null;
  const cashPayment = Math.min(account.cash, amount);
  const bankPayment = amount - cashPayment;
  const updated = await tx.$executeRaw(Prisma.sql`UPDATE eco
    SET cash = cash - ${cashPayment}, bank = bank - ${bankPayment}
    WHERE guild = ${guild} AND user = ${citizen.discordId}
      AND cash >= ${cashPayment} AND bank >= ${bankPayment}`);
  if (updated !== 1) return null;
  await tx.citizen.update({
    where: { id: citizen.id },
    data: {
      efectivo: { decrement: cashPayment },
      banco: { decrement: bankPayment },
      updatedAt: new Date(),
    },
  });
  return { cashPayment, bankPayment };
}

export async function creditSharedBank(
  tx: Prisma.TransactionClient,
  guild: string,
  citizen: { id: string; discordId: string },
  amount: number,
) {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_ECONOMY_BALANCE) return false;
  const updated = await tx.$executeRaw(Prisma.sql`UPDATE eco
    SET bank = bank + ${amount}
    WHERE guild = ${guild} AND user = ${citizen.discordId}
      AND bank <= ${MAX_ECONOMY_BALANCE - amount}`);
  if (updated !== 1) return false;
  await tx.citizen.update({
    where: { id: citizen.id },
    data: { banco: { increment: amount }, updatedAt: new Date() },
  });
  return true;
}

export async function emptySharedWallet(
  tx: Prisma.TransactionClient,
  guild: string,
  citizen: { id: string; discordId: string },
  account: SharedWallet,
) {
  if (!isValidWallet(account)) return null;
  const updated = await tx.$executeRaw(Prisma.sql`UPDATE eco SET cash = 0, bank = 0
    WHERE guild = ${guild} AND user = ${citizen.discordId}`);
  if (updated !== 1) return null;
  await tx.citizen.update({
    where: { id: citizen.id },
    data: { efectivo: 0, banco: 0, updatedAt: new Date() },
  });
  return { cash: account.cash, bank: account.bank };
}
