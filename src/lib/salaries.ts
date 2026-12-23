export const SALARY_COOLDOWN_MS = 72 * 60 * 60 * 1000;

export const SALARY_CATEGORIES = [
  { id: "judicial", label: "Fiscalía / Rama Judicial", amount: 22_000_000, roleEnv: "DISCORD_ROLE_SALARY_JUDICIAL" },
  { id: "army", label: "Ejército Nacional", amount: 20_500_000, roleEnv: "DISCORD_ROLE_SALARY_ARMY" },
  { id: "police", label: "Policía Nacional", amount: 20_000_000, roleEnv: "DISCORD_ROLE_SALARY_POLICE" },
  { id: "firefighters", label: "Bomberos", amount: 19_600_000, roleEnv: "DISCORD_ROLE_SALARY_FIREFIGHTERS" },
  { id: "health", label: "EMS / Salud", amount: 19_600_000, roleEnv: "DISCORD_ROLE_SALARY_HEALTH" },
  { id: "secretariat", label: "Secretaría", amount: 19_300_000, roleEnv: "DISCORD_ROLE_SALARY_SECRETARIAT" },
  { id: "citizens", label: "Ciudadanos", amount: 19_000_000, roleEnv: null },
  { id: "boosterdel", label: "Booster Deluxe", amount: 8_600_000, roleEnv: "DISCORD_ROLE_SALARY_BOOSTER" },
  { id: "boostersup", label: "Booster Supreme", amount: 19_300_000, roleEnv: "DISCORD_ROLE_SALARY_BOOSTER_SUP" },
  { id: "boostervip", label: "Booster VIP", amount: 34_300_000, roleEnv: "DISCORD_ROLE_SALARY_BOOSTER_VIP" },
] as const;

function configuredRoleIds(name: string) {
  return (process.env[name] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export function getEligibleSalaries(roleIds: string[]) {
  return SALARY_CATEGORIES.filter((category) =>
    category.roleEnv === null ||
    configuredRoleIds(category.roleEnv).some((roleId) => roleIds.includes(roleId)),
  );
}
