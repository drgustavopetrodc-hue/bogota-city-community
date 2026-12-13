import { randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";

export async function ensurePhoneNumber(citizenId: string): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const number = `3${randomInt(0, 1_000_000_000).toString().padStart(9, "0")}`;
    try {
      const current = await prisma.citizenPhone.findUnique({
        where: { citizenId },
        select: { phoneNumber: true },
      });
      if (current) return current.phoneNumber;
      const assigned = await prisma.citizenPhone.create({
        data: { citizenId, phoneNumber: number },
        select: { phoneNumber: true },
      });
      return assigned.phoneNumber;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        const existing = await prisma.citizenPhone.findUnique({
          where: { citizenId },
          select: { phoneNumber: true },
        });
        if (existing) return existing.phoneNumber;
        continue;
      }
      throw error;
    }
  }
  throw new Error("No se pudo asignar un número de teléfono único.");
}
