export const DEEP_WEB_BASE_RISK_PERCENT = 70;
export const DEEP_WEB_MAX_LISTING_PRICE = 1_000_000_000;

export const DEEP_WEB_VPN_TIERS = [
  { id: "basico", name: "VPN Básico", price: 250_000, riskPercent: 40 },
  { id: "seguro", name: "VPN Seguro", price: 1_250_000, riskPercent: 20 },
  { id: "blindado", name: "VPN Blindado", price: 3_500_000, riskPercent: 5 },
] as const;

export type DeepWebVpnTier = typeof DEEP_WEB_VPN_TIERS[number]["id"];

export function getDeepWebVpnTier(value: unknown) {
  return DEEP_WEB_VPN_TIERS.find((tier) => tier.id === value) ?? null;
}
